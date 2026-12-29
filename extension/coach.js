import { Rules, printed, ensure, equal, MAIN, RETURN, NOBLE, CLAIM, HELD } from './rules.js';
import { describe, brief, pct } from './view.js';
import { createWorker, prefs } from './platform.js';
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
    ensure(
      p.discounts.every((n, j) => n === owned.filter((k) => rules.cards[k].bonus === j).length),
      '已购牌记录不全，请展开完整对局日志。若仍不全，请下局从开局保持分析窗开启。',
    );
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
  more.textContent = '其余行动';
  rest.append(more);
  const order = p.actions
    .map((_, i) => i)
    .sort((a, b) => r.visits[b] - r.visits[a] || r.prior[b] - r.prior[a]);
  order.forEach((i, j) => {
    const a = p.actions[i],
      v = r.visits[i] / r.budget;
    let label = describe(p.s, a, rules);
    if (a[0] === HELD) {
      const c = rules.cards[p.s.players[p.s.current].reserved[a[1]].id];
      label += ' · ' + '白蓝绿红黑'[c.bonus] + c.points + '分';
    }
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
    row.append(value, label, bar);
    (j < 5 ? $('moves') : rest).append(row);
  });
  if (order.length > 5) $('moves').append(rest);
}
function refresh(f) {
  $('retry').hidden = true;
  last = f;
  const id = ++revision;
  $('moves').replaceChildren();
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
      $('status').textContent = head + ' · ' + budget + ' 次搜索';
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
export async function start() {
  const tab = Number(location.hash.slice(1));
  if (!Number.isInteger(tab) || tab <= 0) {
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
  const port = chrome.tabs.connect(tab, { name: 'studio-read', frameId: 0 });
  const timer = setTimeout(() => {
    refresh({ note: '牌桌未响应。请切回牌桌页，重新点击插件图标。' });
    $('retry').hidden = false;
  }, 5000);
  port.onMessage.addListener((message) => {
    clearTimeout(timer);
    refresh(message);
  });
  port.onDisconnect.addListener(() => {
    clearTimeout(timer);
    void chrome.runtime.lastError;
    refresh({ note: '连接已断开，请在牌桌页重新点插件图标' });
  });
  window.addEventListener('pagehide', () => port.disconnect());
}
