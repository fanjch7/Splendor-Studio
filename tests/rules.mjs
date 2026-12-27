import fs from 'node:fs';
import assert from 'node:assert/strict';
import {
  Rules,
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
  score,
  range,
  sum,
  key,
  find,
  equal,
  move,
  payment,
  cost,
  observationBytes,
} from '../extension/rules.js';
import { newLine, append, readJournal, rowsForReview, parseRecord } from '../extension/records.js';
import { index, dinoMap, dinoInput, g10Input, ppoInput, Networks } from '../extension/models.js';
import { Analyst, publicSeed } from '../extension/search.js';
import { bga } from '../extension/archive.js';

const bytes = fs.readFileSync(new URL('../extension/vendor/study.wasm', import.meta.url));
const rules = await Rules.load(bytes),
  probe = await Rules.load(bytes);
const table = JSON.parse(fs.readFileSync(new URL('../extension/vendor/dino.json', import.meta.url)));
const map = dinoMap(rules, table);
const example = parseRecord(fs.readFileSync(new URL('../docs/example.json', import.meta.url), 'utf8'));
const exampleLine = readJournal(probe, example);
assert.equal(exampleLine.frames.at(-1).s.phase, END);
assert.equal(exampleLine.frames.at(-1).s.turns, 54);
assert.equal(score(exampleLine.frames.at(-1).s, 0), 1);
assert.equal(new Set(map.cards).size, 90);
assert.equal(new Set(map.nobles).size, 12);
const opening = rules.deal(42);
assert.deepEqual(opening.s.market, [13, 1, 4, 3, 44, 63, 57, 59, 87, 82, 86, 84]);
assert.equal(opening.actions.length, 30);
const line = newLine(rules, 42);
for (const a of [
  [1, 10],
  [0, 2],
  [0, 0, 0, 2],
  [0, 0, 2],
  [0, 1, 0, 0, 1, 1],
  [1, 5],
  [3, 2],
]) {
  append(rules, line, find(line.frames.at(-1), move(...a)));
}
const pending = line.frames.at(-1);
assert.equal(pending.s.phase, PAY);
assert.deepEqual(
  pending.actions.map((a) => payment(pending.s, a, rules.cards)),
  [
    [0, 0, 2, 1, 0, 0],
    [0, 0, 2, 0, 0, 1],
    [0, 0, 1, 1, 0, 1],
  ],
);
const takeGold = append(rules, line, 1);
assert.deepEqual(takeGold.s.players[0].tokens, [1, 0, 0, 1, 1, 0]);
assert.deepEqual(takeGold.s.bank, [1, 2, 4, 3, 3, 4]);
assert.deepEqual(rowsForReview(line)[6].follow, [pending.actions[1]]);
assert.deepEqual(readJournal(rules, structuredClone(line.record)).frames.at(-1).s, takeGold.s);
const invalid = structuredClone(line.record);
invalid.actions[7][6] = 1;
assert.throws(() => readJournal(rules, invalid), /Illegal action/);
assert.throws(() => readJournal(rules, { ...invalid, players: 4 }));
assert.throws(() => rules.deal('18446744073709551616'));
const large = parseRecord(
  '{"format":1,"engine":"splendorust-v2","players":2,"seed":18446744073709551615,"actions":[]}',
);
assert.equal(large.seed, '18446744073709551615');
assert.equal(readJournal(rules, large).record.seed, large.seed);

const blind = rules.deal(8);
const hidden = rules.apply(find(blind, move(BLIND, 0)));
assert.deepEqual(hidden.s.players[0].reserved[0], { id: null, tier: 1, public: false });
const worlds = new Set();
const base = probe.restore(hidden.s);
const tokens = probe.tokens();
for (let i = 1; i <= 32; i++) {
  probe.sample(i);
  const p = probe.position();
  assert.deepEqual(p.s, hidden.s);
  assert.deepEqual(probe.tokens(), tokens);
  assert.deepEqual(ppoInput(p.s, rules).slice(229, 241), new Float32Array(12));
  assert.deepEqual([...g10Input(p.s, rules, []).slice(231, 237)], [1, 1, Math.fround(1 / 3), 0, 0, 0]);
  const t = dinoInput(p.s, rules, map).slice(18 * 30, 19 * 30);
  assert.equal(t[0], 1);
  assert.equal(t[1], 0);
  assert.equal(t[8], 1);
  worlds.add(probe.apply(0).s.players[0].reserved[0].id);
}
assert(worlds.size > 5);
const leak = structuredClone(hidden.s);
leak.players[0].reserved[0].id = 2;
assert.throws(() => probe.restore(leak));
assert.equal(publicSeed(hidden.s), publicSeed(base.s));
const inconsistent = structuredClone(opening.s);
inconsistent.bank[5] = 4;
assert.throws(() => probe.restore(inconsistent));
const empty = structuredClone(opening.s);
empty.market[0] = null;
assert.throws(() => probe.restore(empty));

