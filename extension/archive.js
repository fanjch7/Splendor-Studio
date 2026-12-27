// Import finished, single-view format-1 frame archives. All matching is
// forward-only. Never look ahead for the identity of a past blind reserve.
import {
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
  sum,
  key,
  range,
  equal,
  ensure,
  move,
  find,
  payment,
} from './rules.js';

const diff = (a, b) => a.map((n, i) => n - b[i]);
const same = (a, b) =>
  equal(
    a.slice().sort((x, y) => x - y),
    b.slice().sort((x, y) => x - y),
  );
const minus = (a, b) => {
  const out = a.slice();
  for (const n of b) {
    const i = out.indexOf(n);
    if (i >= 0) out.splice(i, 1);
  }
  return out;
};
const vec = (a, n, max = 90) =>
  Array.isArray(a) && a.length === n && a.every((v) => Number.isInteger(v) && v >= 0 && v <= max);
const levels = (hand, seat, view, cards) => hand.map((id) => (seat === view ? cards[id].tier : -id));
function readFrame(f, card, noble, view, rules) {
  ensure(
    Number.isSafeInteger(f.move) && f.move >= 0 && Array.isArray(f.market) && f.market.length === 3,
  );
  const market = f.market.flatMap((row, t) => {
    ensure(Array.isArray(row) && row.length <= 4, 'Market width');
    return range(4).map((i) => {
      if (row[i] == null) return null;
      const id = card(row[i]);
      ensure(rules.cards[id].tier === t + 1, 'Market tier');
      return id;
    });
  });
  const shown = market.filter((v) => v !== null);
  ensure(new Set(shown).size === shown.length && vec(f.deck, 3, 36), 'Market/decks');
  ensure(vec(f.bank, 6, 5) && Array.isArray(f.p) && f.p.length === 2, 'Bank');
  const players = f.p.map((p, i) => {
    ensure(
      vec(p.b, 5) && vec(p.g, 6, 5) && vec([p.s], 1, 255) && Array.isArray(p.hand) && p.hand.length <= 3,
      'Player fields',
    );
    const hand = i === view ? p.hand.map(card) : p.hand.slice();
    if (i !== view)
      ensure(
        hand.every((n) => Number.isInteger(n) && n >= -3 && n <= -1),
        'Opponent hand must be hidden',
      );
    return { hand, points: p.s, bonuses: p.b, tokens: p.g };
  });
  ensure(
    f.bank.every((v, i) => v + players[0].tokens[i] + players[1].tokens[i] === (i === 5 ? 5 : 4)),
    'Token supply',
  );
  ensure(Array.isArray(f.nobles) && f.nobles.length <= 3, 'Noble count');
  const nobles = f.nobles.map(noble);
  ensure(new Set(nobles).size === nobles.length, 'Duplicate noble');
  return { market, players, bank: f.bank, remaining: f.deck, nobles, shown };
}

