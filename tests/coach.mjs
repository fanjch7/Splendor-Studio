import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../extension/open.js', import.meta.url), 'utf8');
let click;
const calls = [];
const chrome = {
  action: { onClicked: { addListener: (fn) => (click = fn) } },
  runtime: { getURL: (path) => path },
  tabs: { create: ({ url }) => calls.push(url) },
  windows: { create: ({ url }) => calls.push(url) },
  scripting: {
    executeScript: ({ target, files }) => {
      assert.equal(target.tabId, 17);
      calls.push(...files);
    },
  },
};
runInNewContext(source, { URL, chrome });
for (const url of [
  undefined,
  'https://example.org/splendor?table=1',
  'https://fakeboardgamearena.com/splendor?table=1',
  'https://boardgamearena.com/splendor?table=1&table=2',
  'https://boardgamearena.com/splendor?table=1&replay=1',
  'https://boardgamearena.com/table?table=1',
]) {
  await click({ id: 17, url });
  assert.deepEqual(calls.splice(0), ['index.html']);
}
const url = 'https://boardgamearena.com/13/splendor?table=1';
await click({ id: 17, url });
assert.deepEqual(calls.splice(0), ['reader.js', 'watch-board.js', 'coach.html#17']);
chrome.scripting.executeScript = async () => {
  throw Error('Tab closed');
};
await click({ id: 17, url });
assert.deepEqual(calls, ['coach.html#error']);
console.log('Toolbar routing and injection failure checks passed.');
