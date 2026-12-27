import {
  Rules,
  MAIN,
  PAY,
  END,
  SPEND,
  ensure,
  score,
  find,
  equal,
  payment,
  turnLabel,
} from './rules.js';
import { createWorker, prefs } from './platform.js';
import {
  newLine,
  newSeed,
  append,
  readJournal,
  rowsForReview,
  importRecord,
  parseRecord,
} from './records.js';
import { MODELS, modelIds } from './models.js';
import { budgets, samples } from './search.js';
import {
  $,
  t,
  language,
  pct,
  delta,
  formatTime,
  board,
  phaseTitle,
  describe,
  curve,
  skipReason,
  afterPayment,
} from './view.js';

let rules,
  line,
  cursor = 0,
  duel = false,
  mySeat = 0,
  original = null;
let pick = null,
  shown = null,
  pair = null,
  review = null,
  arena = null,
  chartSeat = 0;
let worker,
  job,
  seq = 0,
  locked = false;
const current = () => line.frames[cursor];
const settings = () => ({
  model: $('model').value,
  other: $('other').value,
  budget: +$('budget').value,
  count: +$('samples').value,
});
const label = (id) => MODELS[id].name;
const options = (ids, display) =>
  ids.map((id) => '<option value="' + id + '">' + display(id) + '</option>').join('');
