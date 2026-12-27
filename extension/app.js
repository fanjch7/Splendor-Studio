import {
  Rules,
  MAIN,
  TAKE,
  HOLD,
  BLIND,
  BUY,
  HELD,
  GIVE,
  CLAIM,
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
  visualMove,
  brief,
} from './view.js';

import { icon, mountArt } from './art.js';

mountArt();
let tab = null,
  expanded = false;
const menuClose = (except = null) => {
  for (const m of document.querySelectorAll('details.menu[open]')) if (m !== except) m.open = false;
};
document.addEventListener('click', (e) => {
  const menu = e.target.closest('details.menu');
  menuClose(e.target.closest('button') ? null : menu);
  if (!e.target.closest('.cardMenu')) hideCardMenu();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    $('cardMenu')?.parentElement?.focus({ preventScroll: true });
    const active = document.querySelector('details.menu[open] summary');
    menuClose();
    active?.focus();
    hideCardMenu();
  }
});
for (const dialog of document.querySelectorAll('dialog')) {
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
  });
}
$('colorNames').checked = prefs.get('colorNames') === 'true';
function colorMode() {
  document.documentElement.classList.toggle('colorNames', $('colorNames').checked);
}
$('colorNames').onchange = () => {
  prefs.set('colorNames', $('colorNames').checked);
  colorMode();
};
colorMode();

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
  tab = null;
  expanded = false;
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
  $('budget').innerHTML = options(budgets, (n) =>
    n ? n + t(' 次搜索', ' sims') : t('仅策略', 'Policy only'),
  );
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

const detailTitle = (r) =>
  [
    label(r.model),
    r.visits ? r.budget + t(' 次搜索', ' simulations') : t('仅策略', 'Policy only'),
    formatTime(r.ms),
    r.policy !== r.model ? t('策略 ', 'Policy ') + label(r.policy) : '',
    r.critic !== r.model ? t('估值 ', 'Value ') + label(r.critic) : '',
  ]
    .filter(Boolean)
    .join(' · ');
const share = (r, i) => (r.visits ? r.visits[i] / r.budget : r.prior[i]);
const rankedActions = (one) =>
  current()
    .actions.map((_, i) => i)
    .sort((a, b) => share(one, b) - share(one, a) || one.prior[b] - one.prior[a]);
const detailText = (r, i) =>
  r.visits
    ? `${r.visits[i]}${t(' 次', ' visits')} · ${t('估值', 'Value')} ${pct(r.q[i])}`
    : pct(r.prior[i]);
function showDetails() {
  if (!shown) return;
  const { one, two } = shown,
    p = current();
  const titles = [one, two].map((r) => `<p>${detailTitle(r)}</p>`).join('');
  const body = rankedActions(one)
    .map((i) => {
      const cells = [one, two]
        .map(
          (r) => `<td>${pct(share(r, i))}${r.visits ? `<small>${detailText(r, i)}</small>` : ''}</td>`,
        )
        .join('');
      return `<tr class="${i === (pick ?? one.choice) ? 'picked' : ''}"><td>${describe(p.s, p.actions[i], rules)}</td>${cells}</tr>`;
    })
    .join('');
  $('detailContent').innerHTML = `<h2>${t('分析详情', 'Analysis details')}</h2>${titles}
  ${pair ? `<p>${pair.count}${t(' 组成对采样，标准误 ', ' paired samples, SE ')}${pct(pair.se)}</p>` : ''}
  <table><thead><tr><th>${t('行动', 'Move')}</th><th>${brief(one.model)}</th><th>${brief(two.model)}</th></tr></thead><tbody>${body}</tbody></table>`;
  $('details').showModal();
}
function metric(el, r) {
  el.parentElement.title = detailTitle(r);
  el.innerHTML = `<b>${pct(r.estimate)}</b><small>${t('估计胜率', 'Estimate')}</small>`;
}
function groupOf(type) {
  return type === TAKE ? 0 : [BUY, HELD].includes(type) ? 1 : 2;
}
function groupMenu(ids, actual) {
  const { actions } = current();
  const sets = [0, 1, 2].map((k) => ids.filter((i) => groupOf(actions[i][0]) === k));
  const labels = t(['拿筹', '购买', '预留'], ['Take', 'Buy', 'Reserve']);
  if (tab === null || !sets[tab]?.length)
    tab = actual >= 0 ? groupOf(actions[actual][0]) : sets.findIndex((a) => a.length);
  const strip = sets
    .map(
      (set, k) =>
        `<button data-tab="${k}" aria-pressed="${k === tab}" ${set.length ? '' : 'disabled'}>${labels[k]}</button>`,
    )
    .join('');
  $('hint').innerHTML = `<div class="tabs">${strip}</div>`;
  $('hint').querySelector('.tabs').onclick = (e) => {
    const b = e.target.closest('[data-tab]');
    if (!b) return;
    tab = +b.dataset.tab;
    choices();
    $('hint').querySelector('[aria-pressed=true]')?.focus({ preventScroll: true });
  };
  return sets[tab];
}
const iconButton = (id, svg, title) =>
  `<button class="iconBtn" id="${id}" aria-label="${title}" title="${title}">${icon(svg)}</button>`;
