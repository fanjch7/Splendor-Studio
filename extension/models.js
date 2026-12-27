import * as ort from './vendor/ort.wasm.min.mjs';
import { asset as load } from './platform.js';
import {
  MAIN,
  PAY,
  RETURN,
  NOBLE,
  TAKE,
  HOLD,
  BLIND,
  BUY,
  HELD,
  CLAIM,
  ensure,
  range,
  sum,
  key,
  cost,
  printed,
} from './rules.js';

export const MODELS = {
  G10: { name: 'Puffer G10', file: 'g10', input: 337 },
  Rust: { name: 'SplendoRust · Entity', file: 'champion', input: 1488 },
  Dino: { name: 'DinoBoard · Token', file: 'dino', input: 810 },
  KLENT: { name: 'DinoBoard · KLENT 12h', file: 'klent', input: 810 },
  DinoPPO: { name: 'DinoBoard · PPO 12h', file: 'dino-ppo', input: 810 },
  PPO: { name: 'domdomegg · PPO', file: 'ppo', input: 267 },
};
export const modelIds = Object.keys(MODELS);
export const best = (values) => values.indexOf(Math.max(...values));
export const clamp = (v) => Math.min(1, Math.max(0, v));
export function normalize(a) {
  const total = sum(a);
  ensure(total > 0 && Number.isFinite(total), 'Invalid probability mass');
  return a.map((x) => x / total);
}
export function softmax(a) {
  const peak = Math.max(...a);
  return normalize(a.map((x) => Math.exp(x - peak)));
}
const colors = range(5);
const combos = [[], [], [], []];
for (let i = 0; i < 5; i++) {
  combos[1].push([i]);
  for (let j = i + 1; j < 5; j++) {
    combos[2].push([i, j]);
    for (let k = j + 1; k < 5; k++) combos[3].push([i, j, k]);
  }
}
// Each engine uses different token, market and reserve action indices.
export function index(model, a, s) {
  const [type, i] = a;
  const ppo = model === 'PPO',
    g = model === 'G10';
  if (type === TAKE) {
    const v = a.slice(1, 6);
    if (v.includes(2)) return (g || ppo ? 25 : 55) + v.indexOf(2);
    const chosen = colors.filter((c) => v[c]);
    const slot = combos[chosen.length].findIndex((row) => key(row) === key(chosen));
    ensure(slot >= 0, 'Take action');
    return (ppo ? [0, 0, 5, 15] : g ? [0, 20, 10, 0] : [0, 50, 40, 30])[chosen.length] + slot;
  }
  if (type === CLAIM) return ppo ? 66 + i : (g ? 67 : 60) + s.nobles.indexOf(i);
  const offsets = ppo ? [0, 30, 42, 45, 57] : g ? [0, 45, 57, 30, 42] : [0, 12, 24, 0, 27];
  ensure([HOLD, BLIND, BUY, HELD].includes(type), 'Unsupported network action');
  return offsets[type] + i;
}

