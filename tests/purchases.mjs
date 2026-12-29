import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { Rules, printed } from '../extension/rules.js';

const file = (path) => readFileSync(new URL('../extension/' + path, import.meta.url));
const ctx = { window: {} };
runInNewContext(file('reader.js').toString(), ctx);
const catalog = ctx.window.SplendorLive.classicFaces;
const rules = await Rules.load(file('vendor/study.wasm'));
assert.deepEqual(new Set(catalog.map(printed)), new Set(rules.cards.map(printed)));
const face = (id) => catalog.find((c) => c.bga_id === id);
const source = file('watch-board.js').toString();
function watch() {
  let frame, tick, message;
  const api = {
    classicFaces: catalog,
    boardDocument: (d) => d,
    read: () => ({ ok: true, snapshot: frame }),
  };
  const env = {
    URL,
    location: { href: 'https://boardgamearena.com/splendor?table=1' },
    document: {},
    window: { SplendorLive: api },
    setInterval: (fn) => {
      tick = fn;
    },
  };
  runInNewContext(source, env);
  return (f) => {
    frame = f;
    if (!tick)
      env.watchStudioBoard((v) => {
        message = v;
      });
    else tick();
    tick();
    return message;
  };
}

// Reconstructed public actions. Market replacements and the unbought
// unindexed white card (X) are synthetic. No private table data is needed.
const sequence = `M +SEO
F +ERO
M +CEO
F +ERO
M r31
F r54
M r43
F +CSR
M b7 EEGG
F b28 CRRG
M +SER
F r25
M +SER
F r39
M h31 SEO
F b4 RO
M +SEO
F b21 SOG
M r50
M -C
F +CRO
M b36 EEG
F +ERO
M +CSE
F h39 CE
M b35 ERR
F r63
M +CER
F h63 OOGG
M h50 COO
F +CRO
M r46
F +CEO
M r8
F b57 CCER
M h43 ERGG
F r88
M +CER
F +ERO
M r53
F h54 EEE
M h8 E
F r56
M +EE
F h88 RRROOG
M b15 EE
F r85
M +EE
F +CEO
M h46 CCG
F +ERO
M rX
F h85 EEGG
M r62
F +CRO
M b79 SSSSG
F b72 CCOOOO`
  .split('\n')
  .map((line) => {
    const [actor, action, payment] = line.split(' ');
    const [op, ...arg] = action;
    const kind = { '+': 'take', '-': 'discard', r: 'reserve', b: 'buy', h: 'buy_hand' }[op];
    const c = op === 'r' && arg[0] === 'X' ? catalog.find((v) => !v.bga_id) : face(Number(arg.join('')));
    const coins = payment || (op === 'r' ? 'G' : arg.join(''));
    const tokens = [...'CSEROG'].map((k) => coins.split(k).length - 1);
    return { actor, kind, c, tokens };
  });