function choices() {
  const p = current(),
    { s, actions, skip } = p;
  const hint = $('hint'),
    list = $('choices'),
    decision = $('decision');
  hint.replaceChildren();
  list.replaceChildren();
  decision.replaceChildren();
  list.className = '';
  list.scrollTop = 0;
  $('analysis').classList.toggle('revealed', !!shown);
  $('analysis').classList.toggle('end', s.phase === END);
  for (const id of ['estimate1', 'estimate2']) {
    const el = $(id);
    el.replaceChildren();
    const sel = el.parentElement.querySelector('select');
    sel.title = sel.getAttribute('aria-label') + ' · ' + label(sel.value);
    el.parentElement.title = sel.title;
    el.parentElement.querySelector('.modelName').textContent = brief(sel.value);
  }
  clearHighlights();
  hideCardMenu();
  if (s.phase === END) {
    const r = score(s, 0);
    hint.innerHTML = `<div class="finish">${icon('trophy')}<h2>${r === 0.5 ? t('平局', 'Draw') : (r ? 'P1' : 'P2') + t(' 获胜', ' wins')}</h2>
    <div>${s.players.map((p) => p.points).join(' – ')}</div></div>`;
    decision.innerHTML = `<button id="reviewEnd" class="primary">${icon('chart')}${t('全局复盘', 'Review game')}</button>`;
    $('reviewEnd').onclick = () => $('scan').click();
    return;
  }
  if (skip || !actions.length) {
    hint.innerHTML = `<div class="emptyNote">${icon('info')}${skipReason(skip || 'blocked')}</div>`;
    return;
  }
  const actual = p.actual ? find(p, p.actual) : -1;
  let ids = actions.map((_, i) => i);
  const chosen = shown ? (pick ?? shown.one.choice) : null;
  if (!shown) {
    if (s.phase === MAIN) {
      ids = groupMenu(ids, actual);
      list.className = tab === 0 ? 'grid takeGrid' : 'grid cardGrid';
    } else {
      hint.innerHTML = `<h3>${phaseTitle(s, rules)}</h3>`;
      list.className = 'submoves';
    }
    decision.innerHTML = `<button id="show" class="primary">${icon('inspect')}${t('查看分析', 'Reveal analysis')}</button>`;
    $('show').onclick = () => run(() => inspect(actual >= 0 ? actual : null, false));
  } else {
    const { one, two } = shown;
    metric($('estimate1'), one);
    metric($('estimate2'), two);
    const title = one.visits ? t('搜索占比', 'Visit share') : t('策略概率', 'Policy');
    const note = one.visits ? one.budget + t(' 次搜索', ' simulations') : t('仅策略', 'Policy only');
    const fallbacks = [
      ...new Set(
        [one, two]
          .flatMap((r) => [
            r.policy !== r.model ? r.policy : null,
            r.critic !== r.model ? r.critic : null,
          ])
          .filter(Boolean),
      ),
    ];
    hint.innerHTML = `<div class="row head"><div>${title}${iconButton('moreInfo', 'info', t('分析详情', 'Analysis details'))}</div>
   <span class="mainModel">${brief(one.model)}</span><span class="comparison">${brief(two.model)}</span></div>
   <span class="sr">${note}</span>`;
    $('moreInfo').onclick = showDetails;
    ids = rankedActions(one);
    const main = new Set([one.choice, two.choice, chosen]);
    if (actual >= 0) main.add(actual);
    for (const i of ids) if (main.size < 5) main.add(i);
    if (!expanded) ids = ids.filter((i) => main.has(i));
    list.className = expanded ? 'ranking expanded' : 'ranking';
    const branch = cursor !== line.frames.length - 1 || !line.record,
      canPair = chosen !== one.choice;
    const toggle =
      actions.length > main.size
        ? `<button id="expand" aria-expanded="${expanded}">${expanded ? t('收起', 'Show fewer') : t('全部 ', 'All ') + actions.length}${icon('down')}</button>`
        : '';
    const extra = pair
      ? `<button class="pair ${pair.flag ? 'flag' : ''}" id="pairDetail" title="${pair.count + t(' 组成对采样 · 标准误 ', ' pairs · SE ') + pct(pair.se)}">
     <span>${t('所选', 'Played')} <b>${pct(pair.played)}</b> → ${t('建议', 'Suggested')} <b>${pct(pair.suggested)}</b></span><b>${delta(pair.gain)}</b></button>`
      : '';
    if (toggle) hint.querySelector('.head>div').insertAdjacentHTML('beforeend', toggle);
    decision.innerHTML = `<div class="decisionLine">${fallbacks.length ? `<small>${t('辅助模型 ', 'Also uses ') + fallbacks.map(brief).join(' / ')}</small>` : ''}</div>
   ${extra}<div class="actions">
    ${canPair && !pair ? `<button id="pair" class="secondary">${icon('compare')}${t('比较后果', 'Compare')}</button>` : ''}
    <button class="primary" id="advance">${icon(branch ? 'branch' : 'check')}${branch ? t('从此处分支', 'Branch here') : t('确认这一步', 'Play move')}</button>
   </div>`;
    if ($('expand'))
      $('expand').onclick = () => {
        expanded = !expanded;
        choices();
      };
    if ($('pairDetail')) $('pairDetail').onclick = showDetails;
    $('advance').onclick = () => run(() => advance(chosen));
    if ($('pair'))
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
    highlight(chosen);
  }
  const cell = (r, i, theme) => {
    const v = share(r, i);
    return `<span class="share ${theme} ${r.choice === i ? 'leading' : ''}" title="${detailText(r, i)}">
    <span>${v === 0 && r.visits ? '—' : pct(v)}</span><i><b style="width:${v * 100}%"></b></i></span>`;
  };
  for (const i of ids) {
    const b = document.createElement('button'),
      selected = i === chosen;
    b.className = 'row' + (selected ? ' selected' : '') + (s.phase === PAY ? ' paying' : '');
    b.dataset.id = i;
    b.setAttribute('aria-pressed', String(selected));
    const mark = i === actual ? `<em>${t('实战', 'Played')}</em>` : '';
    const leftover =
      s.phase === PAY ? `<small class="remaining">${afterPayment(s, actions[i], rules)}</small>` : '';
    b.innerHTML =
      `<span class="actionTitle">${visualMove(s, actions[i], rules, !shown && s.phase === MAIN && tab === 0)}${mark}${leftover}</span>` +
      (shown ? cell(shown.one, i, 'mainModel') + cell(shown.two, i, 'comparison') : '');
    b.setAttribute(
      'aria-label',
      describe(s, actions[i], rules) +
        (i === actual ? t('，实战', ', played') : '') +
        (shown
          ? ' · ' +
            [shown.one, shown.two].map((r) => brief(r.model) + ' ' + pct(share(r, i))).join(' · ')
          : '') +
        (s.phase === PAY ? ' · ' + afterPayment(s, actions[i], rules) : ''),
    );
    list.append(b);
  }
  if (shown) {
    const selected = list.querySelector('.selected');
    if (selected) {
      const row = selected.getBoundingClientRect(),
        box = list.getBoundingClientRect();
      if (row.bottom > box.bottom) list.scrollTop += row.bottom - box.bottom + 4;
    }
    $('advance').title = describe(s, actions[chosen], rules);
  }
}
function report() {
  const box = $('report');
  box.hidden = !review && !arena;
  if (box.hidden) {
    box.replaceChildren();
    return;
  }
  const close = iconButton('closeReport', 'close', t('关闭', 'Close'));
  if (arena) {
    const { model, other, games } = arena;
    const counts = [1, 0.5, 0, null].map((v) => games.filter((g) => g.value === v).length);
    const summary = counts
      .map((n, i) =>
        i === 3 && !n ? '' : n + t([' 胜', ' 平', ' 负', ' 未决'][i], [' W', ' D', ' L', ' open'][i]),
      )
      .filter(Boolean)
      .join(' · ');
    const links = games
      .map(
        (g, i) =>
          `<button data-game="${i}" class="match" title="#${g.record.seed} · ${label(model)} P${g.seat + 1}"><small>${t('开局 ', 'Deal ') + (Math.floor(i / 2) + 1)} · P${g.seat + 1}</small><b>${g.points.map((score, index) => (index === g.seat ? '<strong>' + score + '</strong>' : score)).join(' – ')}</b></button>`,
      )
      .join('');
    box.innerHTML = `<div class="arena"><div><h3>${brief(model)} <small>vs</small> ${brief(other)}</h3>${summary}</div><div class="games">${links}</div>${close}</div>`;
  } else {
    const { entries, model, budget, count } = review;
    const ranked = entries.filter((x) => x.pair).sort((a, b) => b.pair.gain - a.pair.gain);
    const flags = new Map();
    for (const r of ranked) if (r.pair.flag && !flags.has(r.turn)) flags.set(r.turn, r.i);
    const gaps = entries.filter((x) => x.skip).length;
    const point = entries.find((x) => x.turn === entries[cursor].turn && x.p1 != null);
    const at = point?.p1 == null ? '—' : pct(chartSeat ? 1 - point.p1 : point.p1);
    const caption =
      (model === 'PPO' ? 'Puffer G10' : brief(model)) +
      ' · ' +
      (budget ? budget + t(' 次搜索', ' simulations') : t('仅策略', 'Policy'));
    const notes =
      caption +
      ' · ' +
      count +
      t(' 组成对采样', ' pairs') +
      ' · ' +
      t('估值未经校准', 'Uncalibrated estimates');
    const list = ranked
      .map((r) => {
        const s = line.frames[r.i].s;
        return `<button class="issue ${r.pair.flag ? 'flag' : ''}" data-jump="${r.i}" title="${pct(r.pair.played)} → ${pct(r.pair.suggested)} · SE ${pct(r.pair.se)}">
     <span class="issueSeat">#${r.i} · P${r.seat + 1}</span>
     <b>${delta(r.pair.gain)}</b>
     <span class="issueMoves">${visualMove(s, r.actual, rules)}${icon('right')}${visualMove(s, r.choice, rules)}</span>
   </button>`;
      })
      .join('');
    const indices = Array.from(flags.values()).sort((a, b) => a - b);
    const prev = indices.filter((i) => i < cursor).at(-1) ?? indices.at(-1);
    const next = indices.find((i) => i > cursor) ?? indices[0];
    const flagNav =
      indices.length > 1
        ? `<div class="flagNav">
    <button class="iconBtn" data-jump="${prev}" aria-label="${t('上一处疑点', 'Previous flag')}">${icon('left')}</button>
    <button class="iconBtn" data-jump="${next}" aria-label="${t('下一处疑点', 'Next flag')}">${icon('right')}</button></div>`
        : '';
    box.innerHTML = `<div class="reviewBar">
    <div class="chartSide" title="${notes}">
      <button id="flip" title="${t('切换视角', 'Flip seat')}">P${chartSeat + 1} ${t('估计胜率', 'estimate')}${icon('flip')}</button>
      <strong>${at}</strong><small>${caption}</small>
    </div>
    ${curve(entries, cursor, chartSeat)}
    <div class="flagSide">
     <details id="issuesMenu" class="menu">
      <summary title="${t('查看全部比较', 'All comparisons')}">${icon('flag')}${t('疑似失误', 'Flags')} <b>${flags.size}</b>${icon('down')}</summary>
      <div class="popover">
       <h3>${t('行动比较', 'Comparisons')} · ${ranked.length}</h3><small>${notes}</small>
       <div class="issues">${list || `<p>${t('未发现可比较的分歧', 'No comparable moves')}</p>`}</div>
      </div>
     </details>
     ${flagNav}
     ${gaps ? `<small>${t('跳过 ', 'Skipped ') + gaps + t(' 步', ' steps')}</small>` : ''}
    </div>
    ${close}
   </div>`;
    $('flip').onclick = () => {
      chartSeat = 1 - chartSeat;
      report();
    };
    const chart = box.querySelector('.chart');
    if (chart) {
      chart.onpointermove = (e) => {
        const tip = $('curveTip'),
          rect = e.target.closest('rect[data-jump]');
        if (!rect) {
          tip.hidden = true;
          return;
        }
        tip.hidden = false;
        tip.textContent = rect.getAttribute('aria-label');
        tip.style.left = `clamp(65px,${rect.dataset.x}%,calc(100% - 65px))`;
      };
      chart.onpointerleave = () => {
        if ($('curveTip')) $('curveTip').hidden = true;
      };
    }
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

function clearHighlights() {
  for (const node of $('board').querySelectorAll('.hot')) node.classList.remove('hot');
}
function highlight(i) {
  clearHighlights();
  if (i == null) return;
  const a = current().actions[i];
  if (!a) return;
  const [kind, k] = a;
  const mark = (selector) => $('board').querySelector(selector)?.classList.add('hot');
  if (kind === HOLD || kind === BUY || kind === HELD)
    mark(`[data-slot="${kind === HELD ? k + 12 : k}"]`);
  if (kind === BLIND) mark(`[data-deck="${k}"]`);
  if (kind === CLAIM) mark(`[data-noble="${k}"]`);
  if (kind === TAKE || kind === SPEND || kind === GIVE) {
    const v = kind === SPEND ? payment(current().s, a, rules.cards) : a.slice(1);
    v.forEach((n, j) => {
      if (n) mark((kind === TAKE ? '.bank' : '.actor .assets') + ' .c' + j);
    });
  }
}
function hideCardMenu() {
  $('cardMenu')?.remove();
}
function attachBoard() {
  const { actions, s, skip } = current();
  if (skip || !actions.length) return;
  for (const el of $('board').querySelectorAll('[data-slot],[data-deck],[data-noble]')) {
    const matches = [];
    for (const [i, a] of actions.entries()) {
      const [kind, k] = a;
      if (
        ([BUY, HOLD].includes(kind) && k === +el.dataset.slot) ||
        (kind === HELD && k + 12 === +el.dataset.slot) ||
        (kind === BLIND && k === +el.dataset.deck) ||
        (kind === CLAIM && k === +el.dataset.noble)
      )
        matches.push(i);
    }
    if (!matches.length) continue;
    el.setAttribute('role', 'button');
    el.tabIndex = 0;
    el.setAttribute('aria-label', matches.map((i) => describe(s, actions[i], rules)).join(' / '));
    el.onkeydown = (e) => {
      if (e.target === el && ['Enter', ' '].includes(e.key)) {
        e.preventDefault();
        el.click();
      }
    };
    el.onclick = (e) => {
      e.stopPropagation();
      menuClose();
      const open = $('cardMenu')?.parentElement === el;
      hideCardMenu();
      if (open) return;
      if (matches.length === 1) {
        inspectCard(matches[0]);
        return;
      }
      const popup = document.createElement('div');
      popup.id = 'cardMenu';
      popup.className = 'cardMenu';
      for (const i of matches) {
        const b = document.createElement('button');
        b.textContent = actions[i][0] === BUY ? t('购买', 'Buy') : t('预留', 'Hold');
        b.onclick = (evt) => {
          evt.stopPropagation();
          hideCardMenu();
          inspectCard(i);
        };
        popup.append(b);
      }
      el.append(popup);
      if (e.detail === 0) popup.firstElementChild.focus({ preventScroll: true });
    };
  }
}
for (const event of ['pointerover', 'focusin'])
  $('choices').addEventListener(event, (e) => {
    const b = e.target.closest('[data-id]');
    if (b) highlight(+b.dataset.id);
  });
for (const event of ['pointerleave', 'focusout'])
  $('choices').addEventListener(event, () => highlight(pick ?? shown?.one.choice));
function render() {
  const p = current(),
    s = p.s,
    n = line.frames.length - 1;
  $('first').disabled = $('back').disabled = cursor === 0;
  $('last').disabled = $('next').disabled = cursor === n;
  $('slider').max = n;
  $('slider').value = cursor;
  $('slider').style.setProperty('--pct', (n ? (100 * cursor) / n : 0) + '%');
  $('slider').disabled = !n;
  $('scan').disabled = !n;
  $('scan').hidden = !n || s.phase === END;
  $('playNow').hidden = !!n;
  $('save').disabled = !line.record && !line.legacy;
  $('original').hidden = !original;
  $('navigation').hidden = !n;
  text('count', cursor + ' / ' + n);
  const source =
    line.source +
    (line.record ? ' #' + line.record.seed : '') +
    (duel ? t(' · 与 ', ' · vs ') + label(settings().model) : '') +
    (line.view !== undefined ? t(' · 记录视角 P', ' · Recorded seat P') + (line.view + 1) : '');
  text('source', source);
  $('status').title = source;
  $('status').innerHTML =
    s.phase === END
      ? t('对局结束', 'Game over')
      : `<strong>${s.final ? t('最后一轮', 'Final round') : t('第 ' + turnLabel(s) + ' 轮', 'Round ' + turnLabel(s))}</strong><span>P${s.current + 1}</span>`;
  const prev = line.frames[cursor - 1];
  const history = p.actual
    ? t('实战 ', 'Played ') + describe(s, p.actual, rules)
    : p.uncertain
      ? t('拿退组合未知', 'Token order unknown')
      : prev?.actual
        ? t('上一步 ', 'Last ') + describe(prev.s, prev.actual, rules)
        : '';
  text('history', history);
  $('history').title = (p.step != null ? '#' + p.step + ' · ' : '') + history;
  $('board').innerHTML = board(s, rules, duel, mySeat);
  attachBoard();
  refreshMatches();
  stats();
  choices();
  report();
}
function inspectCard(i) {
  return run(async () => {
    await inspect(i, true);
    if (matchMedia('(max-width:900px)').matches) {
      $('analysis').scrollIntoView({ block: 'nearest' });
    }
  });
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
  if (matchMedia('(max-width:900px)').matches) $('board').scrollIntoView({ block: 'nearest' });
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
$('playNow').onclick = $('duel').onclick = () =>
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
    menuClose();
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
  if (locked || $('guide').open || $('details').open || ['INPUT', 'SELECT'].includes(e.target.tagName))
    return;
  if (e.key === 'ArrowRight') seek(cursor + 1);
  if (e.key === 'ArrowLeft') seek(cursor - 1);
});
$('save').onclick = () => {
  const a = document.createElement('a'),
    record = line.record || line.legacy;
  a.href = URL.createObjectURL(new Blob([JSON.stringify(record)], { type: 'application/json' }));
  a.download = 'splendor-studio-' + record.seed + '.json';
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
  const sections = t(
    [
      [
        '选一步',
        '点牌面或右侧候选行动，再决定是否确认。拿筹、购买和预留可切换。模型建议可通过「查看分析」直接揭晓。',
      ],
      [
        '读牌桌',
        '圆形是筹码，方形是永久折扣。每张牌左上角是分数，右上角是赠送的宝石，底部是费用。T2·3 表示第二层第三张。◇ 表示盲留。分析设置可打开色名。',
      ],
      ['支付', '黄金能代替任意颜色。多种付法会列出支付后的余额，只有一种时自动结算。'],
      [
        '对照模型',
        '左边是主模型，右边用于对照。估计胜率来自当前行动方视角，未经校准。搜索占比表示各行动获得的搜索次数比例，仅策略模式显示模型概率。点占比旁的 ⓘ 看完整数据。',
      ],
      [
        '复盘',
        '拖入 Splendor Studio、SplendoRust 或已结束的 BGA format 1 快照 JSON。方向键逐步查看，放大镜查找行动。点击曲线切换到对应局面。断点表示记录不足。',
      ],
      [
        '疑似失误',
        '同一组未知牌下，分别执行实战招和建议招，再估计下个局面。建议招平均高出至少 8 个百分点且超过两倍采样标准误时标橙。标准误不含模型误差。',
      ],
      [
        '本地运行',
        '模型共享公开信息搜索。G10 负责支付、退筹、SplendoRust 的贵族选择和 domdomegg PPO 的估值及额外贵族。退出或开始新局前请导出。记录含发牌种子，建议结束后再分享。',
      ],
    ],
    [
      [
        'Choose a move',
        'Choose a card or an action, then confirm to play. Select Reveal analysis to check both models first.',
      ],
      [
        'Read the board',
        'Circles are tokens. Squares are permanent discounts. A card shows points at the top left, a bonus gem at the right and its cost below. T2·3 means tier 2, slot 3. A ◇ marks a blind reserve. Turn on color labels in Analysis settings.',
      ],
      [
        'Pay',
        'Gold replaces any color. Each payment shows the tokens you keep. Unique payments are automatic.',
      ],
      [
        'Compare',
        'The left model is primary. Both estimates use the acting player’s information and are uncalibrated. Visit shares show how the search was allocated. Policy mode uses action probabilities. Select the info icon to view counts, values and timing.',
      ],
      [
        'Review',
        'Drop a Splendor Studio or SplendoRust JSON file or a completed BGA format 1 frame archive. Use the arrow keys, find a move or select a chart point. Gaps indicate incomplete information.',
      ],
      [
        'Flags',
        'Both options complete the turn using matched samples of hidden cards. A gain of at least 8 percentage points and over two sampling standard errors is flagged. Sampling error excludes model bias.',
      ],
      [
        'Offline',
        'G10 covers payments, returns, Rust noble choices, and domdomegg PPO values or extra nobles. Export before replacing a game. A seed can reproduce the deal. Share only after play.',
      ],
    ],
  );
  $('instructions').innerHTML =
    `<h2>${t('使用说明', 'Guide')}</h2>` + sections.map(([h, p]) => `<h3>${h}</h3><p>${p}</p>`).join('');
  $('guide').showModal();
};
run(async () => {
  rules = await Rules.load();
  initSettings();
  switchLine(newLine(rules));
});
