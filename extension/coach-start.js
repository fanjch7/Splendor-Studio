(() => {
  // Install before the frame's load event, even if model initialization is slow.
  const channel = new Promise((resolve) => {
    function receive(event) {
      if (event.source !== parent || !/^https:\/\/(?:[a-z0-9-]+\.)*boardgamearena\.com$/i.test(event.origin)
          || event.data !== 'studio-board' || !event.ports[0]) return;
      window.removeEventListener('message', receive);
      resolve(event.ports[0]);
    }
    window.addEventListener('message', receive);
  });
  const status = document.getElementById('status');
  const retry = document.getElementById('retry');
  retry.onclick = () => location.reload();
  const timer = setTimeout(() => {
    status.textContent = '启动超时，请重试或重新加载扩展。';
    retry.hidden = false;
  }, 10000);
  import('./coach.js')
    .then(({ start }) => start(channel))
    .catch((error) => {
      console.error(error);
      status.textContent = '启动失败，请重新加载扩展 · ' + error.message;
      retry.hidden = false;
    })
    .finally(() => clearTimeout(timer));
})();
