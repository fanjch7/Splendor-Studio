// Extension files and the standalone HTML use the same application modules.
// Standalone binary assets are cloned into the isolated inference worker.
export async function asset(name) {
  if (globalThis.studyAssets) return globalThis.studyAssets[name];
  const response = await fetch(new URL('./vendor/' + name, import.meta.url));
  if (!response.ok) throw Error('Missing asset ' + name);
  return response.arrayBuffer();
}
export function createWorker() {
  if (!globalThis.studyAssets)
    return new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  const url = URL.createObjectURL(
    new Blob([globalThis.studyAssets['worker.js']], { type: 'text/javascript' }),
  );
  const w = new Worker(url);
  const cleanup = () => URL.revokeObjectURL(url);
  w.addEventListener('message', cleanup, { once: true });
  w.addEventListener('error', cleanup, { once: true });
  w.postMessage({ bundle: globalThis.studyAssets });
  return w;
}
// Some file viewers and privacy configurations do not expose localStorage.
const transient = Object.create(null);
export const prefs = {
  get(k) {
    try {
      return localStorage.getItem(k) ?? transient[k];
    } catch {
      return transient[k];
    }
  },
  set(k, v) {
    transient[k] = String(v);
    try {
      localStorage.setItem(k, String(v));
    } catch {}
  },
};
