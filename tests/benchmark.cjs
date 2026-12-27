// Offline integration benchmark. Generates only synthetic positions.
const { chromium } = require('../.cache/node_modules/playwright-core');
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
process.chdir(path.join(__dirname, '..'));
async function run() {
  const ext = path.resolve('extension');
  const ctx = await chromium.launchPersistentContext('', {
    executablePath: process.env.CHROMIUM,
    headless: true,
    channel: 'chromium',
    args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext],
  });
  try {
    const w = ctx.serviceWorkers()[0] || (await ctx.waitForEvent('serviceworker', { timeout: 12000 }));
    const page = ctx.pages()[0] || (await ctx.newPage());
    page.on('console', (e) => console.log(e.text().slice(0, 220)));
    await page.goto(w.url().replace('open.js', 'manifest.json'));
    const result = await page.evaluate(
      async (pairs) => {
        const { Rules, MAIN, RETURN, PAY, NOBLE, END, score, ensure, sum, equal } = await import(
          './rules.js'
        );
        const { Networks, modelIds, best } = await import('./models.js');
        const { Analyst } = await import('./search.js');
        const { newLine, append, readJournal, rowsForReview } = await import('./records.js');
        const rules = await Rules.load(),
          table = await Rules.load();
        const agent = new Analyst(rules, new Networks(rules));
        const probes = [],
          matches = [],
          series = {};
        const first = table.deal(48109);
        for (const name of modelIds) {
          const r = await agent.analyze(first.s, name, 512);
          const again = await agent.analyze(first.s, name, 512);
          ensure(
            equal(r.visits, again.visits) &&
              sum(r.visits) === 512 &&
              r.visits[r.choice] === Math.max(...r.visits),
            'Visits',
          );
          ensure(r.q.every((x) => x == null || (x >= 0 && x <= 1)) && Math.abs(sum(r.prior) - 1) < 1e-6);
          const result = {
            name,
            ms: Math.round(r.ms),
            calls: r.calls,
            visited: r.visits.filter(Boolean).length,
            best: r.visits[r.choice],
            value: r.estimate,
          };
          console.log(JSON.stringify(result));
          probes.push(result);
          series[name] = [];
        }
        // Six evaluation policies see the same positions. The observed games
        // are generated independently of the predictions used for the chart.
        for (let pair = 0; pair < pairs; pair++) {
          const A = modelIds[pair % modelIds.length],
            B = modelIds[(pair + 1 + (Math.floor(pair / 6) % 4)) % 6];
          for (let seat = 0; seat < 2; seat++) {
            const line = newLine(table, 314159 + pair);
            const values = [];
            let p = line.frames[0];
            while (p.actions.length && line.frames.length < 320) {
              const s = p.s,
                model = s.current === seat ? A : B;
              const result = await agent.analyze(s, model, 0);
              if (s.phase === MAIN && s.turns % 4 === pair % 4) {
                const estimates = [];
                for (const name of modelIds) {
                  const e = await agent.analyze(s, name, 0);
                  ensure(e.estimate >= 0 && e.estimate <= 1, 'Value range');
                  estimates.push(e.estimate);
                }
                values.push({ actor: s.current, turn: s.turns, estimates });
              }
              p = append(table, line, result.choice);
            }
            const replay = readJournal(table, line.record);
            ensure(JSON.stringify(replay.frames.at(-1).s) === JSON.stringify(p.s), 'Replay mismatch');
            const outcome = score(p.s, 0);
            if (outcome !== null)
              for (const { actor, turn, estimates } of values) {
                modelIds.forEach((name, i) =>
                  series[name].push([turn, estimates[i], actor ? 1 - outcome : outcome]),
                );
              }
            matches.push({ seat, A, B, turns: p.s.turns, actions: line.record.actions.length, outcome });
            if (pair === 0 && seat === 0) {
              const rows = rowsForReview(line);
              const review = await agent.review(rows, 'G10', 16, 4);
              ensure(review.at(-1).p1 === outcome, 'Terminal perspective');
              ensure(review.filter((e) => e.p1 != null).length === p.s.turns + 1, 'Missing turn');
              console.log(
                'Reviewed',
                review.length,
                'positions and',
                review.filter((e) => e.pair).length,
                'paired branches.',
              );
            }
          }
          console.log('Completed pair', pair + 1);
        }
        return { probes, matches, series };
      },
      Number(process.env.STUDY_PAIRS || 12),
    );
    fs.writeFileSync('.cache/benchmark.json', JSON.stringify(result));
    console.log('Completed games', result.matches.filter((g) => g.outcome !== null).length);
    for (const [key, values] of Object.entries(result.series)) {
      const brier = values.reduce((s, [, p, v]) => s + (p - v) ** 2, 0) / values.length;
      console.log(key, values.length, brier.toFixed(4));
      assert(Number.isFinite(brier));
    }
  } finally {
    await ctx.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
