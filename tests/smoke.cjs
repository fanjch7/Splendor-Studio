const { chromium, webkit } = require('../.cache/node_modules/playwright-core');
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
process.chdir(path.join(__dirname, '..'));
const pack = (...args) => [...args, ...Array(7 - args.length).fill(0)];
const actions = [
  [1, 10],
  [0, 2],
  [0, 0, 0, 2],
  [0, 0, 2],
  [0, 1, 0, 0, 1, 1],
  [1, 5],
  [3, 2],
].map((a) => pack(...a));
const record = {
  schema: 'splendor-web-replay-v1',
  engine: 'splendorust-v2',
  players: 2,
  seed: '42',
  turns: 6,
  revision: 7,
  actions,
};
async function test() {
  const ext = path.resolve(process.env.STUDY_EXT || 'extension');
  const offline = process.env.STUDY_HTML;
  const ctx = process.env.STUDY_WEBKIT
    ? await webkit.launchPersistentContext('', { headless: true })
    : await chromium.launchPersistentContext('', {
        executablePath: process.env.CHROMIUM,
        headless: true,
        channel: 'chromium',
        args: offline ? [] : ['--disable-extensions-except=' + ext, '--load-extension=' + ext],
      });
  const errors = [];
  try {
    const worker = offline
      ? null
      : ctx.serviceWorkers()[0] || (await ctx.waitForEvent('serviceworker', { timeout: 12000 }));
    const page = ctx.pages()[0] || (await ctx.newPage());
    page.setDefaultTimeout(18000);
    page.on('pageerror', (e) => {
      errors.push(String(e));
      console.error(e);
    });
    page.on('console', (e) => {
      if (e.type() === 'error') console.error(e.text().slice(0, 300));
    });
    page.on('request', (r) => {
      if (/^https?:/.test(r.url())) errors.push(r.url());
    });
    await page.setViewportSize({ width: 1380, height: 920 });
    const click = (selector) => page.click(selector);
    const load = async (raw) => {
      await page.setInputFiles('#file', {
        name: 'replay.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(raw)),
      });
      await page.waitForSelector('main:not([inert])');
      if (await page.isVisible('#error')) throw Error(await page.innerText('#error'));
    };
    await page.goto(
      offline
        ? require('node:url').pathToFileURL(path.resolve(offline)).href
        : worker.url().replace('open.js', 'index.html'),
      // Opening the standalone page includes decoding every embedded model.
      { timeout: offline ? 90000 : 18000 },
    );
    await page.waitForSelector('[data-id]');
    assert.equal(await page.title(), 'Splendor Studio');
    assert.equal(await page.getAttribute('.brand', 'aria-label'), 'Splendor Studio');
    assert(await page.locator('#logo').evaluate((img) => img.complete && img.naturalWidth > 0));
    assert.match(
      await page.getAttribute('link[rel="icon"]', 'href'),
      offline ? /^data:image\/png/ : /^mark-32\.png$/,
    );
    if (!offline) {
      const manifest = await page.evaluate(() => chrome.runtime.getManifest());
      assert.equal(manifest.name, 'Splendor Studio');
      assert.equal(manifest.action.default_title, 'Open Splendor Studio');
    }
    assert.equal(await page.locator('#model option').count(), 6);
    await click('#lang');
    await click('#settings summary');
    await click('#colorNames');
    assert(await page.isVisible('.price .hue'));
    await click('#colorNames');
    await page.keyboard.press('Escape');
    await click('[data-tab="2"]');
    assert.equal(await page.locator('#choices button').count(), 15);
    await click('[data-tab="0"]');
    assert.equal(await page.locator('#choices button').count(), 15);
    await page.locator('[data-slot="0"]').click();
    await page.waitForSelector('#advance');
    assert.equal(await page.inputValue('#slider'), '0');
    assert.equal(await page.locator('#choices .row.selected').count(), 1);
    assert.equal(await page.locator('#choices button').count(), 5);
    await click('#expand');
    assert.equal(await page.locator('#choices button').count(), 30);
    await click('#expand');
    await click('#moreInfo');
    assert.equal(await page.locator('#detailContent tbody tr').count(), 30);
    await page.keyboard.press('Escape');
    await click('#help');
    await page.waitForSelector('#guide[open]');
    await page.keyboard.press('Escape');
    await load(record);
    await click('#last');
    await click('#back');
    await click('[data-slot="2"]');
    assert.equal(await page.locator('#cardMenu button').count(), 2);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#cardMenu').count(), 0);
    await click('#last');
    assert.equal(await page.locator('[data-id]').count(), 3);
    assert.match(await page.innerText('#choices'), /Keep/);
    await click('[data-id="1"]');
    await page.waitForSelector('#advance');
    await click('#advance');
    await click('#back');
    await click('#show');
    await page.waitForSelector('#advance');
    await click('[data-id="0"]');
    await click('#advance');
    await page.waitForSelector('#original');
    for (const width of [320, 390, 701, 901]) {
      await page.setViewportSize({ width, height: 840 });
      assert(await page.isVisible('.brand em'), 'Studio label at ' + width);
      assert(
        await page.locator('.top').evaluate((bar) => bar.scrollWidth <= bar.clientWidth + 1),
        'Branch toolbar at ' + width,
      );
    }
    await page.setViewportSize({ width: 1380, height: 920 });
    await click('#original');
    assert.match(await page.innerText('#count'), /7 \/ 8/);
    await click('#last');
    const dl = page.waitForEvent('download');
    await click('#save');
    const downloaded = await dl;
    assert.match(downloaded.suggestedFilename(), /^splendor-studio-\d+\.json$/);
    const saved = JSON.parse(fs.readFileSync(await downloaded.path()));
    assert.deepEqual(saved.actions.at(-1), pack(5, 0, 0, 2));
    await load(saved);
    assert.match(await page.textContent('#source'), /Splendor Studio/);
    await click('#findMoves summary');
    await page.fill('#query', 'P1 gold');
    assert.equal(await page.locator('#matches button').count(), 1);
    await page.press('#query', 'Enter');
    assert.equal(await page.inputValue('#slider'), '7');
    await click('#settings summary');
    await page.selectOption('#samples', '4');
    await click('#settings summary');
    await click('#scan');
    await page.waitForSelector('.chart rect');
    await click('#flip');
    await page.locator('.chart rect').nth(2).click();
    await page.waitForSelector('#advance');
    await page.screenshot({ path: '.cache/review.png', fullPage: true });
    await click('#closeReport');
    for (const model of ['Rust', 'Dino', 'KLENT', 'DinoPPO', 'PPO', 'G10']) {
      await page.selectOption('#model', model);
      await page.selectOption('#budget', '16');
      await click('#show');
      await page.waitForSelector('#advance');
      assert.match(await page.innerText('#hint'), /16 simulations/);
      console.log(model, await page.locator('.mainModel.model').getAttribute('title'));
    }
    await page.screenshot({ path: '.cache/analysis.png', fullPage: true });
    await page.selectOption('#budget', '512');
    await click('#playMenu summary');
    await click('#arena');
    await click('#cancel');
    await page.waitForSelector('main:not([inert])');
    await page.selectOption('#budget', '0');
    await page.selectOption('#other', 'PPO');
    await click('#playMenu summary');
    await click('#arena');
    await page.waitForSelector('[data-game]', { timeout: 50000 });
    assert.equal(await page.locator('[data-game]').count(), 4);
    await click('[data-game="0"]');
    await click('#last');
    await page.waitForSelector('#reviewEnd');
    const demo = page.waitForEvent('download');
    await click('#save');
    const journal = JSON.parse(fs.readFileSync(await (await demo).path()));
    assert.equal(journal.schema, 'splendor-study-v2');
    fs.writeFileSync('.cache/demo.json', JSON.stringify(journal, null, 2) + '\n');
    await page.selectOption('#model', 'Dino');
    await page.selectOption('#other', 'Rust');
    await page.selectOption('#budget', '64');
    await click('#reviewEnd');
    await page.waitForSelector('.chart rect', { timeout: 90000 });
    await click('#issuesMenu summary');
    assert(await page.isVisible('.issues'));
    await page.keyboard.press('Escape');
    await page.locator('.chart rect').nth(10).click();
    await page.waitForSelector('#advance');
    await click('#lang');
    await page.waitForSelector('#advance');
    await page.screenshot({ path: '.cache/demo-zh.png', fullPage: true });
    await click('#lang');
    await page.selectOption('#model', 'G10');
    await page.selectOption('#budget', '0');
    await click('#playMenu summary');
    await click('#daily');
    await page.waitForSelector('main:not([inert])');
    assert(Number(await page.inputValue('#slider')) >= 12);
    await click('#playMenu summary');
    await page.selectOption('#seat', '1');
    await click('#duel');
    await page.waitForSelector('#slider[max="1"]');
    await page.locator('[data-id]').first().click();
    await click('#advance');
    await page.waitForSelector('#slider[max="3"]');
    await load({ version: 1, seed: 1, moves: [42, 30, 15] });
    assert.match(await page.textContent('#source'), /Splendor Studio · v1/);
    await page.setViewportSize({ width: 390, height: 840 });
    await click('#show');
    await page.waitForSelector('#advance');
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await page.screenshot({ path: '.cache/small.png', fullPage: true });
    assert.deepEqual(errors, []);
    console.log(
      'Smoke passed: card selection, move tabs, color toggle, details, compact chart, payments, review, branches, 6 policies, 16 simulations, stop, paired matches, drill, second seat, v1, narrow viewport',
    );
  } finally {
    await ctx.close();
  }
}
test().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