// Puffer's 337-feature observation includes the native legal-action mask.
export function g10Input(s, catalog, mask, partial = null) {
  const gems = (a) => a.map((v, i) => v / (i === 5 ? 5 : 4));
  const x = gems(s.bank);
  function card(id) {
    const c = catalog.cards[id];
    if (!c) {
      x.push(...Array(12).fill(0));
      return;
    }
    x.push(1, ...colors.map((i) => +(i === c.bonus)), c.points / 5, ...c.cost.map((v) => v / 7));
  }
  s.market.forEach(card);
  for (let i = 0; i < 3; i++) {
    const n = catalog.nobles[s.nobles[i]];
    x.push(...(n ? [1, ...n.map((v) => v / 4)] : [0, 0, 0, 0, 0, 0]));
  }
  const core = (p) =>
    x.push(...gems(p.tokens), ...p.bonuses.map((v) => v / 7), p.points / 15, p.owned.length / 20);
  const me = s.players[s.current],
    op = s.players[1 - s.current];
  core(me);
  for (let i = 0; i < 3; i++) card(me.reserved[i]?.id);
  core(op);
  x.push(op.reserved.length / 3);
  for (let i = 0; i < 3; i++) {
    const r = op.reserved[i];
    if (!r) x.push(0, 0, 0, 0, 0, 0);
    else if (!r.public) x.push(1, 1, r.tier / 3, 0, 0, 0);
    else {
      const c = catalog.cards[r.id];
      x.push(1, 0, r.tier / 3, c.points / 5, c.bonus / 4, sum(c.cost) / 14);
    }
  }
  x.push(+(s.phase === RETURN), +(s.phase === NOBLE), +(s.phase === PAY));
  if (partial) x.push(...partial.pay.map((v) => v / 4), partial.gold / 5);
  else x.push(0, 0, 0, 0, 0, 0);
  x.push(Math.floor(s.turns / 2) / 100, +s.final, s.current);
  ensure(x.length === 261, 'G10 input');
  const obs = new Float32Array(337);
  obs.set(x);
  for (const i of mask) obs[261 + i] = 1;
  return obs;
}
export function ppoInput(s, catalog) {
  const x = [];
  function card(id) {
    const c = catalog.cards[id];
    if (c) x.push(1, c.points / 5, ...colors.map((i) => +(i === c.bonus)), ...c.cost.map((v) => v / 7));
    else x.push(...Array(12).fill(0));
  }
  s.market.forEach(card);
  x.push(
    ...s.remaining.map((n) => n / 40),
    ...s.bank.map((n) => n / 7),
    ...range(10).map((i) => +s.nobles.includes(i)),
    +(s.phase === MAIN),
    +(s.phase === RETURN),
    +(s.phase === NOBLE),
    Math.min(1.5, Math.floor(s.turns / 2) / 60),
  );
  for (const i of [s.current, 1 - s.current]) {
    const p = s.players[i];
    x.push(...p.tokens.map((v) => v / 10), ...p.bonuses.map((v) => v / 7), p.points / 15);
    for (let j = 0; j < 3; j++) card(p.reserved[j]?.id);
    x.push(p.owned.length / 20, p.nobles.length / 5);
  }
  ensure(x.length === 267, 'PPO input');
  return new Float32Array(x);
}
function ppo(x, weights) {
  let offset = 0;
  for (const n of [512, 512, 77]) {
    const y = new Float32Array(n);
    const bias = offset + n * x.length;
    for (let i = 0; i < n; i++) {
      let s = weights[bias + i];
      for (let j = 0; j < x.length; j++) s += x[j] * weights[offset++];
      y[i] = n === 77 ? s : Math.max(0, s);
    }
    offset += n;
    x = y;
  }
  ensure(offset === weights.length, 'PPO size');
  return x;
}

