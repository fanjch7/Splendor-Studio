import { Rules, printed, ensure, equal, MAIN, RETURN, NOBLE, CLAIM, HELD, HOLD, BUY, BLIND, TAKE, GIVE } from './rules.js';
import { describe, brief, pct, t, name } from './view.js';
import { mountArt, icon, jewel, pattern } from './art.js';
import { createWorker, prefs } from './platform.js';
mountArt();
const $ = (id) => document.getElementById(id);
let rules;
function decode(f) {
  const current = f.current,
    phase = { play: MAIN, discard: RETURN, noble: NOBLE }[f.phase];
  ensure([0, 1].includes(current) && phase !== undefined && f.nobles.length === 3, '等待牌桌完整显示');
  const card = (c) => {
    const id = rules.ids.get(printed(c));
    ensure(id !== undefined, '等待牌面更新');
    return id;
  };
  const nobles = (seat) =>
    f.nobles.filter((n) => n.owner === seat).map((n) => rules.nobles.findIndex((v) => equal(v, n.cost)));
  const players = f.players.map((p, i) => {
    const owned = p.owned.map(card);
    const missing = p.discounts.map((n, j) => n - owned.filter((k) => rules.cards[k].bonus === j).length);
    ensure(missing.every((n) => n >= 0), '等待已购牌与折扣同步');
    if (missing.some(Boolean)) {
      const detail = missing.map((n, j) => n ? '白蓝绿红黑'[j] + '×' + n : '').filter(Boolean).join('、');
      throw Error((i === current ? '我方' : '对手') + '已购牌待确认（' + detail + '）。请展开完整日志，系统会自动重查。');
    }
    ensure(
      p.score === owned.reduce((v, k) => v + rules.cards[k].points, 3 * nobles(i).length),
      '等待分数同步',
    );
    return {
      tokens: p.tokens,
      bonuses: p.discounts,
      points: p.score,
      owned,
      nobles: nobles(i),
      reserved: p.hand.map((h) => ({
        id: i === current ? card(h.face) : null,
        tier: h.tier,
        public: false,
      })),
    };
  });
  let turns = f.turn;
  if (turns == null) {
    ensure(Number.isInteger(f.move), '等待回合信息');
    turns = Math.max(current, f.move - 1 - (phase === MAIN ? 0 : 1));
    if (turns % 2 !== current) turns--;
  }
  ensure(turns % 2 === current, '等待行动方同步');
  return rules.restore({
    current,
    turns,
    phase,
    source: 0,
    final: current === 1 && players[0].points >= 15,
    bank: f.bank,
    remaining: f.decks,
    market: f.market.flat().map((c) => (c ? card(c) : null)),
    nobles: nobles(-1),
    players,
  });
}
let worker,
  last,
  revision = 0,
  pending = false;