function bought(c, before, after, points) {
  const paid = diff(before.tokens, after.tokens);
  const cost = c.cost.map((v, i) => Math.max(0, v - before.bonuses[i]));
  return (
    c.points === points &&
    after.bonuses[c.bonus] === before.bonuses[c.bonus] + 1 &&
    paid.every((n, i) => n >= 0 && (i === 5 || n <= cost[i])) &&
    sum(paid) === sum(cost)
  );
}
function publicState(f, h, turns, phase) {
  const current = turns % 2;
  const players = f.players.map((p, i) => ({
    tokens: p.tokens,
    points: p.points,
    bonuses: p.bonuses,
    owned: h.owned[i].slice(),
    nobles: h.nobles[i].slice(),
    reserved: h.hands[i].map((r) => ({ ...r, id: i !== current && !r.public ? null : r.id })),
  }));
  const final = phase === END || (current === 1 && players[0].points >= 15);
  return {
    current,
    turns,
    phase,
    source: 0,
    final,
    bank: f.bank,
    remaining: f.remaining,
    market: f.market,
    nobles: f.nobles,
    players,
  };
}
function position(f, options, turns, phase, rules) {
  const s = publicState(f, options[0], turns, phase);
  // A diagnostic snapshot with missing private information is display-only.
  if (options.length !== 1 || s.players[s.current].reserved.some((r) => r.id === null)) {
    if (options.length !== 1)
      for (let i = 0; i < 2; i++) {
        const p = s.players[i];
        p.owned = p.owned.map((id) => (options.every((h) => h.owned[i].includes(id)) ? id : null));
        p.reserved = p.reserved.map((r, j) =>
          options.every((h) => h.hands[i][j]?.id === r.id) ? r : { ...r, id: null, public: false },
        );
      }
    return { s, actions: [], skip: options.length !== 1 ? 'ambiguous' : 'hidden' };
  }
  return rules.restore(s);
}
function possibleTake(bank, delta, count) {
  const candidates = [];
  for (let mask = 1; mask < 32; mask++) {
    const a = range(5).map((i) => +!!(mask & (1 << i)));
    const n = bank.slice(0, 5).filter((x) => x > 0).length;
    if (sum(a) === Math.min(3, n) && a.every((v, i) => v <= bank[i])) candidates.push(a);
  }
  for (let i = 0; i < 5; i++) if (bank[i] >= 4) candidates.push(range(5).map((j) => (i === j ? 2 : 0)));
  return candidates.filter((a) => {
    const ret = diff([...a, 0], delta);
    return ret.every((v) => v >= 0) && sum(ret) <= Math.max(0, count + sum(a) - 10);
  });
}
function histories(options, ctx) {
  const { f, seat, kind, removed, after, tier, claim, view, rules, points, card, before } = ctx;
  const result = new Map(),
    me = after.players[seat],
    old = before.players[seat];
  for (const h of options) {
    const hand = h.hands[seat];
    let variants = [{ id: null, j: -1 }];
    if (kind === 'buy') variants = [{ id: removed, j: -1 }];
    if (kind === 'buy_hand') {
      variants = [];
      for (const [j, r] of hand.entries()) {
        if (r.tier !== tier) continue;
        if (r.id !== null) variants.push({ id: r.id, j });
        else {
          const hiddenCandidates = f.card != null ? [card(f.card)] : range(90);
          for (const id of hiddenCandidates) if (rules.cards[id].tier === tier) variants.push({ id, j });
        }
      }
    }
    for (const { id, j } of variants) {
      if (id !== null) {
        if (!bought(rules.cards[id], old, me, points)) continue;
        if (kind === 'buy_hand' && f.card != null && card(f.card) !== id) continue;
      }
      const next = structuredClone(h);
      if (claim != null) next.nobles[seat].push(claim);
      if (j >= 0) next.hands[seat].splice(j, 1);
      if (id !== null) next.owned[seat].push(id);
      if (kind === 'reserve' || kind === 'blind') {
        const add = kind === 'reserve' ? removed : seat === view ? minus(me.hand, old.hand)[0] : null;
        if (add !== null && rules.cards[add]?.tier !== tier) continue;
        next.hands[seat].push({ tier, id: add, public: kind === 'reserve' });
      }
      if (
        !same(
          next.hands[view].map((r) => r.id),
          after.players[view].hand,
        )
      )
        continue;
      if (
        !same(
          next.hands[1 - view].map((r) => -r.tier),
          after.players[1 - view].hand,
        )
      )
        continue;
      const seen = [
        ...after.shown,
        ...next.owned.flat(),
        ...next.hands
          .flat()
          .map((r) => r.id)
          .filter((id) => id != null),
      ];
      if (seen.length !== new Set(seen).size) continue;
      result.set(JSON.stringify(next), next);
      ensure(result.size <= 256, 'Too many possible hidden histories');
    }
  }
  ensure(result.size, 'No consistent card history');
  return [...result.values()];
}

