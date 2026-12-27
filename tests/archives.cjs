/** Optional local-only end-to-end check for the reader. Pass completed archives
 * as arguments. This test writes neither games nor screenshots. */
const { chromium } = require('../.cache/node_modules/playwright-core');
const path = require('node:path'),
  assert = require('node:assert/strict');
async function run() {
  const files = process.argv.slice(2).map((name) => path.resolve(name));
  assert(files.length, 'Pass at least one completed format-1 frame archive');
  const ext = path.resolve(process.env.STUDY_EXT || 'extension');
  const ctx = await chromium.launchPersistentContext('', {
    executablePath: process.env.CHROMIUM,
    headless: true,
    channel: 'chromium',
    args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext],
  });
  try {
    const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent('serviceworker', { timeout: 12000 }));
    const page = ctx.pages()[0] || (await ctx.newPage());
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await ctx.route(/^https?:/, (r) => {
      errors.push('External request');
      return r.abort();
    });
    await page.goto(sw.url().replace('open.js', 'index.html'));
    await page.waitForSelector('[data-id]');
    await page.click('#lang');
    await page.click('#settings summary');
    await page.selectOption('#samples', '4');
    await page.click('#settings summary');
    for (const file of files) {
      await page.setInputFiles('#file', file);
      await page.waitForSelector('main:not([inert])');
      if (await page.isVisible('#error')) throw Error(await page.innerText('#error'));
      assert.match(await page.textContent('#source'), /format 1/);
      assert(await page.isDisabled('#save'));
      await page.click('#last');
      await page.waitForSelector('#reviewEnd');
      const steps = Number(await page.inputValue('#slider'));
      await page.click('#reviewEnd');
      await page.waitForSelector('main:not([inert])', { timeout: 180000 });
      if (await page.isVisible('#error')) throw Error(await page.innerText('#error'));
      const points = await page.locator('.chart circle:not(.now)').count();
      const gaps = (await page.locator('.chart rect').count()) - points;
      const comparisons = await page.locator('.issues button').count();
      assert(points > 10);
      assert(comparisons > 0);
      console.log({ frames: steps + 1, points, gaps, comparisons });
      await page.click('#issuesMenu summary');
      await page.locator('.issues button').first().click();
      await page.waitForSelector('#advance');
      await page.click('#advance');
      await page.waitForSelector('#original');
      await page.click('#original');
      assert.equal(await page.locator('.chart circle:not(.now)').count(), points);
    }
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
