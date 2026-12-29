chrome.action.onClicked.addListener(async (tab) => {
  const go = (path) => chrome.runtime.getURL(path);
  const url = new URL(tab.url || 'about:blank');
  if (
    url.protocol !== 'https:' ||
    url.port || url.username || url.password ||
    url.searchParams.getAll('table').length !== 1 ||
    [...url.searchParams.keys(), url.hash].some((key) => /replay|archive|tutorial/i.test(key)) ||
    !/(^|\.)boardgamearena\.com$/i.test(url.hostname) ||
    !/^\/(?:(?:\d+\/)?splendor|tableview)\/?$/.test(url.pathname) ||
    !/^\d+$/.test(url.searchParams.get('table') || '')
  ) {
    await chrome.tabs.create({ url: go('index.html') });
    return;
  }
  let dest = 'coach.html#' + tab.id;
  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ['reader.js', 'watch-board.js'],
    });
  } catch {
    dest = 'coach.html#error';
  }
  await chrome.windows.create({ url: go(dest), type: 'popup', width: 400, height: 535, focused: true });
});
