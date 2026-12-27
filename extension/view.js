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
import { icon, jewel, pattern } from './art.js';

export const brief = (id) =>
  ({
    G10: 'Puffer G10',
    Rust: 'SplendoRust',
    Dino: 'DinoBoard',
    KLENT: 'KLENT 12h',
    DinoPPO: 'Dino PPO',
    PPO: 'dom PPO',
  })[id];

export function language(toggle = false) {
  if (toggle) {
    en = !en;
    prefs.set('language', en ? 'en' : 'zh');
  }
  document.documentElement.lang = en ? 'en' : 'zh-CN';
  const labels = {
    start: ['新对局', 'New'],
    new: ['自由练习', 'Free play'],
    daily: ['每日练习', 'Daily practice'],
    seat: ['对练座位', 'Your seat'],
    duel: ['人机对练', 'Practice'],
    arena: ['模型对测', 'Match models'],
    load: ['导入', 'Import'],
    save: ['导出记录', 'Export game'],
    scan: ['全局复盘', 'Review game'],
    original: ['返回原局', 'Return'],
    help: ['使用说明', 'Guide'],
    close: ['关闭', 'Close'],
    primary: ['主模型', 'Primary model'],
    compare: ['对照模型', 'Comparison model'],
    search: ['每步搜索', 'Simulations per move'],
    settings: ['分析设置', 'Analysis settings'],
    reviewDepth: ['整局复盘', 'Review budget'],
    samples: ['分支采样', 'Paired samples'],
    colorNames: ['显示色名', 'Show color labels'],
    cancel: ['停止', 'Stop'],
    first: ['开局', 'First'],
    back: ['上一步', 'Previous'],
    next: ['下一步', 'Next'],
    last: ['末步', 'Last'],
    timeline: ['对局进度', 'Game timeline'],
    find: ['查找历史行动', 'Find a move'],
  };
  for (const el of document.querySelectorAll('[data-i]')) el.textContent = t(...labels[el.dataset.i]);
  for (const el of document.querySelectorAll('[data-title]')) {
    el.title = t(...labels[el.dataset.title]);
    el.setAttribute('aria-label', el.title);
  }
  $('lang').textContent = t('EN', '中文');
  $('lang').title = t('English', '简体中文');
  $('query').placeholder = t('黄金、P2 购买、轮数或 #步骤', 'Gold, P2 buy, round or #step');
  $('query').setAttribute('aria-label', $('query').placeholder);
  const seat = $('seat').value;
  $('seat').innerHTML =
    `<option value="0">${t('我先手', 'First')}</option><option value="1">${t('我后手', 'Second')}</option>`;
  $('seat').value = seat || '0';
}
export const name = (i) => t('白蓝绿红黑金'[i], ['W', 'B', 'G', 'R', 'K', 'Au'][i]);
const fullColor = (i) =>
  t(['白', '蓝', '绿', '红', '黑', '黄金'][i], ['White', 'Blue', 'Green', 'Red', 'Black', 'Gold'][i]);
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
const slot = (i) => 'T' + (1 + Math.floor(i / 4)) + '·' + (1 + (i % 4));
const stone = (i, n, style = '', hideOne = false) => {
  const title = fullColor(i) + ' × ' + n;
  return `<span class="stone c${i} ${style}${hideOne && n === 1 ? ' single' : ''}${n ? '' : ' none'}" title="${title}" aria-label="${title}"><span class="hue">${name(i)}</span>${hideOne && n === 1 ? '' : n}</span>`;
};
export const tokens = (a, all = false, style = '', hideOne = false) =>
  a.map((n, i) => (all || n ? stone(i, n, style, hideOne) : '')).join('');