// Port of DinoBoard SplendorTokenEncoder. Card and noble identity embeddings
// depend on the upstream ordering, independent of SplendoRust's numeric IDs.
export function dinoMap(rules, table) {
  const cards = rules.cards.map((c) => table.cards.findIndex((v) => v.join(',') === printed(c)));
  const nobles = rules.nobles.map((n) => table.nobles.findIndex((v) => key(v) === key(n)));
  ensure(![...cards, ...nobles].includes(-1) && new Set(cards).size === 90, 'DinoBoard catalog');
  return { cards, nobles };
}
export function dinoInput(s, rules, map) {
  const x = new Float32Array(810),
    me = s.players[s.current];
  function token(i, id = 0) {
    x[i * 30] = 1;
    x[i * 30 + 1] = id;
    return x.subarray(i * 30 + 2, i * 30 + 30);
  }
  token(0).set([
    ...s.bank.map((v, i) => v / (i === 5 ? 5 : 4)),
    Math.min(s.turns, 160) / 160,
    Math.max(0, sum(me.tokens) - 10) / 5,
    +(s.phase === MAIN),
    +(s.phase === RETURN),
    +(s.phase === NOBLE),
    +s.final,
    1,
  ]);
  function card(slot, id, owner = -1, hidden = false, tier = 0) {
    if (id == null) {
      if (owner >= 0) {
        const f = token(slot);
        f[1 + owner] = f[5] = f[6] = f[6 + tier] = 1;
      }
      return;
    }
    const c = rules.cards[id],
      p = owner === 1 ? s.players[1 - s.current] : me;
    const f = token(slot, 1 + map.cards[id]);
    f[owner < 0 ? 0 : 1 + owner] = 1;
    f[5] = +hidden;
    f[6 + c.tier] = 1;
    f[10] = c.points / 5;
    f[11 + c.bonus] = 1;
    let missing = 0;
    for (const i of colors) {
      f[16 + i] = c.cost[i] / 7;
      const n = Math.max(0, c.cost[i] - p.bonuses[i] - p.tokens[i]);
      f[21 + i] = n / 7;
      missing += n;
    }
    f[26] = Math.max(0, missing - p.tokens[5]) / 10;
    f[27] = +(missing <= p.tokens[5]);
  }
  for (let rel = 0; rel < 2; rel++) {
    const i = (s.current + rel) % 2,
      p = s.players[i];
    const f = token(1 + rel);
    f[rel] = 1;
    f[4] = +(rel === 0);
    f[5] = +(i === 0);
    f.set(
      [
        ...p.tokens.map((n) => n / 10),
        ...p.bonuses.map((n) => n / 7),
        p.points / 20,
        p.reserved.length / 3,
        p.owned.length / 20,
        p.nobles.length / 3,
      ],
      6,
    );
    p.reserved.forEach((r, j) => card(15 + rel * 3 + j, r.id, rel, !r.public, r.tier));
  }
  s.market.forEach((id, i) => card(3 + i, id));
  s.nobles.forEach((n, i) => {
    const req = rules.nobles[n];
    token(21 + i, 91 + map.nobles[n]).set([
      ...req.map((n) => n / 4),
      ...req.map((n, j) => Math.max(0, n - me.bonuses[j]) / 4),
    ]);
  });
  s.remaining.forEach((v, i) => {
    const f = token(24 + i);
    f[i] = 1;
    f[3] = v / 40;
  });
  return x;
}

export class Networks {
  constructor(rules) {
    this.rules = rules;
    this.sessions = new Map();
    this.calls = 0;
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.proxy = false;
    ort.env.wasm.wasmPaths = globalThis.studyAssets
      ? {
          mjs: self.location.href,
        }
      : new URL('./vendor/', import.meta.url).href;
  }
  async ready(name) {
    ensure(modelIds.includes(name), 'Unknown model');
    if (this.sessions.has(name)) return this.sessions.get(name);
    const meta = MODELS[name],
      buf = await load(meta.file + (name === 'PPO' ? '.bin' : '.onnx'));
    if (meta.input === 810 && !this.map)
      this.map = dinoMap(this.rules, JSON.parse(new TextDecoder().decode(await load('dino.json'))));
    if (globalThis.studyAssets && !ort.env.wasm.wasmBinary)
      ort.env.wasm.wasmBinary = await load('ort-wasm-simd-threaded.wasm');
    const session =
      name === 'PPO'
        ? new Float32Array(buf)
        : await ort.InferenceSession.create(buf, { executionProviders: ['wasm'] });
    this.sessions.set(name, session);
    return session;
  }
  async raw(name, x) {
    const session = await this.ready(name);
    this.calls++;
    if (name === 'PPO') return { logits: ppo(x, session), value: null };
    const t = new ort.Tensor('float32', x, name === 'Rust' ? [1, 31, 48] : [1, x.length]);
    const out = await session.run({ [session.inputNames[0]]: t });
    const logits = out[session.outputNames[0]].data;
    const v = out[session.outputNames[1]].data[0];
    ensure(Number.isFinite(v), 'Non-finite value');
    return { logits, value: clamp((v + 1) / 2) };
  }
  async evaluate(p, name) {
    const { s, actions, rust } = p;
    ensure(actions.length > 0, 'No moves');
    if (s.phase === PAY || s.phase === RETURN) return this.compound(p);
    if (s.phase === NOBLE && name === 'Rust') name = 'G10';
    if (name === 'PPO' && s.nobles.some((n) => n >= 10)) name = 'G10';
    const indices = name === 'Rust' ? rust : actions.map((a) => index(name, a, s));
    await this.ready(name);
    const x =
      name === 'Rust'
        ? this.rules.tokens()
        : name === 'G10'
          ? g10Input(s, this.rules, indices)
          : name === 'PPO'
            ? ppoInput(s, this.rules)
            : dinoInput(s, this.rules, this.map);
    const { logits, value } = await this.raw(name, x);
    const prior = softmax(indices.map((i) => logits[i]));
    if (value !== null) return { prior, value, policy: name, critic: name };
    const critic = await this.raw(
      'G10',
      g10Input(
        s,
        this.rules,
        actions.map((a) => index('G10', a, s)),
      ),
    );
    return { prior, value: critic.value, policy: name, critic: 'G10' };
  }

