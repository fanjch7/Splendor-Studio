import {
  MAIN,
  END,
  PAY,
  RETURN,
  NOBLE,
  ensure,
  score,
  sum,
  range,
  find,
  equal,
  observationBytes,
} from './rules.js';
import { best, modelIds } from './models.js';

export const budgets = [0, 16, 64, 128, 256, 512];
export const samples = [4, 8, 16, 32];
export const asSeat = (v, actor, seat) => (v == null ? null : actor === seat ? v : 1 - v);
const average = (a) => sum(a) / a.length;
const signature = (s) => String.fromCharCode(...observationBytes(s));
// Deterministic sampling stream from public inputs only. Never feed the deal seed
// or the following replay frame into a root evaluation.
export function publicSeed(s) {
  let h = 2166136261;
  for (const b of observationBytes(s)) h = Math.imul(h ^ b, 16777619);
  return h >>> 0;
}
const world = (seed, i) => (seed + Math.imul(i + 1, 0x9e3779b9)) >>> 0;
function node(p, res) {
  return {
    actor: p.s.current,
    prior: res.prior,
    value: res.value,
    n: 0,
    edges: res.prior.map(() => ({ n: 0, total: 0, children: new Map() })),
  };
}
function select(n) {
  const scale = 1.65 * Math.sqrt(n.n + 1);
  let index = 0,
    highest = -Infinity;
  for (let i = 0; i < n.edges.length; i++) {
    const e = n.edges[i],
      q = e.n ? e.total / e.n : (n.value ?? 0.5) - 0.08;
    const prior = 0.97 * n.prior[i] + 0.03 / n.edges.length;
    const u = q + (scale * prior) / (1 + e.n);
    if (u > highest) {
      index = i;
      highest = u;
    }
  }
  return index;
}
export class Analyst {
  constructor(rules, net, report = () => {}) {
    this.rules = rules;
    this.net = net;
    this.report = report;
    this.cache = new Map();
  }
  async eval(p, model) {
    const key = model + ':' + signature(p.s);
    if (this.cache.has(key)) return this.cache.get(key);
    const res = await this.net.evaluate(p, model);
    if (this.cache.size >= 3000) this.cache.delete(this.cache.keys().next().value);
    this.cache.set(key, res);
    return res;
  }
  async analyze(s, model, budget = 0, progress = false) {
    ensure(modelIds.includes(model) && budgets.includes(budget), 'Model or search budget');
    const start = performance.now(),
      first = this.net.calls;
    const pos = this.rules.restore(s);
    ensure(pos.actions.length > 0, 'No available actions');
    const raw = await this.eval(pos, model);
    const result = {
      ...raw,
      model,
      budget,
      choice: best(raw.prior),
      visits: null,
      q: null,
      estimate: raw.value,
    };
    if (budget) {
      const root = node(pos, raw);
      // At a payment decision, show the effect of each legal gold allocation
      // at least once when the selected budget can cover all options.
      const cover =
        s.phase === PAY && root.edges.length <= budget
          ? range(root.edges.length).sort((a, b) => raw.prior[b] - raw.prior[a])
          : [];
      const seed = publicSeed(s),
        worlds = Math.min(24, Math.ceil(Math.sqrt(budget)));
      for (let sim = 0; sim < budget; sim++) {
        this.rules.sample(world(seed, sim % worlds));
        let n = root,
          value0 = 0.5;
        const path = [];
        for (let depth = 0; depth < 96; depth++) {
          const action = depth === 0 && sim < cover.length ? cover[sim] : select(n),
            edge = n.edges[action];
          path.push([n, edge]);
          let p = this.rules.apply(action);
          // Resolve forced subdecisions without counting them as changes of seat.
          while (p.actions.length === 1 && p.s.phase !== MAIN) p = this.rules.apply(0);
          if (!p.actions.length) {
            value0 = score(p.s, 0) ?? 0.5;
            break;
          }
          const k = signature(p.s);
          let child = edge.children.get(k);
          if (!child) {
            const evaluation = await this.eval(p, model);
            child = node(p, evaluation);
            edge.children.set(k, child);
            if (p.s.phase === MAIN) {
              value0 = asSeat(evaluation.value, p.s.current, 0);
              break;
            }
          }
          n = child;
        }
        for (const [parent, edge] of path) {
          parent.n++;
          edge.n++;
          edge.total += asSeat(value0, 0, parent.actor);
        }
        if (progress && ((sim + 1) % 8 === 0 || sim + 1 === budget))
          this.report({ type: 'search', n: sim + 1, total: budget, model });
      }
      result.visits = root.edges.map((e) => e.n);
      result.q = root.edges.map((e) => (e.n ? e.total / e.n : null));
      result.estimate = sum(root.edges.map((e) => e.total)) / budget;
      result.choice = best(result.visits.map((v, i) => v + raw.prior[i] * 0.5));
    }
    result.ms = performance.now() - start;
    result.calls = this.net.calls - first;
    return result;
  }

