import {
  range,
  sum,
  MAIN,
  PAY,
  RETURN,
  NOBLE,
  END,
  TAKE,
  HOLD,
  BLIND,
  BUY,
  HELD,
  SPEND,
  GIVE,
  CLAIM,
  cost,
  payment,
  turnLabel,
} from './rules.js';
import { prefs } from './platform.js';
export const $ = (id) => document.getElementById(id);
export let en = prefs.get('language') === 'en';
export const t = (zh, eng) => (en ? eng : zh);
export const pct = (v) => (v == null ? '—' : (v * 100).toFixed(1) + '%');
export const delta = (v) => (v > 0 ? '+' : '') + (v * 100).toFixed(1) + t(' 个百分点', ' pp');
export const formatTime = (ms) => (ms < 1000 ? Math.round(ms) + ' ms' : (ms / 1000).toFixed(1) + ' s');
export function language(toggle = false) {
  if (toggle) {
    en = !en;
    prefs.set('language', en ? 'en' : 'zh');
  }
  document.documentElement.lang = en ? 'en' : 'zh-CN';
  const labels = {
    load: ['导入记录', 'Import'],
    save: ['导出', 'Export'],
    new: ['新练习', 'New study'],
    daily: ['每日练习', 'Daily'],
    duel: ['与主模型对练', 'Play primary'],
    scan: ['全局复盘', 'Review game'],
    arena: ['模型对测', 'Match models'],
    help: ['使用说明', 'Guide'],
    primary: ['主模型', 'Primary'],
    compare: ['对照模型', 'Compare'],
    search: ['每步搜索', 'Simulations'],
    find: ['查找历史行动', 'Find a move'],
    reviewDepth: ['整局复盘每步', 'Review budget'],
    samples: ['分支采样', 'Paired samples'],
    original: ['返回原记录', 'Original record'],
    cancel: ['停止', 'Stop'],
  };
  for (const el of document.querySelectorAll('[data-i]')) el.textContent = t(...labels[el.dataset.i]);
  $('lang').textContent = t('English', '中文');
  $('query').placeholder = t('黄金、P2 购买、轮数或 #步骤', 'Gold, P2 buy, round or #step');
  $('query').setAttribute('aria-label', $('query').placeholder);
  $('offline').textContent = t('离线 · 0.2', 'OFFLINE · 0.2');
  $('seat').setAttribute('aria-label', t('我的座位', 'My seat'));
  const seat = $('seat').value;
  $('seat').innerHTML =
    '<option value="0">' +
    t('我先手', 'I start') +
    '</option><option value="1">' +
    t('我后手', 'I play second') +
    '</option>';
  $('seat').value = seat || '0';
  $('note').textContent = t(
    '所有计算均在本机完成。可拖入已结束的 BGA format 1 快照、SplendoRust 记录或 Study JSON。方向键逐步复盘。',
    'Local inference. Drop a finished BGA format 1 archive, SplendoRust journal or Study JSON. Use arrow keys to navigate.',
  );
}
const colors = ['#f3f1e7', '#2767ae', '#11775d', '#b44038', '#303d47', '#f1c459'];
export const name = (i) => t('白蓝绿红黑金'[i], ['W', 'B', 'G', 'R', 'K', 'Au'][i]);
export const amounts = (a) =>
  a
    .map((n, i) => (n ? name(i) + '×' + n : ''))
    .filter(Boolean)
    .join(' ') || t('免费', 'Free');
export function afterPayment(s, action, rules) {
  const paid = payment(s, action, rules.cards);
  const left = s.players[s.current].tokens.map((n, i) => n - paid[i]);
  return t('剩余 ', 'Keep ') + (sum(left) ? amounts(left) : t('无筹码', 'no tokens'));
}
export const tokens = (a, all = false) =>
  a
    .map((n, i) =>
      all || n
        ? '<span class="gem c' +
          i +
          '" style="--gem:' +
          colors[i] +
          '">' +
          name(i) +
          '<b>' +
          n +
          '</b></span>'
        : '',
    )
    .join('');