const empty = (id) => ({
  id,
  tokens: Array(6).fill(0),
  discounts: Array(5).fill(0),
  score: 0,
  owned: [],
  hand: [],
});
function fixture(viewer) {
  const players = [empty('M'), empty('F')],
    logs = [],
    frames = [];
  const queue = sequence.filter((s) => ['reserve', 'buy'].includes(s.kind)).map((s) => s.c);
  const rows = [1, 2, 3].map((tier) => [
    ...queue.filter((c) => c.tier === tier),
    ...catalog.filter((c) => c.tier === tier && !queue.includes(c)),
  ]);
  function record(move) {
    const actor = sequence[move - 1]?.actor || 'M';
    const f = structuredClone({
      table: '1',
      viewer,
      actor,
      phase: move === 20 ? 'discard' : 'play',
      bga_move: move,
      players,
      logs,
      market: rows.map((row) => row.slice(0, 4)),
      nobles: [],
    });
    const expected = f.players.map((p) => p.owned.map(printed).sort());
    for (const p of f.players) {
      p.owned = [];
      if (p.id !== viewer) p.hand = p.hand.map(({ tier }) => ({ tier, face: null }));
    }
    frames.push({ f, expected });
  }
  record(1);
  for (const [index, { actor, kind, c, tokens }] of sequence.entries()) {
    const move = index + 2,
      p = players.find((q) => q.id === actor);
    const receive = ['take', 'reserve'].includes(kind);
    p.tokens = p.tokens.map((n, i) => n + (receive ? 1 : -1) * tokens[i]);
    if (kind === 'reserve' || kind === 'buy') assert.equal(rows[c.tier - 1].shift(), c);
    if (kind === 'reserve') p.hand.push({ tier: c.tier, face: c });
    if (kind === 'buy_hand') p.hand = p.hand.filter((h) => h.face !== c);
    if (kind.startsWith('buy')) {
      p.owned.push(c);
      p.discounts[c.bonus]++;
      p.score += c.points;
      logs.push({ actor, move, payment: tokens });
    }
    logs.push({
      actor,
      move,
      kind,
      tier: c?.tier,
      face: kind === 'reserve' && c.bga_id ? c : null,
      bonus: c?.bonus,
      points_gain: c?.points || null,
    });
    record(move);
  }
  return frames;
}
function check(result, { f, expected }) {
  if (f.actor !== f.viewer) return assert.equal(result.note, '等待对手行动');
  assert.ok(result.players, f.bga_move + ': ' + result.note);
  for (const [i, p] of result.players.entries()) {
    assert.deepEqual(
      Array.from(p.owned, printed).sort(),
      expected[i],
      f.viewer + ' step ' + f.bga_move + ' seat ' + i,
    );
    if (f.players[i].id !== f.viewer) assert.ok(p.hand.every((h) => !('face' in h)));
  }
}
for (const viewer of ['M', 'F']) {
  const frames = fixture(viewer);
  for (const mode of ['normal', 'no logs', 'unnumbered', 'duplicates', 'skip']) {
    const poll = watch();
    for (const row of frames) {
      const f = structuredClone(row.f);
      if (mode === 'skip' && f.actor !== viewer) continue;
      if (mode === 'no logs') f.logs = [];
      if (mode === 'duplicates') f.logs = f.logs.flatMap((l) => [l, l]);
      if (mode === 'unnumbered') for (const l of f.logs) l.move = null;
      check(poll(f), row);
    }
    check(poll(frames[0].f), frames[0]); // rewind clears both caches
  }
  for (const row of frames.filter(
    ({ f }) => f.actor === viewer && [16, 26, 30, 31, 37, 51, 54, 58].includes(f.bga_move),
  )) {
    const poll = watch();
    poll({ ...row.f, logs: [] });
    check(poll(row.f), row); // same board, expanded history
  }
}

// Two same-colour, same-point possibilities. A blind card's hidden face,
// future log line or duplicate log must never break a tie.
const p = empty('F'),
  me = empty('M');
p.hand = [{ tier: 1, face: null }];
const before = {
  table: '1',
  viewer: 'M',
  actor: 'F',
  bga_move: 1,
  phase: 'play',
  market: [[]],
  players: [p, me],
  logs: [{ actor: 'F', kind: 'blind', face: face(1) }],
  nobles: [],
};
p.tokens[5] = 4;
const after = structuredClone(before);
after.players[0].hand = [];
after.players[0].tokens[5] = 0;
after.players[0].discounts[0] = 1;
after.actor = 'M';
after.bga_move = 2;
after.logs.push({ actor: 'F', kind: 'buy_hand', move: 3, face: face(2) });
const poll = watch();
poll(before);
assert.equal(poll(after).players[0].owned.length, 0);
after.logs.push({ actor: 'F', kind: 'reserve', face: face(2), move: 1 });
assert.equal(poll(after).players[0].owned[0].bga_id, 2);
console.log('Purchase tracking checks passed: both seats, 58 positions, gaps, late logs and ambiguity.');