export function bga(rules, raw) {
  ensure(
    raw.players?.length === 2 && raw.frames.length >= 2 && raw.frames.length <= 500,
    'Two-player format 1 archive required',
  );
  const ids = raw.players.map((p) => String(p.id)),
    view = ids.indexOf(String(raw.view));
  ensure(view >= 0 && ids[0] !== ids[1], 'Viewpoint');
  const card = (id) => {
    const row = raw.cards?.[id];
    ensure(
      Number.isInteger(id) && row?.length === 4 && vec(row.slice(0, 3), 3, 5) && vec(row[3], 5, 7),
      'Card description',
    );
    const mapped = rules.ids.get(key(row.flat()));
    ensure(mapped !== undefined, 'Unknown card');
    return mapped;
  };
  const noble = (id) => {
    const n = rules.nobles.findIndex((v) => equal(v, raw.nobles?.[id] || []));
    ensure(Number.isInteger(id) && n >= 0, 'Unknown noble');
    return n;
  };
  let options = [{ owned: [[], []], nobles: [[], []], hands: [[], []] }],
    turns = 0,
    phase = MAIN;
  let before = readFrame(raw.frames[0], card, noble, view, rules);
  ensure(
    before.shown.length === 12 &&
      equal(before.remaining, [36, 26, 16]) &&
      before.nobles.length === 3 &&
      before.players.every((p) => !sum(p.tokens) && !sum(p.bonuses) && !p.points && !p.hand.length),
    'Missing opening',
  );
  const frames = [position(before, options, turns, phase, rules)];
  const skipped = new Set(raw.ui_skips || []);
  for (let n = 1; n < raw.frames.length; n++) {
    const f = raw.frames[n],
      seat = turns % 2,
      prev = frames.at(-1);
    try {
      const after = readFrame(f, card, noble, view, rules);
      const last = raw.frames[n - 1].move;
      ensure(
        f.move > last &&
          f.move - last <= 100 &&
          range(f.move - last - 1).every((k) => skipped.has(last + k + 1)),
        'Frame order',
      );
      ensure(phase !== END && (f.actor == null || seat === f.actor), 'Actor');
      const a = before.players[seat],
        b = after.players[seat];
      const other = before.players[1 - seat],
        q = after.players[1 - seat];
      ensure(
        equal(other.tokens, q.tokens) &&
          equal(other.bonuses, q.bonuses) &&
          same(other.hand, q.hand) &&
          other.points === q.points,
        'Opponent changed',
      );
      const removed = minus(before.shown, after.shown),
        added = minus(after.shown, before.shown);
      const awarded = minus(before.nobles, after.nobles),
        claim = awarded[0];
      ensure(awarded.length <= 1 && !minus(after.nobles, before.nobles).length, 'Nobles changed');
      if (claim != null)
        ensure(
          rules.nobles[claim].every((v, i) => v <= b.bonuses[i]),
          'Unearned noble',
        );
      const gain = diff(b.tokens, a.tokens),
        bonus = diff(b.bonuses, a.bonuses),
        points = b.points - a.points - 3 * awarded.length;
      let kind = f.kind;
      if (!kind || ['other', 'unknown'].includes(kind)) {
        kind =
          sum(bonus) > 0
            ? removed.length
              ? 'buy'
              : 'buy_hand'
            : b.hand.length > a.hand.length
              ? removed.length
                ? 'reserve'
                : 'blind'
              : phase === RETURN
                ? 'discard'
                : phase === NOBLE
                  ? 'noble'
                  : 'take';
      }
      const purchase = kind === 'buy' || kind === 'buy_hand';
      ensure(
        phase === MAIN
          ? ['take', 'reserve', 'blind', 'buy', 'buy_hand'].includes(kind)
          : phase === RETURN
            ? kind === 'discard'
            : kind === 'noble',
        'Phase',
      );
      ensure(
        purchase
          ? points >= 0 && points <= 5 && sum(bonus) === 1 && bonus.every((x) => x >= 0)
          : points === 0 && bonus.every((x) => !x),
        'Score or bonus',
      );
      if (f.card_points != null) ensure(f.card_points === points, 'Printed score');
      const market = kind === 'buy' || kind === 'reserve';
      ensure(removed.length === +market && added.length <= +market, 'Market change');
      const old = levels(a.hand, seat, view, rules.cards),
        now = levels(b.hand, seat, view, rules.cards);
      const change = kind === 'buy_hand' ? minus(old, now) : minus(now, old);
      const tier = change[0];
      if (['reserve', 'blind', 'buy_hand'].includes(kind))
        ensure(change.length === 1 && now.length - old.length === (purchase ? -1 : 1), 'Hand size');
      else ensure(same(old, now), 'Unexpected reserve change');
      const drawTier = market ? rules.cards[removed[0]].tier : kind === 'blind' ? tier : 0;
      const draws = drawTier && before.remaining[drawTier - 1] > 0;
      ensure(
        added.length === +(market && draws) && added.every((id) => rules.cards[id].tier === drawTier),
        'Refill',
      );
      ensure(kind !== 'blind' || draws, 'Empty deck');
      ensure(
        equal(
          after.remaining,
          before.remaining.map((v, i) => v - +(draws && i + 1 === drawTier)),
        ),
        'Deck counts',
      );
      let action = null;
      if (kind === 'take') {
        const candidates = possibleTake(before.bank, gain, sum(a.tokens));
        ensure(candidates.length, 'Token take');
        if (candidates.length === 1) action = move(TAKE, ...candidates[0]);
        else prev.uncertain = true;
      } else if (kind === 'blind' || kind === 'reserve') {
        const received = [0, 0, 0, 0, 0, +(before.bank[5] > 0)],
          ret = diff(received, gain);
        ensure(
          ret.every((v) => v >= 0) && sum(ret) <= Math.max(0, sum(a.tokens) + received[5] - 10),
          'Reserve tokens',
        );
        action =
          kind === 'blind' ? move(BLIND, tier - 1) : move(HOLD, before.market.indexOf(removed[0]));
      } else if (kind === 'buy') action = move(BUY, before.market.indexOf(removed[0]));
      else if (kind === 'discard') {
        ensure(
          gain.every((v) => v <= 0) && sum(gain) < 0 && -sum(gain) <= sum(a.tokens) - 10,
          'Return count',
        );
        action = move(GIVE, ...gain.map((v) => -v));
      } else if (kind === 'noble') {
        ensure(claim != null && gain.every((v) => !v), 'Noble choice');
        action = move(CLAIM, claim);
      }
      const previous = options;
      options = histories(options, {
        f,
        seat,
        kind,
        removed: removed[0],
        after,
        tier,
        claim,
        view,
        rules,
        points,
        card,
        before,
      });
      if (kind === 'buy_hand' && previous.length === 1 && options.length === 1) {
        const id = options[0].owned[seat].at(-1),
          slot = previous[0].hands[seat].findIndex((r) => r.id === id);
        if (slot >= 0) action = move(HELD, slot);
      }
      prev.step = f.move;
      if (action && !prev.skip) {
        const idx = find(prev, action);
        if (idx < 0 && kind === 'discard' && sum(b.tokens) > 10) prev.skip = 'partial';
        else {
          ensure(idx >= 0, 'Illegal recorded action');
          prev.actual = action;
          if (purchase) {
            rules.restore(prev.s);
            const pending = rules.apply(idx),
              paid = move(SPEND, ...gain.slice(0, 5).map((v) => -v));
            ensure(
              pending.s.phase === PAY &&
                find(pending, paid) >= 0 &&
                equal(
                  payment(pending.s, paid, rules.cards),
                  gain.map((v) => -v),
                ),
              'Payment',
            );
            pending.actual = paid;
            pending.step = f.move;
            frames.push(pending);
          }
          if ((kind === 'take' || kind === 'reserve' || kind === 'blind') && sum(b.tokens) <= 10) {
            const received =
              kind === 'take' ? [...action.slice(1, 6), 0] : [0, 0, 0, 0, 0, +(before.bank[5] > 0)];
            const returned = diff(received, gain);
            if (sum(returned) > 0) prev.follow = [move(GIVE, ...returned)];
          }
        }
      }
      const eligible = after.nobles.filter((id) => rules.nobles[id].every((v, i) => b.bonuses[i] >= v));
      const pending = sum(b.tokens) > 10 ? RETURN : claim == null && eligible.length ? NOBLE : MAIN;
      if (pending === MAIN) turns++;
      phase =
        pending === MAIN && turns % 2 === 0 && Math.max(...after.players.map((p) => p.points)) >= 15
          ? END
          : pending;
      if (f.phase != null)
        ensure(['play', 'pay', 'discard', 'noble', 'end'][phase] === f.phase, 'Recorded phase');
      if (f.next_actor != null) ensure(f.next_actor === turns % 2, 'Next seat');
      frames.push(position(after, options, turns, phase, rules));
      before = after;
    } catch (err) {
      throw Error('Frame #' + n + ' · ' + err.message);
    }
  }
  ensure(
    phase === END &&
      equal(
        before.players.map((p) => p.points),
        raw.expected,
      ),
    'Missing or inconsistent final scores',
  );
  return { frames, source: 'BGA · format 1', view };
}
