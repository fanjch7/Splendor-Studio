import { asset } from './platform.js';
// Only observations cross this boundary. A separate instance runs search.
export const MAIN = 0,
  PAY = 1,
  RETURN = 2,
  NOBLE = 3,
  END = 4;
export const TAKE = 0,
  HOLD = 1,
  BLIND = 2,
  BUY = 3,
  HELD = 4,
  SPEND = 5,
  GIVE = 6,
  CLAIM = 7;
export const sum = (a) => a.reduce((v, w) => v + w, 0);
export const range = (n) => Array.from({ length: n }, (_, i) => i);
export const equal = (a, b) => a?.length === b?.length && a.every((v, i) => v === b[i]);
export function ensure(ok, message = 'Invalid record') {
  if (!ok) throw Error(message);
}
export const move = (type, ...data) => [type, ...data, ...Array(6 - data.length).fill(0)];
export const key = (a) => a.join(',');
export const find = (p, a) => p.actions.findIndex((b) => equal(a, b));
export const turnLabel = (s) => 1 + Math.floor(s.turns / 2);
export function score(s, seat) {
  if (s.phase !== END) return null;
  const p = s.players[seat],
    q = s.players[1 - seat];
  const d = p.points - q.points || q.owned.length - p.owned.length;
  return d === 0 ? 0.5 : d > 0 ? 1 : 0;
}
export const printed = (c) => [c.tier, c.bonus, c.points, ...c.cost].join(',');
export function target(s) {
  return s.source < 12 ? s.market[s.source] : s.players[s.current].reserved[s.source - 12].id;
}
export function cost(s, cards) {
  const p = s.players[s.current];
  return cards[target(s)].cost.map((n, i) => Math.max(0, n - p.bonuses[i]));
}
export function payment(s, action, cards) {
  const pay = action.slice(1, 6);
  return [...pay, sum(cost(s, cards)) - sum(pay)];
}
export function observationBytes(s) {
  const bits = (ids) => {
    ensure(
      ids.length <= 3 &&
        new Set(ids).size === ids.length &&
        ids.every((i) => Number.isInteger(i) && i >= 0 && i < 12),
      'Nobles',
    );
    const m = ids.reduce((m, i) => m | (1 << i), 0);
    return [m & 255, m >> 8];
  };
  const v = (a, n) => {
    ensure(Array.isArray(a) && a.length === n, 'Vector length');
    return a;
  };
  ensure(
    Number.isSafeInteger(s.turns) && s.turns >= 0 && s.turns <= 10000 && s.players.length === 2,
    'Turns',
  );
  const a = [
    s.current,
    s.turns & 255,
    s.turns >> 8,
    0,
    0,
    s.phase,
    s.source,
    +s.final,
    ...v(s.remaining, 3),
    ...v(s.bank, 6),
    ...v(s.market, 12).map((id) => id ?? 255),
    ...bits(s.nobles),
  ];
  for (const p of s.players) {
    a.push(
      ...v(p.tokens, 6),
      ...v(p.bonuses, 5),
      p.points,
      ...bits(p.nobles),
      p.owned.length,
      ...p.owned,
      p.reserved.length,
    );
    for (const r of p.reserved) a.push(r.id ?? 255, r.tier - 1, +r.public);
  }
  ensure(
    a.length <= 512 && a.every((i) => Number.isInteger(i) && i >= 0 && i <= 255),
    'Observation values',
  );
  return Uint8Array.from(a);
}
export class Rules {
  static async load(bytes) {
    bytes ??= await asset('study.wasm');
    const { instance } = await WebAssembly.instantiate(bytes, {});
    return new Rules(instance.exports);
  }
  constructor(w) {
    this.w = w;
    const b = this.read(w.catalog());
    ensure(b.length === 780, 'Catalog');
    this.cards = range(90).map((i) => ({
      tier: b[i * 8],
      bonus: b[i * 8 + 1],
      points: b[i * 8 + 2],
      cost: Array.from(b.slice(i * 8 + 3, i * 8 + 8)),
    }));
    this.nobles = range(12).map((i) => Array.from(b.slice(720 + i * 5, 725 + i * 5)));
    this.ids = new Map(this.cards.map((c, i) => [printed(c), i]));
  }
  read(n) {
    return new Uint8Array(this.w.memory.buffer, this.w.ptr(), n);
  }
  deal(seed) {
    ensure(/^(0|[1-9]\d{0,19})$/.test(String(seed)) && BigInt(seed) <= 18446744073709551615n, 'Seed');
    this.w.deal(BigInt(seed));
    return this.position();
  }
  restore(s, seed = 1) {
    const b = observationBytes(s);
    const ptr = this.w.input(b.length);
    new Uint8Array(this.w.memory.buffer, ptr, b.length).set(b);
    ensure(this.w.restore(BigInt(seed)), 'Inconsistent public position');
    return this.position();
  }
  sample(seed) {
    ensure(this.w.sample(BigInt(seed)), 'Cannot sample this position');
  }
  apply(i) {
    ensure(Number.isInteger(i) && i >= 0 && i <= 255 && this.w.apply(i), 'Illegal action');
    return this.position();
  }
  tokens() {
    const ptr = this.w.tokens();
    return new Float32Array(this.w.memory.buffer, ptr, 31 * 48).slice();
  }
  position() {
    const b = this.read(this.w.snapshot());
    let k = 0;
    const take = (n) => Array.from(b.subarray(k, (k += n)));
    const bits = () => {
      const m = b[k++] | (b[k++] << 8);
      return range(12).filter((i) => m & (1 << i));
    };
    const id = () => (b[k++] === 255 ? null : b[k - 1]);
    const current = b[k++],
      turns = b[k++] | (b[k++] << 8) | (b[k++] << 16) | (b[k++] << 24);
    const s = {
      current,
      turns,
      phase: b[k++],
      source: b[k++],
      final: !!b[k++],
      remaining: take(3),
      bank: take(6),
      market: range(12).map(id),
      nobles: bits(),
      players: [],
    };
    for (let i = 0; i < 2; i++) {
      const p = {
        tokens: take(6),
        bonuses: take(5),
        points: b[k++],
        nobles: bits(),
        owned: take(b[k++]),
        reserved: [],
      };
      const count = b[k++];
      for (let j = 0; j < count; j++) p.reserved.push({ id: id(), tier: b[k++] + 1, public: !!b[k++] });
      s.players.push(p);
    }
    const actions = [],
      rust = [];
    while (k < b.length) {
      actions.push(take(7));
      rust.push(b[k++]);
    }
    ensure(k === b.length, 'Invalid engine packet');
    return { s, actions, rust };
  }
}