const storageKey = () => settings().model + '-' + settings().budget;
const text = (id, value) => ($(id).textContent = value);
function progress(p) {
  const name = MODELS[p.model]?.name || '';
  const title =
    p.type === 'arena'
      ? t('模型对测', 'Match') + ' · ' + name + ' · ' + t('回合 ', 'Turn ') + p.turn
      : p.type === 'review'
        ? t('复盘', 'Review') + ' · ' + name
        : t('搜索', 'Search') + ' · ' + name;
  text('progress', title + '   ' + p.n + ' / ' + p.total);
  $('meter').max = p.total;
  $('meter').value = p.n;
}
function ask(type, payload) {
  ensure(!job, 'Busy');
  return new Promise((resolve, reject) => {
    if (!worker) {
      worker = createWorker();
      worker.onmessage = ({ data }) => {
        if (!job || data.id !== job.id) return;
        if (data.progress) {
          progress(data.progress);
          return;
        }
        const q = job;
        job = null;
        if (data.error) q.reject(Error(data.error));
        else q.resolve(data.result);
      };
      worker.onerror = (e) => {
        const q = job;
        job = null;
        worker?.terminate();
        worker = null;
        q?.reject(Error(e.message || 'Worker error'));
      };
    }
    job = { resolve, reject, id: ++seq };
    worker.postMessage({ ...payload, id: seq, type });
  });
}
function message(e) {
  if (e.name === 'AbortError') return;
  $('error').querySelector('span').textContent = t('未完成 · ', 'Not completed · ') + e.message;
  $('error').hidden = false;
  console.error(e);
}
async function run(fn, title = t('本地计算中…', 'Computing locally…')) {
  if (locked) return;
  locked = true;
  $('error').hidden = true;
  $('main').inert = true;
  document.querySelector('header').inert = true;
  $('meter').removeAttribute('value');
  text('progress', title);
  const timer = setTimeout(() => ($('busy').hidden = false), 180);
  try {
    await fn();
  } catch (e) {
    if (line?.record) {
      // An invalid import must not change the active engine state.
      readJournal(rules, line.record);
    }
    if (duel && current()?.s.current !== mySeat) {
      duel = false;
      render();
    }
    message(e);
  } finally {
    clearTimeout(timer);
    $('busy').hidden = true;
    $('main').inert = false;
    document.querySelector('header').inert = false;
    locked = false;
  }
}
$('cancel').onclick = () => {
  if (!job) return;
  const q = job;
  job = null;
  worker?.terminate();
  worker = null;
  q.reject(new DOMException('Stopped', 'AbortError'));
};
$('dismiss').onclick = () => ($('error').hidden = true);
function resetChoice() {
  pick = null;
  shown = null;
  pair = null;
}
function switchLine(next, { end = false, practice = false, keep = false } = {}) {
  line = next;
  cursor = end ? line.frames.length - 1 : 0;
  $('findMoves').open = false;
  $('query').value = '';
  duel = practice;
  mySeat = +$('seat').value;
  resetChoice();
  review = null;
  if (!keep) {
    original = null;
    arena = null;
  }
  chartSeat = line.view ?? 0;
  render();
}
function seek(i) {
  if (!Number.isInteger(i) || i < 0 || i >= line.frames.length) return;
  duel = false;
  cursor = i;
  resetChoice();
  render();
}
function initSettings() {
  language();
  for (const id of ['model', 'other']) {
    $(id).innerHTML = options(modelIds, label);
    const v = prefs.get(id);
    $(id).value = modelIds.includes(v) ? v : id === 'model' ? 'Dino' : 'Rust';
  }
  if ($('model').value === $('other').value)
    $('other').value = $('model').value === 'G10' ? 'Rust' : 'G10';
  $('budget').innerHTML = options(budgets, (n) => n || t('仅策略', 'Policy only'));
  $('depth').innerHTML = options(budgets, (n) => n || t('快速复盘', 'Fast review'));
  $('samples').innerHTML = options(samples, (n) => n + t(' 组', ' pairs'));
  $('budget').value = budgets.includes(+prefs.get('budget')) ? +prefs.get('budget') : 16;
  $('depth').value = budgets.includes(+prefs.get('depth')) ? +prefs.get('depth') : 0;
  $('samples').value = samples.includes(+prefs.get('samples')) ? +prefs.get('samples') : 8;
}
for (const id of ['model', 'other', 'budget', 'depth', 'samples']) {
  $(id).onchange = () => {
    if ($('model').value === $('other').value) {
      const alt = id === 'model' ? 'other' : 'model';
      $(alt).value = $(id).value === 'G10' ? 'Rust' : 'G10';
    }
    for (const k of ['model', 'other', 'budget', 'depth', 'samples']) prefs.set(k, $(k).value);
    if (review && review.model !== settings().model) review = null;
    resetChoice();
    render();
  };
}
$('lang').onclick = () => {
  language(true);
  initSettings();
  render();
};
$('seat').onchange = () => {
  duel = false;
  render();
};
function stats() {
  const a = Number(prefs.get(storageKey() + '-tries') || 0),
    h = Number(prefs.get(storageKey() + '-hits') || 0);
  text('stats', t('主模型首选吻合 ', 'First choices ') + h + ' / ' + a);
}
function pairText(p) {
  if (!p) return '';
  return (
    '<div class="pair ' +
    (p.flag ? 'flag' : '') +
    '"><b>' +
    t('建议招相对所选招 ', 'Suggested vs selected ') +
    delta(p.gain) +
    '</b>' +
    '<div>' +
    t('所选 ', 'Selected ') +
    pct(p.played) +
    ' · ' +
    t('建议 ', 'Suggested ') +
    pct(p.suggested) +
    '</div><small>' +
    p.count +
    t(' 组成对采样 · 标准误 ', ' paired worlds · SE ') +
    pct(p.se) +
    '</small></div>'
  );
}
function column(r) {
  const search = r.visits != null;
  return (
    '<div><strong>' +
    label(r.model) +
    '</strong><div>' +
    t('行动方估值 ', 'Actor estimate ') +
    pct(r.estimate) +
    '</div><small>' +
    (r.policy !== r.model ? t('策略来自 ', 'Policy by ') + label(r.policy) + ' · ' : '') +
    (r.critic !== r.model ? t('估值来自 ', 'Value by ') + label(r.critic) + ' · ' : '') +
    (search ? r.budget + t(' 次搜索', ' simulations') : t('策略直出', 'Policy')) +
    ' · ' +
    formatTime(r.ms) +
    '</small></div>'
  );
}
function choices() {
  const p = current(),
    { s, actions, skip } = p;
  const hint = $('hint'),
    list = $('choices'),
    decision = $('decision');
  hint.replaceChildren();
  list.replaceChildren();
  decision.replaceChildren();
  if (s.phase === END) {
    const r = score(s, 0);
    hint.innerHTML =
      '<h2>' +
      (r === 0.5 ? t('平局', 'Draw') : (r ? 'P1' : 'P2') + t(' 获胜', ' wins')) +
      '</h2><p>' +
      t('最终得分 ', 'Final score ') +
      s.players.map((p) => p.points).join(' – ') +
      '</p><button id="reviewEnd" class="primary">' +
      t('全局复盘', 'Review game') +
      '</button>';
    $('reviewEnd').onclick = () => $('scan').click();
    return;
  }
  if (skip || !actions.length) {
    hint.textContent = skipReason(skip || 'blocked');
    return;
  }
  const actual = p.actual ? find(p, p.actual) : -1;
  const title = '<h2>' + phaseTitle(s, rules) + '</h2>';
  let ids = actions.map((_, i) => i);
  if (!shown) {
    hint.innerHTML =
      title +
      '<p>' +
      (s.phase === PAY
        ? t(
            '黄金可以代替任意颜色。选择你实际想支付的筹码。',
            'Gold can substitute any color. Select the tokens to spend.',
          )
        : t('先选一步，再对照两套模型。', 'Choose a move, then compare both models.')) +
      '</p><button id="show">' +
      t('直接看分析', 'Reveal analysis') +
      '</button>';
    $('show').onclick = () => run(() => inspect(actual >= 0 ? actual : null, false));
  } else {
    const { one, two } = shown;
    hint.innerHTML =
      title +
      '<div class="columns">' +
      column(one) +
      column(two) +
      '</div>' +
      '<small>' +
      t('主模型建议 ', 'Primary suggests ') +
      describe(s, actions[one.choice], rules) +
      ' · ' +
      (one.choice === two.choice
        ? t('首选一致', 'Same top move')
        : t('首选不同', 'Different top moves')) +
      '</small>';
    const mass = (r) => r.visits || r.prior;
    ids.sort((a, b) => mass(one)[b] - mass(one)[a] || one.prior[b] - one.prior[a]);
    const sub = one.visits ? t('访问占比', 'Visits') : t('策略概率', 'Policy');
    list.innerHTML =
      '<div class="row head"><b>' +
      sub +
      '</b><span>' +
      one.model +
      '</span><span>' +
      two.model +
      '</span></div>';
    const chosen = pick ?? one.choice,
      branch = cursor !== line.frames.length - 1 || !line.record;
    const canPair = chosen !== one.choice;
    decision.innerHTML =
      '<div class="picked">' +
      t('已选 ', 'Selected ') +
      describe(s, actions[chosen], rules) +
      '</div>' +
      pairText(pair) +
      '<div class="cluster"><button class="primary" id="advance">' +
      (branch ? t('从此处分支', 'Branch here') : t('确认这一步', 'Play move')) +
      '</button>' +
      (canPair ? '<button id="pair">' + t('比较后果', 'Compare outcomes') + '</button>' : '') +
      '</div>' +
      '<small>' +
      (one.visits
        ? t(
            '括号内为访问比例，下一行为访问次数及该招估值。',
            'Visit share, followed by visits and move estimate.',
          )
        : t('括号内为策略概率，不能当作胜率。', 'Parentheses show policy mass, not win probability.')) +
      '</small>';
    $('advance').onclick = () => run(() => advance(chosen));
    if (canPair)
      $('pair').onclick = () =>
        run(async () => {
          pair = await ask('pair', {
            s,
            actual: actions[chosen],
            option: actions[one.choice],
            ...settings(),
            follow: chosen === actual ? rowsForReview(line)[cursor].follow : [],
          });
          choices();
        });
  }
  const cell = (r, i) => {
    const visits = r.visits;
    return (
      '<span class="' +
      (r.choice === i ? 'leading' : '') +
      '">(' +
      pct(visits ? visits[i] / r.budget : r.prior[i]) +
      ')' +
      (visits ? '<small>' + visits[i] + ' · ' + pct(r.q[i]) + '</small>' : '') +
      '</span>'
    );
  };
  for (const i of ids) {
    const b = document.createElement('button');
    b.className = 'row' + (shown ? '' : ' blind') + (i === pick ? ' selected' : '');
    b.dataset.id = i;
    b.setAttribute('aria-pressed', String(pick === i));
    b.innerHTML =
      '<span>' +
      describe(s, actions[i], rules) +
      (i === actual ? '<em>' + t('实战', 'Played') + '</em>' : '') +
      (s.phase === PAY ? '<small>' + afterPayment(s, actions[i], rules) + '</small>' : '') +
      '</span>' +
      (shown ? cell(shown.one, i) + cell(shown.two, i) : '');
    list.append(b);
  }
  if (shown) list.scrollTop = 0;
}
function report() {
  const box = $('report');
  box.hidden = !review && !arena;
  if (box.hidden) return;
  if (arena) {
    const { model, other, games } = arena;
    const counts = [1, 0.5, 0, null].map((v) => games.filter((g) => g.value === v).length);
    box.innerHTML =
      '<div class="reportTitle"><strong>' +
      label(model) +
      ' vs ' +
      label(other) +
      '</strong><button id="closeReport">×</button></div>' +
      '<p>' +
      counts
        .map((c, i) => c + t([' 胜', ' 平', ' 负', ' 未决'][i], [' W', ' D', ' L', ' unresolved'][i]))
        .join(' · ') +
      t(
        '　两副开局换边，仅供体验。点击记录复盘。',
        ' · Two paired openings. Click to review; too few for ranking.',
      ) +
      '</p>' +
      '<div class="cluster">' +
      games
        .map(
          (g, i) =>
            '<button data-game="' +
            i +
            '">#' +
            g.record.seed +
            ' · ' +
            model +
            ' P' +
            (g.seat + 1) +
            ' · ' +
            g.points.join('–') +
            '</button>',
        )
        .join('') +
      '</div>';
  } else {
    const { entries, model, budget, count } = review;
    const flags = new Set(entries.filter((x) => x.pair?.flag).map((x) => x.turn));
    const ranked = entries.filter((x) => x.pair).sort((a, b) => b.pair.gain - a.pair.gain);
    const gaps = entries.filter((x) => x.skip).length,
      point = entries.find((x) => x.turn === entries[cursor].turn && x.p1 != null);
    const at = point?.p1 == null ? '—' : pct(chartSeat ? 1 - point.p1 : point.p1);
    box.innerHTML =
      '<div class="reportTitle"><strong>' +
      t('估计胜率', 'Estimated win chance') +
      ' · P' +
      (chartSeat + 1) +
      ' ' +
      at +
      '</strong><small>' +
      label(model) +
      (model === 'PPO' ? t(' · G10 估值', ' · G10 value') : '') +
      ' · ' +
      (budget ? budget + t(' 次搜索', ' simulations') : t('仅策略', 'Policy')) +
      '</small>' +
      '<button id="flip">' +
      t('切换视角', 'Flip seat') +
      '</button><button id="closeReport">×</button></div>' +
      curve(entries, cursor, chartSeat) +
      '<div class="reportTitle"><b>' +
      t('疑似失误回合 ', 'Flagged turns ') +
      flags.size +
      ' · ' +
      t('比较 ', 'Compared ') +
      ranked.length +
      ' · ' +
      t('跳过 ', 'Skipped ') +
      gaps +
      '</b><small>' +
      count +
      t(' 组成对采样 · 橙点可跳转', ' paired worlds · Select a point') +
      '</small></div>' +
      '<div class="issues">' +
      ranked
        .map((r) => {
          const s = line.frames[r.i].s;
          return (
            '<button class="' +
            (r.pair.flag ? 'flag' : '') +
            '" data-jump="' +
            r.i +
            '"><b>#' +
            r.i +
            ' · P' +
            (r.seat + 1) +
            ' · ' +
            delta(r.pair.gain) +
            '</b><br>' +
            describe(s, r.actual, rules) +
            ' → ' +
            describe(s, r.choice, rules) +
            '<br><small>' +
            pct(r.pair.played) +
            ' → ' +
            pct(r.pair.suggested) +
            ' · SE ' +
            pct(r.pair.se) +
            '</small></button>'
          );
        })
        .join('') +
      '</div><small>' +
      t(
        '列出与主模型首选不同的可比较行动。差值为建议招减实战招。估值未经校准，断线代表记录不足。',
        'Comparable disagreements only. Gain = suggested minus played. Estimates are uncalibrated. Gaps indicate missing information.',
      ) +
      '</small>';
    $('flip').onclick = () => {
      chartSeat = 1 - chartSeat;
      report();
    };
  }
  $('closeReport').onclick = () => {
    review = null;
    arena = null;
    report();
  };
}
function refreshMatches() {
  const section = $('findMoves'),
    result = $('matches');
  section.hidden = line.frames.length < 2;
  result.replaceChildren();
  if (!section.open || section.hidden) return;
  const words = $('query').value.toLowerCase().trim().split(/\s+/);
  const items = document.createDocumentFragment();
  for (const [i, p] of line.frames.entries()) {
    if (!p.actual) continue;
    const round = turnLabel(p.s);
    const usesGold = p.actual[0] === SPEND && payment(p.s, p.actual, rules.cards)[5] > 0;
    const title =
      '#' +
      i +
      '  ·  ' +
      t('第 ' + round + ' 轮', 'Round ' + round) +
      '  ·  P' +
      (p.s.current + 1) +
      '  ' +
      describe(p.s, p.actual, rules);
    const keys = (title + (usesGold ? ' 黄金 gold' : '')).toLowerCase();
    if (
      !words.every((w) =>
        /^#\d+$/.test(w) ? w === '#' + i : /^\d+$/.test(w) ? Number(w) === round : keys.includes(w),
      )
    )
      continue;
    const button = document.createElement('button');
    button.textContent = title;
    button.dataset.step = i;
    button.setAttribute('aria-current', String(i === cursor));
    items.append(button);
  }
  text('found', items.childElementCount + t(' 条', ' moves'));
  result.append(items);
}
$('findMoves').ontoggle = refreshMatches;
$('query').oninput = refreshMatches;
$('query').onkeydown = (e) => {
  if (e.key === 'Enter') $('matches').firstElementChild?.click();
};
$('matches').onclick = (e) => {
  const button = e.target.closest('[data-step]');
  if (button) {
    $('findMoves').open = false;
    seek(+button.dataset.step);
  }
};
function render() {
  const p = current(),
    s = p.s,
    n = line.frames.length - 1;
  $('first').disabled = $('back').disabled = cursor === 0;
  $('last').disabled = $('next').disabled = cursor === n;
  $('slider').max = n;
  $('slider').value = cursor;
  $('slider').disabled = !n;
  $('scan').disabled = !n;
  $('save').disabled = !line.record && !line.legacy;
  $('original').hidden = !original;
  text('count', cursor + ' / ' + n);
  text(
    'status',
    line.source +
      (line.record ? ' #' + line.record.seed : '') +
      (duel ? t(' · 与 ', ' · vs ') + label(settings().model) : '') +
      (line.view !== undefined ? t(' · 记录视角 P', ' · Recorded seat P') + (line.view + 1) : '') +
      '  /  ' +
      phaseTitle(s, rules) +
      (s.final && s.phase !== END ? t(' · 最后一轮', ' · Final round') : ''),
  );
  const prev = line.frames[cursor - 1];
  text(
    'history',
    (prev?.actual ? t('上一步 ', 'Last ') + describe(prev.s, prev.actual, rules) + '　' : '') +
      (p.step != null ? '#' + p.step + ' ' : '') +
      (p.actual
        ? t('原行动 ', 'Recorded ') + describe(s, p.actual, rules)
        : p.uncertain
          ? t('原始拿退组合未知', 'Original token order unknown')
          : ''),
  );
  $('board').innerHTML = board(s, rules, duel, mySeat);
  refreshMatches();
  stats();
  choices();
  report();
}
async function inspect(i, track) {
  const p = current();
  if (!shown) {
    shown = await ask('inspect', { s: p.s, ...settings() });
    if (track && i !== null) {
      for (const suffix of i === shown.one.choice ? ['hits', 'tries'] : ['tries']) {
        const k = storageKey() + '-' + suffix;
        prefs.set(k, Number(prefs.get(k) || 0) + 1);
      }
    }
  }
  pick = i;
  pair = null;
  stats();
  choices();
}
$('choices').onclick = (e) => {
  const b = e.target.closest('[data-id]');
  if (b) run(() => inspect(+b.dataset.id, true));
};
async function reply() {
  let p = current(),
    limit = 0;
  while (
    p.actions.length &&
    ((p.actions.length === 1 && p.s.phase !== MAIN) || (duel && p.s.current !== mySeat))
  ) {
    ensure(++limit < 12, 'Too many subdecisions');
    const i = p.actions.length === 1 ? 0 : await ask('choose', { s: p.s, ...settings() });
    p = append(rules, line, i);
    cursor++;
  }
  render();
}
async function advance(i) {
  const p = current(),
    a = p.actions[i];
  if (cursor !== line.frames.length - 1 || !line.record) {
    original ??= { line, cursor, review, chartSeat };
    line = newLine(rules, newSeed(), p.s);
    cursor = 0;
    duel = false;
  }
  append(rules, line, find(current(), a));
  cursor++;
  review = null;
  arena = null;
  resetChoice();
  await reply();
}
$('original').onclick = () => {
  const saved = original;
  original = null;
  if (saved.line.record) readJournal(rules, saved.line.record);
  line = saved.line;
  cursor = saved.cursor;
  review = saved.review;
  chartSeat = saved.chartSeat;
  duel = false;
  arena = null;
  resetChoice();
  render();
};
$('new').onclick = () => switchLine(newLine(rules));
$('daily').onclick = () =>
  run(async () => switchLine(readJournal(rules, await ask('daily', {})), { end: true }));
