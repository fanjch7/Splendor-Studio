// Build a single, network-free page for local file:// navigation.
const esbuild = require('./.cache/node_modules/esbuild');
const crypto = require('node:crypto'),
  fs = require('node:fs'),
  path = require('node:path');
process.chdir(__dirname);
const read = (name) => fs.readFileSync('extension/' + name, 'utf8').replace(/\r\n/g, '\n');
// WebKit cannot reliably import a nested Blob module from a file: worker.
// Bundle the pinned ORT factory statically for the single-threaded portable build.
const src = '.cache/portable-src';
fs.mkdirSync(src + '/vendor', { recursive: true });
for (const name of fs.readdirSync('extension').filter((n) => n.endsWith('.js')))
  fs.copyFileSync('extension/' + name, src + '/' + name);
fs.copyFileSync('extension/vendor/bridge.js', src + '/vendor/bridge.js');
const glue = read('vendor/ort-wasm-simd-threaded.mjs').split('var isPthread =')[0];
const ort = read('vendor/ort.wasm.min.mjs');
const dyn = 'await import(/*webpackIgnore:true*/t)';
const expr = 'new URL("ort-wasm-simd-threaded.wasm",import.meta.url)';
if (!glue.includes(expr) || !ort.includes(dyn) || !glue.includes('export default ortWasmThreaded;'))
  throw Error('Unexpected ORT factory');
fs.writeFileSync(src + '/vendor/runtime.mjs', glue.replace(expr, 'new URL(import.meta.url)'));
fs.writeFileSync(
  src + '/vendor/ort.wasm.min.mjs',
  "import ortGlue from './runtime.mjs';\n" + ort.replace(dyn, '{default:ortGlue}'),
);
const bundle = (name) =>
  esbuild.buildSync({
    entryPoints: [src + '/' + name],
    bundle: true,
    write: false,
    format: name === 'worker.js' ? 'iife' : 'esm',
    external: ['module', 'worker_threads'],
    define: name === 'worker.js' ? { 'import.meta.url': 'self.location.href' } : {},
    target: ['chrome110', 'safari17'],
    minify: true,
    legalComments: 'inline',
    charset: 'utf8',
  }).outputFiles[0].text;
const files = [
  'study.wasm',
  'engine.wasm',
  'ppo.bin',
  'champion.onnx',
  'dino.onnx',
  'klent.onnx',
  'dino-ppo.onnx',
  'dino.json',
  'g10.onnx',
  'ort-wasm-simd-threaded.wasm',
];
const blobs = files.map((name) => [name, fs.readFileSync('extension/vendor/' + name)]);
blobs.push(['worker.js', Buffer.from(bundle('worker.js'))]);
const payload = blobs
  .map(
    ([name, data]) =>
      '<script type="application/octet-stream" data-bin="' +
      name +
      '">' +
      data.toString('base64') +
      '</script>',
  )
  .join('\n');
const loader = String.raw`
globalThis.studyAssets=Object.create(null);
for(const node of document.querySelectorAll('[data-bin]')){
 const name=node.dataset.bin;
 const src=node.textContent,bytes=new Uint8Array(src.length/4*3-(src.endsWith('==')?2:src.endsWith('=')?1:0));
 let offset=0;
 for(let i=0;i<src.length;i+=1048576){
   const bin=atob(src.slice(i,i+1048576));
   for(let j=0;j<bin.length;j++)bytes[offset++]=bin.charCodeAt(j);
 }
 globalThis.studyAssets[name]=bytes.buffer;
 node.remove();
}
`;
const script = loader + bundle('app.js');
if (/<\/script/i.test(script)) throw Error('Unsafe inline source');
const digest = crypto.createHash('sha256').update(script).digest('base64');
const inlineIcon = (name, type) =>
  'data:image/' + type + ';base64,' + fs.readFileSync('extension/' + name).toString('base64');
const csp =
  "default-src 'none'; script-src 'sha256-" +
  digest +
  "' blob: 'wasm-unsafe-eval'; style-src 'unsafe-inline'; img-src data:; connect-src blob:; worker-src blob:; object-src 'none'; base-uri 'none'; form-action 'none'";
const html = read('index.html')
  .replace('<head>', () => '<head><meta http-equiv="Content-Security-Policy" content="' + csp + '">')
  .replace('href="mark-32.png"', () => 'href="' + inlineIcon('mark-32.png', 'png') + '"')
  .replace('src="mark.svg"', () => 'src="' + inlineIcon('mark.svg', 'svg+xml') + '"')
  .replace(
    /<link rel="stylesheet" href="style.css"\s*\/?>/,
    () => '<style>' + read('style.css') + '</style>',
  )
  .replace(
    '<script type="module" src="app.js"></script>',
    () => payload + '\n<script type="module">' + script + '</script>',
  );
if (
  !html.includes('Content-Security-Policy') ||
  !html.includes('data-bin="worker.js"') ||
  !html.includes('href="data:image/png;base64,') ||
  !html.includes('src="data:image/svg+xml;base64,') ||
  html.includes('href="style.css"') ||
  html.includes('src="app.js"')
)
  throw Error('Incomplete HTML bundle');
const target = 'dist/portable';
fs.mkdirSync(target, { recursive: true });
fs.writeFileSync(path.join(target, 'Splendor-Studio.html'), html);
for (const dir of ['extension', 'extension/vendor'])
  for (const file of fs.readdirSync(dir)) {
    if (file.endsWith('.txt')) fs.copyFileSync(path.join(dir, file), path.join(target, file));
  }
console.log('Built standalone HTML', Math.round(Buffer.byteLength(html) / 1024 / 1024), 'MiB');