const net = new Networks(probe);
net.raw = async () => ({ logits: new Float32Array(76), value: 0.5 });
const payDistribution = await net.compound(pending);
assert(payDistribution.prior.every((x) => Math.abs(x - 1 / 3) < 1e-9));
const mock = {
  calls: 0,
  evaluate: async (p) => ({
    prior: p.actions.map(() => 1 / p.actions.length),
    value: 0.75,
    policy: 'G10',
    critic: 'G10',
  }),
};
const analyst = new Analyst(probe, mock);
const skewed = new Analyst(probe, {
  calls: 0,
  evaluate: async (p) => ({ prior: p.actions.map((_, i) => +(i === 0)), value: 0.5 }),
});
const paymentSearch = await skewed.analyze(pending.s, 'G10', 16);
assert(paymentSearch.visits.every((n) => n >= 1));
assert.equal(sum(paymentSearch.visits), 16);
const one = await analyst.analyze(opening.s, 'G10', 16);
assert.equal(sum(one.visits), 16);
assert(
  one.q.filter((v) => v != null).every((v) => v === 0.25),
  'Invert opponent estimates',
);
const paired = await analyst.compare(pending.s, pending.actions[0], pending.actions[0], 'G10', 4);
assert.equal(paired.gain, 0);
assert.equal(paired.flag, false);

let rng = 9173;
const choose = (a) => ((rng = (Math.imul(1664525, rng) + 1013904223) >>> 0), a[rng % a.length]);
const seen = new Set();
let steps = 0,
  finished = 0,
  optionalGold = 0,
  multipleGold = 0;
for (let seed = 0; seed < 256; seed++) {
  let p = rules.deal(seed);
  for (let n = 0; n < 300 && p.actions.length; n++) {
    const { s, actions } = p;
    assert.equal(s.current, s.turns % 2);
    assert.equal(new Set(actions.map(key)).size, actions.length);
    assert.deepEqual(probe.restore(s, seed + 7), p);
    if (s.phase === MAIN) {
      for (const model of ['G10', 'Dino', 'PPO']) {
        const ids = actions.map((a) => index(model, a, s));
        assert.equal(new Set(ids).size, ids.length);
        assert(ids.every((i) => i >= 0 && i < { G10: 60, Dino: 60, PPO: 60 }[model]));
      }
      assert(p.rust.every((i) => i < 60));
      assert.equal(new Set(p.rust).size, p.rust.length);
      assert(ppoInput(s, rules).every(Number.isFinite));
      assert(g10Input(s, rules, []).every(Number.isFinite));
      assert(dinoInput(s, rules, map).every(Number.isFinite));
    }
    if (s.phase === PAY || s.phase === RETURN) {
      const res = await net.compound(p);
      assert(Math.abs(sum(res.prior) - 1) < 1e-6 && res.prior.every((v) => v > 0));
    }
    if (s.phase === PAY) {
      const required = cost(s, rules.cards),
        hand = s.players[s.current].tokens;
      const choices = actions.map((a) => payment(s, a, rules.cards));
      for (const paid of choices) {
        assert.equal(sum(paid), sum(required));
        assert(paid.every((v, i) => v >= 0 && v <= hand[i]));
        assert(required.every((v, i) => paid[i] <= v));
      }
      if (actions.length > 1) optionalGold++;
      if (Math.max(...choices.map((a) => a[5])) >= 2) multipleGold++;
    }
    let pick;
    if (s.phase === MAIN) {
      const buys = actions.filter((a) => a[0] === BUY || a[0] === HELD);
      const takes = actions.filter((a) => a[0] === TAKE);
      pick = buys.length ? choose(buys) : takes.length && n % 4 ? choose(takes) : choose(actions);
    } else pick = choose(actions);
    const before = s.turns;
    seen.add(pick[0]);
    steps++;
    p = rules.apply(find(p, pick));
    assert(p.s.turns === before || p.s.turns === before + 1);
    if (pick[0] === BUY || pick[0] === HELD) assert.equal(p.s.turns, before);
  }
  if (p.s.phase === END) {
    assert.equal(p.s.current, 0);
    assert.equal(score(p.s, 0) + score(p.s, 1), 1);
    assert(Math.max(...p.s.players.map((v) => v.points)) >= 15);
    finished++;
  }
}
assert.equal(seen.size, 8);
assert(finished >= 245 && optionalGold > 20 && multipleGold > 5);
console.log({ steps, finished, optionalGold, multipleGold, actions: [...seen].sort() });
for (const f of process.argv.slice(2)) {
  const raw = parseRecord(fs.readFileSync(f, 'utf8'));
  const l = bga(rules, raw);
  assert.equal(l.frames.at(-1).s.phase, END);
  assert.deepEqual(
    l.frames.at(-1).s.players.map((p) => p.points),
    raw.expected,
  );
  const bad = structuredClone(raw);
  bad.frames[1].bank[0]++;
  assert.throws(() => bga(rules, bad));
  console.log('BGA frames / skipped', l.frames.length, l.frames.filter((f) => f.skip).length);
}