function render(p, r) {
  const rest = document.createElement('details'),
    more = document.createElement('summary');
  more.innerHTML = t('其余行动', 'More moves') + ' (' + (p.actions.length - 5) + ')' + icon('down');
  rest.append(more);
  const order = p.actions
    .map((_, i) => i)
    .sort((a, b) => r.visits[b] - r.visits[a] || r.prior[b] - r.prior[a]);
  order.forEach((i, j) => {
    const a = p.actions[i],
      v = r.visits[i] / r.budget;
    const [kind, slot] = a;
    const card = [HOLD, BUY].includes(kind) ? rules.cards[p.s.market[slot]] :
      kind === HELD ? rules.cards[p.s.players[p.s.current].reserved[slot].id] : null;
    let label, position;
    if (card) {
      const code = card.cost.filter(Boolean).sort((x, y) => y - x).join('');
      const verb = kind === HOLD ? t('预留', 'Hold') : t('购买', 'Buy');
      label = verb + ' ' + code + t(`${'白蓝绿红黑'[card.bonus]}（${card.points}分）`,
        ` ${['White','Blue','Green','Red','Black'][card.bonus]} (${card.points} pt)`);
      const tier = 1 + Math.floor(slot / 4), column = 1 + (slot % 4);
      position = kind === HELD ? t(`已预留 · 第${slot + 1}张`, `Reserved #${slot + 1}`) :
        t(`第${tier}层左起第${column}张`, `Tier ${tier}, #${column} from left`);
    } else if (kind === BLIND) {
      label = t(`盲留 第${slot + 1}层牌堆`, `Blind hold from tier ${slot + 1}`);
    } else label = describe(p.s, a, rules);
    if (a[0] === CLAIM) {
      const req = rules.nobles[p.s.nobles[a[1]]];
      if (req) label += ' ' + req.map((x, k) => (x ? '白蓝绿红黑'[k] + x : '')).join('');
    }
    const row = document.createElement('article'),
      value = document.createElement('b'),
      bar = document.createElement('u'),
      fill = document.createElement('span');
    value.textContent = '(' + pct(v) + ')';
    row.title = r.visits[i] + ' / ' + r.budget;
    fill.style.width = v * 100 + '%';
    bar.append(fill);
    const action = document.createElement('div');
    action.className = 'action';
    if (a[0] === TAKE || a[0] === GIVE) {
      action.append(a[0] === TAKE ? t('拿取', 'Take') : t('退还', 'Return'));
      a.slice(1, a[0] === TAKE ? 6 : 7).forEach((count, k) => {
        if (!count) return;
        const chip = document.createElement('span');
        chip.className = 'chip';
        chip.innerHTML = k === 5 ? icon('coin') : jewel(k);
        chip.append(name(k) + (count > 1 ? '×' + count : ''));
        action.append(chip);
      });
    } else {
      action.innerHTML = card ? jewel(card.bonus) : icon(a[0] === CLAIM ? 'crown' : 'cards');
      if (card) {
        const title = document.createElement('span');
        const location = document.createElement('small');
        location.textContent = position;
        title.append(label, location);
        action.append(title);
      } else action.append(label);
    }
    if (!j) {
      const badge = document.createElement('strong');
      badge.innerHTML = icon('star') + t('首选行动', 'Top move');
      row.insertAdjacentHTML('afterbegin', pattern('engraving'));
      row.append(badge);
    } else {
      const rank = document.createElement('span');
      rank.className = 'rank';
      rank.textContent = String(j + 1).padStart(2, '0');
      row.append(rank);
    }
    row.append(action, value, bar);
    (j < 5 ? $('moves') : rest).append(row);
  });
  if (order.length > 5) $('moves').append(rest);
}
function refresh(f) {
  $('retry').hidden = true;
  last = f;
  const id = ++revision;
  $('moves').replaceChildren();
  document.documentElement.scrollTop = 0;
  if (pending) {
    worker.terminate();
    worker = null;
    pending = false;
  }
  if (f.note) {
    $('status').textContent = f.note;
    return;
  }
  try {
    const p = decode(f),
      budget = Number($('budget').value),
      model = $('model').value;
    const head =
      'P' +
      (p.s.current + 1) +
      ' · 第 ' +
      (1 + Math.floor(p.s.turns / 2)) +
      ' 轮' +
      (f.turn == null ? '（估计）' : '');
    $('status').textContent = head + ' · 正在搜索…';
    worker ??= createWorker();
    pending = true;
    worker.onerror = () => {
      if (revision === id) refresh({ note: '模型加载失败，请重新打开分析窗' });
    };
    worker.onmessage = ({ data }) => {
      if (data.id !== revision) return;
      if (data.progress) {
        if (data.progress.n)
          $('status').textContent = head + ' · 搜索 ' + data.progress.n + ' / ' + budget;
        return;
      }
      pending = false;
      if (data.error) {
        $('status').textContent = data.error;
        $('retry').hidden = false;
        return;
      }
      $('status').textContent = head;
      render(p, data.result.one);
    };
    worker.postMessage({ id, type: 'inspect', s: p.s, model, budget });
  } catch (e) {
    $('status').textContent = '局面未就绪 · ' + e.message;
  }
}
for (const [id, values] of [
  ['model', ['Dino', 'Rust', 'KLENT', 'DinoPPO', 'G10', 'PPO']],
  ['budget', [512, 256, 128, 64, 16]],
]) {
  const el = $(id);
  for (const v of values) el.add(new Option(id === 'model' ? brief(v) : v + ' 次搜索', v));
  const key = 'coach-' + id,
    stored = prefs.get(key);
  if (values.map(String).includes(stored)) el.value = stored;
  el.onchange = () => {
    prefs.set(key, el.value);
    if (last) refresh(last);
  };
}
export async function start(channel) {
  if (window === parent) {
    refresh({ note: '无法连接。请在 BGA 牌桌重新点击插件图标。' });
    return;
  }
  $('status').textContent = '正在加载本地规则…';
  try {
    rules = await Rules.load();
  } catch (error) {
    console.error(error);
    $('status').textContent = '规则引擎加载失败 · study.wasm。请重试，仍失败请重新加载扩展。';
    $('retry').hidden = false;
    return;
  }
  $('status').textContent = '正在读取牌桌…';
  const timer = setTimeout(() => {
    refresh({ note: '牌桌未响应。请切回牌桌页，重新点击插件图标。' });
    $('retry').hidden = false;
  }, 5000);
  channel.then((port) => {
    const size = new ResizeObserver(() => port.postMessage({ height: document.body.offsetHeight }));
    size.observe(document.body);
    port.onmessage = ({ data }) => {
      clearTimeout(timer);
      refresh(data);
    };
    window.addEventListener('pagehide', () => {
      size.disconnect();
      port.close();
    });
  });
}