const slot = (i) => 'T' + (1 + Math.floor(i / 4)) + '·' + (1 + (i % 4));
function card(id, label, cards, active = false, tier = null) {
  const c = cards[id];
  if (!c)
    return (
      '<div class="card empty">' +
      (tier ? 'T' + tier + ' · ' + t('盲留', 'Hidden') : label + ' —') +
      '</div>'
    );
  return (
    '<div class="card ' +
    (active ? 'focus' : '') +
    '" style="--edge:' +
    colors[c.bonus] +
    '"><div><small>' +
    label +
    '</small><b>' +
    (c.points ? '+' + c.points : '') +
    '</b><span class="bonus c' +
    c.bonus +
    '">' +
    name(c.bonus) +
    '</span></div><div>' +
    tokens(c.cost) +
    '</div></div>'
  );
}
function player(s, i, rules, duel, seat) {
  const p = s.players[i];
  const reserved = p.reserved
    .map((r, j) =>
      card(
        r.id,
        '#' + (j + 1) + (r.public ? '' : ' ◇'),
        rules.cards,
        s.phase === PAY && s.current === i && s.source === 12 + j,
        r.tier,
      ),
    )
    .join('');
  return (
    '<section class="player ' +
    (s.current === i && s.phase !== END ? 'actor' : '') +
    '"><div class="seat"><strong>P' +
    (i + 1) +
    (duel ? (seat === i ? t(' · 我', ' · Me') : ' · AI') : '') +
    '</strong><b>' +
    p.points +
    '<small> ' +
    t('分', 'pts') +
    '</small></b><small>' +
    p.owned.length +
    t(' 张', ' cards') +
    ' · ♛ ' +
    p.nobles.length +
    '</small></div>' +
    '<div class="assets"><div><small>' +
    t('筹码', 'Tokens') +
    '</small>' +
    tokens(p.tokens, true) +
    '</div>' +
    '<div><small>' +
    t('折扣', 'Bonus') +
    '</small>' +
    tokens(p.bonuses, true) +
    '</div></div>' +
    (reserved ? '<div class="held">' + reserved + '</div>' : '') +
    '</section>'
  );
}
export function board(s, rules, duel, seat) {
  const market = [2, 1, 0]
    .map(
      (tier) =>
        '<div class="tier"><div><b>T' +
        (tier + 1) +
        '</b><small>▤ ' +
        s.remaining[tier] +
        '</small></div>' +
        range(4)
          .map((j) => {
            const i = tier * 4 + j;
            return card(s.market[i], slot(i), rules.cards, s.phase === PAY && s.source === i);
          })
          .join('') +
        '</div>',
    )
    .join('');
  return (
    player(s, 1, rules, duel, seat) +
    '<div class="bank"><div><small>' +
    t('银行', 'Bank') +
    '</small>' +
    tokens(s.bank, true) +
    '</div>' +
    '<div class="nobles">' +
    s.nobles.map((n) => '<span>♛' + (n + 1) + ' ' + tokens(rules.nobles[n]) + '</span>').join('') +
    '</div></div>' +
    market +
    player(s, 0, rules, duel, seat)
  );
}
export function describe(s, a, rules) {
  if (!a) return '—';
  const [kind, i] = a;
  if (kind === TAKE) return t('拿 ', 'Take ') + amounts(a.slice(1, 6));
  if (kind === HOLD || kind === BUY) {
    const c = rules.cards[s.market[i]];
    return (
      (kind === HOLD ? t('预留 ', 'Hold ') : t('购买 ', 'Buy ')) +
      slot(i) +
      ' ' +
      name(c.bonus) +
      (c.points ? ' +' + c.points : '')
    );
  }
  if (kind === BLIND) return t('盲留 ', 'Blind ') + 'T' + (i + 1);
  if (kind === HELD) return t('购买预留 #', 'Buy held #') + (i + 1);
  if (kind === SPEND) return t('支付 ', 'Pay ') + amounts(payment(s, a, rules.cards));
  if (kind === GIVE) return t('退还 ', 'Return ') + amounts(a.slice(1));
  if (kind === CLAIM) return t('选择贵族 ', 'Noble ') + (i + 1);
  return '—';
}
export function phaseTitle(s, rules) {
  if (s.phase === PAY)
    return (
      t('选择支付方式', 'Choose payment') + ' · ' + t('折后 ', 'Due ') + amounts(cost(s, rules.cards))
    );
  if (s.phase === RETURN)
    return t('退还筹码', 'Return tokens') + ' × ' + (sum(s.players[s.current].tokens) - 10);
  if (s.phase === NOBLE) return t('选择贵族', 'Choose a noble');
  if (s.phase === END) return t('对局结束', 'Game over');
  return (
    t('第 ', 'Round ') + turnLabel(s) + t(' 轮', '') + ' · P' + (s.current + 1) + t(' 行动', ' to act')
  );
}
export function skipReason(code) {
  const messages = {
    hidden: [
      '行动方的盲留牌不在记录中，跳过估值。',
      'Private reserve missing for the acting player. Evaluation skipped.',
    ],
    ambiguous: [
      '记录无法唯一确定已购买或预留的牌，跳过估值。',
      'Ambiguous purchased or reserved cards. Evaluation skipped.',
    ],
    blocked: ['无合法行动，未判胜负。', 'No legal moves. No winner assigned.'],
    partial: ['记录将退筹拆成了多步，跳过此步。', 'Partial token return. This step was skipped.'],
    legacy: [
      '旧版规则与当前候选集不同，跳过该步。',
      'Legacy action outside the current rules. Skipped.',
    ],
  };
  return t(...(messages[code] || messages.blocked));
}
export function curve(entries, step, seat) {
  const pts = entries.filter((p) => p.phase === MAIN || p.phase === END);
  if (!pts.length) return '';
  const view = (p) => (p.p1 == null ? null : seat ? 1 - p.p1 : p.p1);
  const x = (i) => 36 + Math.round((920 * i) / Math.max(1, pts.length - 1)),
    y = (v) => Math.round(136 - 118 * v);
  let path = '',
    dots = '',
    pen = false;
  const highlights = new Set(entries.filter((p) => p.pair?.flag).map((p) => p.turn));
  let here = 0;
  pts.forEach((p, i) => {
    if (p.i <= step) here = i;
    const v = view(p);
    if (v === null) {
      pen = false;
      return;
    }
    path += (pen ? 'L' : 'M') + x(i) + ' ' + y(v) + ' ';
    pen = true;
    const flag = highlights.has(p.turn);
    dots +=
      '<circle cx="' +
      x(i) +
      '" cy="' +
      y(v) +
      '" r="' +
      (flag ? 5 : 2.7) +
      '" fill="' +
      (flag ? '#cc6135' : '#167555') +
      '"/>';
  });
  const bar = 920 / Math.max(1, pts.length - 1);
  const jumps = pts
    .map(
      (p, i) =>
        '<rect data-jump="' +
        p.i +
        '" x="' +
        (x(i) - Math.min(24, bar / 2)) +
        '" width="' +
        Math.min(48, bar) +
        '" y="6" height="136" fill="transparent"><title>#' +
        p.i +
        ' · P' +
        (seat + 1) +
        ' ' +
        pct(view(p)) +
        '</title></rect>',
    )
    .join('');
  const ticks = pts
    .map((p, i) =>
      i % Math.max(1, Math.ceil(pts.length / 10)) === 0
        ? '<text text-anchor="middle" x="' + x(i) + '" y="152">' + p.turn + '</text>'
        : '',
    )
    .join('');
  return (
    '<svg viewBox="0 0 990 154" role="img" aria-label="' +
    t('估计胜率曲线', 'Estimated chances') +
    '">' +
    [0, 0.5, 1]
      .map(
        (v) =>
          '<text x="0" y="' +
          (y(v) + 4) +
          '">' +
          v * 100 +
          '%</text><path d="M36 ' +
          y(v) +
          ' H965" stroke="#d9e2db" stroke-dasharray="4 4"/>',
      )
      .join('') +
    '<path d="' +
    path +
    '" stroke="#167555" fill="none" stroke-width="2.6"/>' +
    dots +
    '<path d="M' +
    x(here) +
    ' 9 V143" stroke="#c89334" stroke-width="2"/>' +
    ticks +
    jumps +
    '</svg>'
  );
}
