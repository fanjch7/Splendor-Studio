import { Rules, END, score, ensure } from './rules.js';
import { Networks, modelIds } from './models.js';
import { Analyst, budgets } from './search.js';
import { newLine, append, newSeed } from './records.js';

let service, table, active;
function emit(detail) {
  self.postMessage({ id: active, progress: detail });
}
async function setup() {
  if (!service) {
    const rules = await Rules.load();
    table = await Rules.load();
    service = new Analyst(rules, new Networks(rules), emit);
  }
}

async function tournament({ model, other, budget, seed, pairs = 2 }) {
  ensure([1, 2, 4, 8].includes(pairs) && modelIds.includes(other) && other !== model, 'Arena opponents');
  const games = [];
  for (let g = 0; g < 2 * pairs; g++) {
    const deal = seed + Math.floor(g / 2),
      seat = g % 2;
    const line = newLine(table, deal);
    let p = line.frames[0];
    while (p.actions.length && line.record.actions.length < 360) {
      const name = p.s.current === seat ? model : other;
      const i = p.actions.length === 1 ? 0 : (await service.analyze(p.s, name, budget)).choice;
      p = append(table, line, i);
      if (line.record.actions.length % 3 === 0)
        emit({ type: 'arena', n: g, total: pairs * 2, turn: p.s.turns, model: name });
    }
    const item = {
      record: line.record,
      seat,
      points: p.s.players.map((p) => p.points),
      value: score(p.s, seat),
      status: p.s.phase === END ? 'end' : p.actions.length ? 'limit' : 'blocked',
    };
    games.push(item);
    emit({ type: 'arena', n: g + 1, total: pairs * 2, turn: 0, model });
  }
  return games;
}

async function work(m) {
  await setup();
  const { type, s, model, budget, other } = m;
  if (type === 'arena') return tournament(m);
  if (type === 'review') return service.review(m.rows, model, budget, m.count);
  if (type === 'pair') return service.compare(s, m.actual, m.option, model, m.count, m.follow);
  if (type === 'daily') {
    const seed = Math.floor(Date.now() / 86400000);
    const line = newLine(table, seed);
    let p = line.frames[0];
    while (p.actions.length && p.s.turns < 12 + (seed % 14) && line.frames.length < 100) {
      const i =
        p.actions.length === 1
          ? 0
          : (await service.analyze(p.s, p.s.current ? 'Dino' : 'G10', 0)).choice;
      p = append(table, line, i);
    }
    return line.record;
  }
  ensure(['inspect', 'choose'].includes(type) && budgets.includes(budget), 'Unsupported request');
  const one = await service.analyze(s, model, budget, true);
  if (type === 'choose') return one.choice;
  const two = other && other !== model ? await service.analyze(s, other, budget, true) : null;
  return { one, two };
}
self.onmessage = async ({ data }) => {
  if (data.bundle) {
    globalThis.studyAssets = data.bundle;
    return;
  }
  active = data.id;
  try {
    self.postMessage({ id: active, result: await work(data) });
  } catch (e) {
    self.postMessage({ id: active, error: e.message || String(e) });
  }
};