const points = (n) => (n ? `<strong class="points">${n}${icon('star')}</strong>` : '');
function card(id, label, cards, pos, active = false, tier = null, privateCard = false) {
  const c = cards[id];
  if (!c)
    return `<div class="card empty ${tier ? 'hiddenCard' : ''}" aria-label="${tier ? t('盲留', 'Blind') + ' T' + tier : label}">
  ${tier ? pattern('back') + `<span>${icon('gem')} T${tier}</span>` : icon('gem')}</div>`;
  const title =
    label + '  ' + fullColor(c.bonus) + '  ' + c.points + t(' 分', ' pts') + ' · ' + amounts(c.cost);
  return `<div class="card c${c.bonus} ${active ? 'focus' : ''}" ${pos >= 0 ? `data-slot="${pos}"` : ''} title="${title}" aria-label="${title}">
  ${pattern('engraving')}<div class="face">${points(c.points)}<span class="cut">${jewel(c.bonus)}<small class="hue">${name(c.bonus)}</small></span></div>
  <span class="price">${tokens(c.cost)}</span>
  <small class="slot">${label}</small>${privateCard ? `<span class="blindMark" title="${t('盲留', 'Blind')}">◇</span>` : ''}
 </div>`;
}
function player(s, i, rules, duel, seat) {
  const p = s.players[i],
    active = s.current === i && s.phase !== END;
  const label = duel ? (i === seat ? t('我', 'You') : 'AI') : 'P' + (i + 1);
  const reserved = range(3)
    .map((j) => {
      const r = p.reserved[j];
      if (!r) return '<div class="card empty">' + icon('gem') + '</div>';
      return card(
        r.id,
        '#' + (j + 1),
        rules.cards,
        active ? 12 + j : -1,
        active && s.phase === PAY && s.source === 12 + j,
        r.tier,
        !r.public,
      );
    })
    .join('');
  return `<section class="player ${active ? 'actor' : ''}" aria-label="${label}">
   <div class="seat"><div><strong>${label}</strong><b>${p.points}</b>${icon('star')}</div>
    <div class="collection"><span title="${t('已购牌', 'Cards')}">${icon('cards')}${p.owned.length}</span><span title="${t('贵族', 'Nobles')}">${icon('crown')}${p.nobles.length}</span></div>
   </div>
   <div class="assets">
    <div aria-label="${t('筹码', 'Tokens')}"><i title="${t('筹码', 'Tokens')}">${icon('coin')}</i>${tokens(p.tokens, true)}</div>
    <div aria-label="${t('永久折扣', 'Discounts')}"><i title="${t('永久折扣', 'Discounts')}">${icon('cards')}</i>${tokens(p.bonuses, true, 'discount')}</div>
   </div>
   <div class="held" aria-label="${t('预留牌', 'Reserved cards')}">${reserved}</div>
 </section>`;
}
export function board(s, rules, duel, seat) {
  const market = [2, 1, 0]
    .map(
      (tier) => `<div class="tier">
  <div class="deck" data-deck="${tier}" title="${t('剩余 ', 'Remaining ') + s.remaining[tier]}">${pattern('back')}
   <strong>${['Ⅰ', 'Ⅱ', 'Ⅲ'][tier]}</strong><span>${icon('layers')}${s.remaining[tier]}</span>
  </div>
  ${range(4)
    .map((j) => {
      const i = tier * 4 + j;
      return card(s.market[i], slot(i), rules.cards, i, s.phase === PAY && s.source === i);
    })
    .join('')}</div>`,
    )
    .join('');
  const nobles = s.nobles
    .map(
      (n) =>
        `<span class="noble" data-noble="${n}" title="${t('贵族 ', 'Noble ') + (n + 1)}">${icon('crown')}${tokens(rules.nobles[n])}</span>`,
    )
    .join('');
  return (
    player(s, 1, rules, duel, seat) +
    `<div class="resources">
   <div class="bank" aria-label="${t('银行', 'Bank')}">${tokens(s.bank, true)}</div>
   <div class="nobles">${nobles}</div>
  </div><div class="market">${market}</div>` +
    player(s, 0, rules, duel, seat)
  );
}
export function visualMove(s, a, rules, compact = false) {
  if (!a) return '—';
  const [type, i] = a;
  const title = describe(s, a, rules);
  let text = '',
    detail = '';
  if (type === TAKE || type === GIVE || type === SPEND) {
    const counts = type === SPEND ? payment(s, a, rules.cards) : a.slice(1);
    text = type === TAKE ? t('拿筹', 'Take') : type === GIVE ? t('退还', 'Return') : t('支付', 'Pay');
    // A pair of equal tokens is visually distinct from a set of three colors.
    detail = sum(counts)
      ? type === TAKE
        ? counts.map((n, j) => stone(j, 1, '', true).repeat(n)).join('')
        : tokens(counts, false, '', true)
      : t('免费', 'Free');
  } else if (type === HOLD || type === BUY || type === HELD) {
    const c = rules.cards[type === HELD ? s.players[s.current].reserved[i].id : s.market[i]];
    text = type === HOLD ? t('预留', 'Hold') : t('购买', 'Buy');
    detail = `<span class="target">${type === HELD ? '#' + (i + 1) : slot(i)}</span>${jewel(c.bonus)}${c.points ? `<b>+${c.points}</b>` : ''}`;
  } else if (type === BLIND) {
    text = t('盲留', 'Blind');
    detail = icon('layers') + ' T' + (i + 1);
  } else if (type === CLAIM) {
    text = t('贵族', 'Noble');
    detail = icon('crown') + tokens(rules.nobles[i]);
  }
  return `<span class="move" title="${title}" aria-label="${title}">${compact ? '' : `<span class="verb">${text}</span>`}<span class="moveDetail">${detail}</span></span>`;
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
    return sum(cost(s, rules.cards))
      ? t('折后 ', 'Due ') + amounts(cost(s, rules.cards))
      : t('无需支付', 'Free purchase');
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
  const dx = 980 / Math.max(1, pts.length - 1);
  const x = (i) => +(10 + dx * i).toFixed(2),
    y = (v) => +(88 - 80 * v).toFixed(2);
  // Draw one filled path per uninterrupted run. Missing observations stay blank.
  const highlights = new Map();
  for (const row of entries) {
    if (
      row.pair?.flag &&
      (!highlights.has(row.turn) || highlights.get(row.turn).pair.gain < row.pair.gain)
    )
      highlights.set(row.turn, row);
  }
  let tail = 0,
    here = 0,
    areas = '',
    trace = '',
    segment = '',
    dots = '',
    start = 0;
  function finish() {
    if (!segment) return;
    areas += segment + ` L${tail} 88 H${start}Z `;
    trace += segment + ' ';
    segment = '';
  }
  const jumps = pts
    .map((p, i) => {
      if (p.i <= step) here = i;
      const v = view(p),
        flag = highlights.get(p.turn),
        a = x(i);
      if (v == null) finish();
      else {
        const b = y(v);
        if (!segment) start = a;
        segment += `${segment ? 'L' : 'M'}${a} ${b} `;
        tail = a;
        dots += `<circle cx="${a}" cy="${b}" r=".4" class="${flag ? 'warning' : 'regular'}" vector-effect="non-scaling-stroke"/>`;
      }
      const title =
        (p.phase === END
          ? t('终局', 'Final')
          : t('第 ' + turnLabel({ turns: p.turn }) + ' 轮', 'Round ' + turnLabel({ turns: p.turn }))) +
        ' · P' +
        (seat + 1) +
        ' ' +
        pct(v);
      return `<rect data-jump="${flag?.i ?? p.i}" data-x="${a / 10}" x="${a - Math.min(dx / 2, 50)}" y="0" width="${Math.min(dx, 100)}" height="96" fill="transparent" aria-label="${title}"/>`;
    })
    .join('');
  finish();
  const current = view(pts[here]);
  const mark =
    current === null
      ? ''
      : `<circle class="now" cx="${x(here)}" cy="${y(current)}" r=".5" vector-effect="non-scaling-stroke"/>`;
  return `<div class="chart"><span class="half">50%</span>
  <svg viewBox="0 0 1000 96" preserveAspectRatio="none" role="img" aria-label="${t('估计胜率曲线', 'Estimated win chance')}">
   <defs><linearGradient id="shade" x2="0" y2="1"><stop stop-color="#2aa183" stop-opacity=".20"/><stop offset="1" stop-color="#2aa183" stop-opacity=".01"/></linearGradient></defs>
   <path d="M0 48H1000" stroke="#ccd8d2" stroke-dasharray="5 5" vector-effect="non-scaling-stroke"/>
   <path d="${areas}" fill="url(#shade)"/>
   <path d="${trace}" stroke="#10816a" stroke-width="2.1" stroke-linejoin="round" stroke-linecap="round" fill="none" vector-effect="non-scaling-stroke"/>
   ${dots}<path d="M${x(here)} 3V93" stroke="#1f655a" stroke-opacity=".6" vector-effect="non-scaling-stroke"/>${mark}${jumps}
  </svg><output id="curveTip" hidden></output>
 </div>`;
}
