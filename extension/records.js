import {
  ensure,
  equal,
  find,
  move,
  MAIN,
  PAY,
  END,
  BUY,
  HELD,
  SPEND,
  GIVE,
  TAKE,
  HOLD,
  BLIND,
  CLAIM,
  range,
  printed,
  cost,
} from './rules.js';
import { bga } from './archive.js';
import { asset } from './platform.js';

// Keep the original wire identifier so Studio files also open in previous releases.
const schema = 'splendor-study-v2';
const engine = 'splendorust-v2';
export const MAX_STEPS = 1200;
export const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];
export function parseRecord(text) {
  ensure(typeof text === 'string' && text.length <= 4_000_000, 'JSON ≤ 4 MB');
  // Rust CLI emits a u64 number. Preserve it before JSON.parse rounds it.
  return JSON.parse(
    text.replace(/^\uFEFF/, '').replace(/("seed"\s*:\s*)(\d{16,20})(?=\s*[,}])/g, '$1"$2"'),
  );
}
export function newLine(rules, seed = newSeed(), origin = null) {
  const p = origin ? rules.restore(origin, seed) : rules.deal(seed);
  const record = { schema, engine, seed: String(seed), players: 2, actions: [] };
  if (origin) record.origin = p.s;
  return { source: 'Splendor Studio', frames: [p], record };
}
export function append(rules, line, index) {
  const p = line.frames.at(-1);
  ensure(line.record && line.record.actions.length < MAX_STEPS && p.actions[index], 'End of line');
  const next = rules.apply(index);
  p.actual = p.actions[index];
  line.record.actions.push(p.actual);
  line.frames.push(next);
  return next;
}
export function rowsForReview(line) {
  return line.frames.map(({ s, skip, actual, follow }, i) => {
    if (!follow && s.phase === MAIN) {
      follow = [];
      for (let j = i + 1; j < line.frames.length && line.frames[j].s.turns === s.turns; j++) {
        if (line.frames[j].actual) follow.push(line.frames[j].actual);
      }
    }
    return { s, skip, actual, follow };
  });
}
export function readJournal(rules, raw) {
  ensure(raw.players === 2 && raw.engine === engine, 'Expected two players · splendorust-v2');
  const own = raw.schema === schema;
  ensure(
    own || raw.schema === 'splendor-web-replay-v1' || (!raw.schema && raw.format === 1),
    'Unsupported journal',
  );
  ensure(Array.isArray(raw.actions) && raw.actions.length <= MAX_STEPS, 'Action count');
  ensure(typeof raw.seed === 'string' || Number.isSafeInteger(raw.seed), 'Invalid seed');
  ensure(
    /^(0|[1-9]\d{0,19})$/.test(raw.seed) && BigInt(raw.seed) <= 18446744073709551615n,
    'Invalid seed',
  );
  if (raw.revision !== undefined) ensure(raw.revision === raw.actions.length, 'Revision mismatch');
  const line = newLine(rules, raw.seed, own ? raw.origin : null);
  for (const [step, a] of raw.actions.entries()) {
    ensure(
      Array.isArray(a) && a.length === 7 && a.every((v) => Number.isInteger(v) && v >= 0 && v <= 255),
      'Action #' + (step + 1),
    );
    const i = find(line.frames.at(-1), a);
    ensure(i !== -1, 'Illegal action #' + (step + 1));
    append(rules, line, i);
  }
  if (raw.turns !== undefined) ensure(line.frames.at(-1).s.turns === raw.turns, 'Turn count mismatch');
  if (!own) line.source = 'SplendoRust';
  return line;
}

