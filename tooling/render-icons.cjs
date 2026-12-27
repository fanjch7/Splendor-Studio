// Run only when mark.svg changes. The extension loads the checked-in PNGs.
const { chromium } = require('../.cache/node_modules/playwright-core');
const fs = require('node:fs');
const path = require('node:path');

async function render() {
  const dir = path.resolve(__dirname, '../extension');
  const source =
    'data:image/svg+xml;base64,' + fs.readFileSync(path.join(dir, 'mark.svg')).toString('base64');
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM });
  try {
    const page = await browser.newPage();
    for (const size of [16, 24, 32, 48, 64, 128]) {
      const icon = await page.evaluate(
        async ({ source, size }) => {
          const picture = new Image();
          picture.src = source;
          await picture.decode();
          const canvas = document.createElement('canvas');
          canvas.width = canvas.height = size;
          const ctx = canvas.getContext('2d');
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(picture, 0, 0, size, size);
          return canvas.toDataURL('image/png').split(',')[1];
        },
        { source, size },
      );
      fs.writeFileSync(path.join(dir, 'mark-' + size + '.png'), Buffer.from(icon, 'base64'));
    }
  } finally {
    await browser.close();
  }
}

render().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
