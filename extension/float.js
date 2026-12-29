(() => {
  const previous = globalThis.studioPanel;
  if (previous?.host.isConnected && previous.table === location.search) {
    previous.expand();
    return;
  }
  previous?.close();
  const host = document.createElement('div');
  const root = host.attachShadow({ mode: 'closed' });
  host.style.cssText = 'all:initial;position:fixed;z-index:2147483647;display:block;' +
    'overflow:hidden;border-radius:18px;background:#fcfbf7;box-shadow:0 12px 40px #092d3533,0 2px 8px #092d3526,0 0 0 1px #103f3526;';
  const frame = document.createElement('iframe');
  frame.title = 'Splendor Studio · 只读分析';
  frame.style.cssText = 'display:block;width:100%;height:100%;border:0;';
  frame.src = chrome.runtime.getURL('coach.html');
  const origin = new URL(frame.src).origin;
  const grip = document.createElement('div');
  grip.title = '拖动分析窗';
  grip.style.cssText = 'position:absolute;inset:0 74px auto 0;height:50px;cursor:grab;touch-action:none;user-select:none;';
  root.append(frame, grip);
  function button(right, label, symbol, action) {
    const el = document.createElement('button');
    el.type = 'button';
    el.title = label;
    el.textContent = symbol;
    el.style.cssText = 'position:absolute;top:9px;width:31px;height:31px;border:0;border-radius:8px;' +
      'background:transparent;color:#47655e;font:19px/1 system-ui;cursor:pointer;right:' + right + 'px;';
    el.onpointerenter = () => el.style.background = symbol === '×' ? '#f9e5de' : '#e4eee8';
    el.onpointerleave = () => el.style.background = 'transparent';
    el.onclick = action;
    root.append(el);
    return el;
  }
  let compact = false, drag, port, latest, stop;
  let x = innerWidth - 388, y = 72, height = 208;
  function place() {
    const w = Math.min(compact ? 320 : 372, innerWidth - 12);
    const h = Math.min(compact ? 51 : height, innerHeight - 12);
    x = Math.max(6, Math.min(x, innerWidth - w - 6));
    y = Math.max(6, Math.min(y, innerHeight - h - 6));
    Object.assign(host.style, { width: w + 'px', height: h + 'px', left: x + 'px', top: y + 'px' });
  }
  function fold(value) {
    compact = value;
    toggle.textContent = compact ? '＋' : '−';
    toggle.title = compact ? '展开' : '收起';
    frame.style.pointerEvents = compact ? 'none' : 'auto';
    frame.inert = compact;
    place();
  }
  function close() {
    stop?.();
    port?.close();
    window.removeEventListener('resize', place);
    window.removeEventListener('pagehide', close);
    host.remove();
    delete globalThis.studioPanel;
  }
  const toggle = button(40, '收起', '−', () => fold(!compact));
  button(6, '关闭并停止读取', '×', close);
  grip.onpointerdown = (event) => {
    if (event.button || !event.isPrimary) return;
    drag = [event.clientX - x, event.clientY - y];
    grip.setPointerCapture(event.pointerId);
    grip.style.cursor = 'grabbing';
  };
  grip.onpointermove = (event) => {
    if (!drag || !grip.hasPointerCapture(event.pointerId)) return;
    x = event.clientX - drag[0];
    y = event.clientY - drag[1];
    place();
  };
  grip.onlostpointercapture = () => {
    drag = null;
    grip.style.cursor = 'grab';
  };
  // Only this frame receives snapshots. Preserve the purchase ledger across UI retries.
  frame.onload = () => {
    if (!host.isConnected) return;
    port?.close();
    const channel = new MessageChannel();
    port = channel.port1;
    port.onmessage = ({ data }) => {
      if (!Number.isFinite(data?.height)) return;
      height = Math.max(158, Math.min(510, Math.ceil(data.height)));
      if (!compact) place();
    };
    frame.contentWindow.postMessage('studio-board', origin, [channel.port2]);
    if (latest) port.postMessage(latest);
    stop ??= globalThis.watchStudioBoard((snapshot) => {
      latest = snapshot;
      port.postMessage(snapshot);
    });
  };
  globalThis.studioPanel = { host, table: location.search, expand: () => fold(false), close };
  window.addEventListener('resize', place);
  window.addEventListener('pagehide', close);
  place();
  document.documentElement.append(host);
})();
