// Independent upstream numerical cross-checks. Run after python prepare.py --reference.
const { chromium } = require('../.cache/node_modules/playwright-core');
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
process.chdir(path.join(__dirname, '..'));
async function check() {
  const ext = path.resolve('extension');
  const ctx = await chromium.launchPersistentContext('', {
    executablePath: process.env.CHROMIUM,
    channel: 'chromium',
    headless: true,
    args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext],
  });
  try {
    const worker =
      ctx.serviceWorkers()[0] || (await ctx.waitForEvent('serviceworker', { timeout: 12000 }));
    const page = ctx.pages()[0] || (await ctx.newPage());
    page.on('console', (e) => {
      if (e.type() === 'error') console.error(e.text().slice(0, 300));
    });
    await page.goto(worker.url().replace('open.js', 'manifest.json'));
    const result = await page.evaluate(async () => {
      const { Rules } = await import('./rules.js');
      const { Networks, modelIds, index, dinoInput } = await import('./models.js');
      const rules = await Rules.load(),
        net = new Networks(rules);
      const p = rules.deal(42);
      const info = {};
      for (const model of modelIds) {
        const res = await net.evaluate(p, model);
        info[model] = [res.prior.length, Math.max(...res.prior), res.value];
      }
      const g10 = await net.raw(
        'G10',
        Float32Array.from({ length: 337 }, (_, i) => i / 336),
      );
      const dino = [],
        rust = [];
      for (const seed of [42, 1003]) {
        let current = rules.deal(seed);
        for (const type of [null, 2, 1, 2]) {
          if (type !== null) current = rules.apply(current.actions.findIndex((a) => a[0] === type));
          const x = dinoInput(current.s, rules, net.map);
          const f = await net.raw('Dino', x);
          dino.push({ x: Array.from(x), y: [...f.logits, 2 * f.value - 1] });
          const y = await net.raw('Rust', rules.tokens());
          rust.push({ seed, type, y: [...y.logits, 2 * y.value - 1] });
        }
      }
      return { info, dino, rust, g10: Array.from(g10.logits) };
    });
    console.log(result.info);
    const { Rules } = await import('../extension/rules.js');
    const rules = await Rules.load(fs.readFileSync('.cache/reference.wasm'));
    let p,
      max = 0;
    for (const { seed, type, y } of result.rust) {
      p = type === null ? rules.deal(seed) : rules.apply(p.actions.findIndex((a) => a[0] === type));
      const ptr = rules.w.reference(),
        native = new Float32Array(rules.w.memory.buffer, ptr, 83);
      max = Math.max(max, ...y.map((n, i) => Math.abs(n - native[i])));
    }
    console.log('SplendoRust reference max absolute error', max);
    fs.writeFileSync('.cache/verify.json', JSON.stringify(result));
    assert(max < 0.003);
    const ref = JSON.parse(fs.readFileSync('.cache/reference.json', 'utf8'));
    const error = Math.max(...result.g10.map((x, i) => Math.abs(x - ref[i])));
    console.log('G10 reference max absolute error', error);
    assert(error < 0.0002);
  } finally {
    await ctx.close();
  }
}
check().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