$('duel').onclick = () =>
  run(async () => {
    switchLine(newLine(rules), { practice: true });
    await reply();
  });
$('scan').onclick = () =>
  run(async () => {
    const config = { ...settings(), budget: +$('depth').value },
      rows = rowsForReview(line);
    const entries = await ask('review', { ...config, rows });
    arena = null;
    review = { entries, ...config };
    report();
  });
$('arena').onclick = () =>
  run(async () => {
    const config = settings();
    const games = await ask('arena', { ...config, seed: newSeed() });
    review = null;
    arena = { games, ...config };
    report();
  });
$('report').onclick = (e) => {
  const game = e.target.closest('[data-game]'),
    jump = e.target.closest('[data-jump]');
  if (game) {
    original = null;
    switchLine(readJournal(rules, arena.games[+game.dataset.game].record), { keep: true });
  } else if (jump) {
    const idx = +jump.dataset.jump;
    seek(idx);
    const p = current(),
      row = review.entries[idx];
    if (p.actions.length && !p.skip)
      run(async () => {
        await inspect(p.actual ? find(p, p.actual) : null, false);
        if (row.pair && equal(row.choice, p.actions[shown.one.choice])) pair = row.pair;
        choices();
      });
  }
};
$('first').onclick = () => seek(0);
$('last').onclick = () => seek(line.frames.length - 1);
$('back').onclick = () => seek(cursor - 1);
$('next').onclick = () => seek(cursor + 1);
$('slider').oninput = (e) => seek(+e.target.value);
document.addEventListener('keydown', (e) => {
  if (locked || $('guide').open || ['INPUT', 'SELECT'].includes(e.target.tagName)) return;
  if (e.key === 'ArrowRight') seek(cursor + 1);
  if (e.key === 'ArrowLeft') seek(cursor - 1);
});
$('save').onclick = () => {
  const a = document.createElement('a'),
    record = line.record || line.legacy;
  a.href = URL.createObjectURL(new Blob([JSON.stringify(record)], { type: 'application/json' }));
  a.download = 'study-' + record.seed + '.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
};
$('load').onclick = () => $('file').click();
function readFile(file) {
  if (!file) return;
  run(
    async () => {
      ensure(file.size <= 4_000_000, 'JSON ≤ 4 MB');
      const raw = parseRecord(await file.text());
      // Keep the current position intact if validation aborts halfway through a file.
      const candidate = await Rules.load();
      const next = await importRecord(candidate, raw);
      rules = candidate;
      switchLine(next);
    },
    t('核对对局记录…', 'Validating record…'),
  );
}
$('file').onchange = (e) => {
  readFile(e.target.files[0]);
  e.target.value = '';
};
document.addEventListener('dragover', (e) => e.preventDefault());
document.addEventListener('drop', (e) => {
  e.preventDefault();
  readFile(e.dataTransfer.files[0]);
});
$('help').onclick = () => {
  $('instructions').innerHTML = t(
    '<h2>如何使用</h2><p>选择主模型和对照模型，点击一个行动或「直接看分析」。对练由主模型担任对手。数字 T2·3 代表第二层第 3 张牌，◇ 表示盲留。</p>' +
      '<p>买牌后可选支付方案。若只有一种合法付法则自动完成。退筹和支付使用 G10 处理。domdomegg PPO 的估值及额外贵族局面使用 G10，SplendoRust 的贵族选择也使用 G10。</p>' +
      '<p>仅策略最快。搜索使用公开信息抽样和 PUCT。建议先试 16 或 64 次，整局 512 次会较慢，可以随时停止。访问比例表示搜索分配，与胜率不同。</p>' +
      '<p>导入已结束的 BGA format 1 快照或 SplendoRust 双人记录后，点「全局复盘」。曲线统一换算到所选座位，使用每回合行动者可见的信息。建议招和实战招在相同的未知牌样本中完成本回合，再估计下一局面。提升至少 8 个百分点且超过两倍采样标准误时标记为疑似失误。估值未校准，标准误不含模型误差。</p>' +
      '<p>点击曲线或比较卡即可跳转。「查找历史行动」支持输入黄金、P2 购买、轮数或 #步骤。从历史局面分支会重新抽样未知牌，可返回原记录。新练习会替换当前记录，请先导出。记录含开局种子，只在对局结束后分享。</p>',
    '<h2>Using Study</h2><p>Pick a primary and comparison model. Choose a move or reveal the analysis. The primary is your opponent in practice. T2·3 means tier 2, slot 3. ◇ means reserved blind.</p>' +
      '<p>Choose a legal payment after a purchase. Unique payments are automatic. G10 handles payments and returns, noble selection for Rust, and value estimates or extra nobles for domdomegg PPO.</p>' +
      '<p>Start with policy only or 16–64 simulations. Public-information samples feed the shared PUCT search. Visit shares are not win probabilities. Stop a long review at any time.</p>' +
      '<p>Import a finished format 1 BGA archive or two-player SplendoRust journal. The chart translates each actor’s information to the selected seat. For disagreements we complete both moves in matched worlds and estimate the next position. A gain of at least 8 pp and more than two sampling standard errors is flagged. Estimates are uncalibrated. SE excludes model error.</p>' +
      '<p>Select a point or comparison card to jump. Find moves by gold, P2 buy, round or #step. Branches resample unknown cards and keep the original record available. Export before starting another game. Share seeds only after play.</p>',
  );
  $('guide').showModal();
};
run(async () => {
  rules = await Rules.load();
  initSettings();
  switchLine(newLine(rules));
});