  // Score an action from the starting actor's perspective. Both candidates
  // receive the same sampled hidden world. Never use the recorded replacement.
  async continuation(p, i, model, seed, follow = []) {
    this.rules.sample(seed);
    let q = this.rules.apply(i),
      offset = 0;
    while (q.s.phase !== MAIN && q.s.phase !== END && q.actions.length) {
      const recorded = follow[offset++];
      let a;
      if (recorded) {
        a = find(q, recorded);
        if (a < 0) return null;
      } else a = q.actions.length === 1 ? 0 : best((await this.eval(q, model)).prior);
      q = this.rules.apply(a);
    }
    if (!q.actions.length) return score(q.s, p.s.current);
    const pred = await this.eval(q, model);
    return asSeat(pred.value, q.s.current, p.s.current);
  }
  async compare(s, actual, alternative, model, count = 8, follow = []) {
    ensure(samples.includes(count), 'Sample count');
    const p = this.rules.restore(s),
      a = find(p, actual),
      b = find(p, alternative);
    ensure(a >= 0 && b >= 0, 'Counterfactual not legal');
    const seed = publicSeed(s),
      played = [],
      suggested = [];
    for (let n = 0; n < count; n++) {
      const draw = world(seed ^ 0x7c48937d, n);
      const u = await this.continuation(p, a, model, draw, follow);
      const v = await this.continuation(p, b, model, draw);
      if (u === null || v === null) continue;
      played.push(u);
      suggested.push(v);
    }
    if (played.length !== count) return null;
    const delta = suggested.map((v, i) => v - played[i]),
      gain = average(delta);
    const se = Math.sqrt(sum(delta.map((v) => (v - gain) ** 2)) / (count * (count - 1)));
    // A conservative review flag, not a statistical test or a claim of optimality.
    const flag = gain >= 0.08 && gain > 2 * se;
    return { played: average(played), suggested: average(suggested), gain, se, count, flag };
  }
  async review(rows, model, budget, count) {
    ensure(
      modelIds.includes(model) &&
        samples.includes(count) &&
        budgets.includes(budget) &&
        rows.length <= 1201,
    );
    const entries = [];
    for (let i = 0; i < rows.length; i++) {
      const { s, actual, skip, follow } = rows[i];
      const row = { i, turn: s.turns, seat: s.current, phase: s.phase, skip: skip || null };
      if (s.phase === END) row.p1 = score(s, 0);
      else if (!skip) {
        const p = this.rules.restore(s);
        if (!p.actions.length) row.skip = 'blocked';
        else if (s.phase === MAIN || p.actions.length > 1) {
          const r = await this.analyze(s, model, budget);
          if (s.phase === MAIN) row.p1 = asSeat(r.estimate, s.current, 0);
          row.choice = p.actions[r.choice];
          row.actual = actual;
          if (actual && find(p, actual) !== -1 && !equal(actual, row.choice)) {
            row.pair = await this.compare(s, actual, row.choice, model, count, follow);
          }
        }
      }
      entries.push(row);
      this.report({ type: 'review', n: i + 1, total: rows.length, model, row });
    }
    return entries;
  }
}
