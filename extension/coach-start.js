(() => {
  const status = document.getElementById('status');
  const retry = document.getElementById('retry');
  retry.onclick = () => location.reload();
  const timer = setTimeout(() => {
    status.textContent = '启动超时，请重试或重新加载扩展。';
    retry.hidden = false;
  }, 10000);
  import('./coach.js')
    .then(({ start }) => start())
    .catch((error) => {
      console.error(error);
      status.textContent = '启动失败，请重新加载扩展 · ' + error.message;
      retry.hidden = false;
    })
    .finally(() => clearTimeout(timer));
})();