  // G10 was trained to spend/substitute or return one token at a time.
  // Sum all orders that lead to the same valid joint decision. Each partial
  // payment or return is evaluated once, even if multiple orders reach it.
  async compound(p) {
    const { s, actions } = p,
      isPay = s.phase === PAY,
      me = s.players[s.current];
    const totals = isPay ? cost(s, this.rules.cards) : null;
    const base = isPay ? totals.map((v, i) => Math.min(v, me.tokens[i])) : Array(6).fill(0);
    const remaining = isPay ? me.tokens[5] - (sum(totals) - sum(base)) : sum(me.tokens) - 10;
    const output = Array(actions.length).fill(0);
    const order = new Map(actions.map((a, i) => [key(a.slice(1, isPay ? 6 : 7)), i]));
    let level = new Map([[key(base), { v: base, mass: 1 }]]),
      rootValue = null;
    const add = (v, mass) => {
      const j = order.get(key(v));
      ensure(j !== undefined, 'Payment/return mismatch');
      output[j] += mass;
    };
    for (let depth = 0; level.size; depth++) {
      const next = new Map();
      for (const { v, mass } of level.values()) {
        if (depth === remaining || (isPay && !sum(v))) {
          add(v, mass);
          continue;
        }
        const choices = range(v.length).filter((i) => (isPay ? v[i] > 0 : v[i] < me.tokens[i]));
        const mask = choices.map((i) => (isPay ? 70 : 60) + i);
        if (isPay) mask.push(75);
        let state = s;
        if (!isPay && depth) {
          const players = s.players.slice();
          players[s.current] = { ...me, tokens: me.tokens.map((n, i) => n - v[i]) };
          state = { ...s, players, bank: s.bank.map((n, i) => n + v[i]) };
        }
        const x = g10Input(state, this.rules, mask, isPay ? { pay: v, gold: remaining - depth } : null);
        const { logits, value } = await this.raw('G10', x);
        rootValue ??= value;
        const probs = softmax(mask.map((i) => logits[i]));
        if (isPay) add(v, mass * probs.at(-1));
        choices.forEach((color, j) => {
          const w = v.slice();
          w[color] += isPay ? -1 : 1;
          const k = key(w),
            row = next.get(k) ?? { v: w, mass: 0 };
          row.mass += mass * probs[j];
          next.set(k, row);
        });
      }
      level = next;
    }
    // A forced payment has no trained intermediate evaluation.
    return { prior: normalize(output), value: rootValue, policy: 'G10', critic: 'G10' };
  }
}