const combos = [...range(5).map((i) => [i])];
for (const size of [2, 3]) {
  for (let i = 0; i < 5; i++)
    for (let j = i + 1; j < 5; j++) {
      if (size === 2) combos.push([i, j]);
      else for (let k = j + 1; k < 5; k++) combos.push([i, j, k]);
    }
}
function oldAction(i, nobles) {
  if (i < 30) {
    const v = Array(5).fill(0);
    if (i >= 25) v[i - 25] = 2;
    else for (const c of combos[i]) v[c]++;
    return move(TAKE, ...v);
  }
  if (i < 42) return move(HOLD, i - 30);
  if (i < 45) return move(BLIND, i - 42);
  if (i < 57) return move(BUY, i - 45);
  if (i < 60) return move(HELD, i - 57);
  if (i < 66) return move(GIVE, ...range(6).map((c) => +(i === 60 + c)));
  if (i < 76) return move(CLAIM, nobles[i - 66]);
  return null;
}
let old;
async function legacy(rules, raw) {
  ensure(
    Number.isSafeInteger(raw.seed) &&
      raw.seed >= 0 &&
      Array.isArray(raw.moves) &&
      raw.moves.length <= 512,
    'Invalid v1 record',
  );
  if (!old) {
    const { engine } = await import('./vendor/bridge.js');
    await engine({ module_or_path: await asset('engine.wasm') });
    old = engine;
  }
  const table = JSON.parse(old.static_data_json());
  const ids = table.cards.map((c) => rules.ids.get(printed(c)));
  const nobles = table.nobles.map((n) => rules.nobles.findIndex((r) => equal(n.req, r)));
  ensure(ids.every(Number.isInteger) && nobles.every((i) => i >= 0), 'v1 catalog');
  const game = new old.WasmGame(2, BigInt(raw.seed)),
    blind = new Set(),
    frames = [];
  let n = 0,
    turns = 0;
  try {
    while (true) {
      const st = JSON.parse(game.state_json());
      const phase = ['Play', 'Payment', 'Discard', 'ChooseNoble', 'GameOver'].indexOf(st.phase);
      ensure(phase >= 0, 'Legacy phase');
      const current = phase === END ? 0 : st.current;
      const s = {
        current,
        turns,
        phase,
        source: 0,
        final: phase === END || (st.players[0].points >= 15 && current === 1),
        remaining: st.decks.map((a) => a.length),
        bank: st.bank,
        market: st.display.flat().map((i) => (i == null ? null : ids[i])),
        nobles: st.nobles.map((i) => nobles[i]),
        players: st.players.map((p, i) => ({
          points: p.points,
          bonuses: p.bonuses,
          tokens: p.tokens,
          nobles: p.nobles.map((id) => nobles[id]),
          owned: p.owned.map((id) => ids[id]),
          reserved: p.reserved.map((id) => ({
            id: blind.has(id) && current !== i ? null : ids[id],
            tier: table.cards[id].tier,
            public: !blind.has(id),
          })),
        })),
      };
      const p = rules.restore(s);
      frames.push(p);
      if (n === raw.moves.length) break;
      const id = raw.moves[n];
      ensure(
        Number.isInteger(id) && id >= 0 && id < 77 && game.mask()[id] && phase !== END,
        'Illegal v1 action #' + (n + 1),
      );
      let a = oldAction(id, nobles);
      game.apply_index(id);
      n++;
      let after = JSON.parse(game.state_json());
      if (id >= 42 && id < 45) blind.add(after.players[current].reserved.at(-1));
      if (id >= 60 && id < 66) {
        while (after.phase === 'Discard' && n < raw.moves.length) {
          const j = raw.moves[n++];
          ensure(Number.isInteger(j) && j >= 60 && j < 66 && game.mask()[j], 'Invalid discard');
          a[j - 59]++;
          game.apply_index(j);
          after = JSON.parse(game.state_json());
        }
      }
      if (a && find(p, a) >= 0) p.actual = a;
      else p.skip = 'legacy';
      if (id >= 45 && id < 60) {
        const pay = rules.apply(find(p, a));
        const payment = move(
          SPEND,
          ...cost(pay.s, rules.cards).map((v, i) => Math.min(v, s.players[current].tokens[i])),
        );
        ensure(find(pay, payment) >= 0, 'Invalid v1 payment');
        pay.actual = payment;
        frames.push(pay);
      }
      if (after.current !== current || after.phase === 'GameOver') turns++;
    }
  } finally {
    game.free();
  }
  return {
    source: 'Splendor Studio · v1',
    frames,
    legacy: { version: 1, seed: raw.seed, moves: raw.moves },
  };
}
export async function importRecord(rules, raw) {
  ensure(raw && typeof raw === 'object' && !Array.isArray(raw), 'Expected JSON object');
  if (raw.version === 1 && Array.isArray(raw.moves)) return legacy(rules, raw);
  if (raw.format === 1 && Array.isArray(raw.frames)) return bga(rules, raw);
  return readJournal(rules, raw);
}
