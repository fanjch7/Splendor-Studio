"""Build the unpacked MV3 extension with pinned, local inference dependencies."""
import base64
import hashlib
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import urllib.request

os.chdir(Path(__file__).resolve().parent)
cache = Path('.cache')
cache.mkdir(exist_ok=True)
out = Path('extension/vendor')
out.mkdir(exist_ok=True)
ppo = 'domdomegg/splendor/426fa50e06fe99b40620131ca962f418824bb73a'
g10 = 'Oswfrans/splendor-puffer/1a03a24a8ef6c0658b6d6c8acf843657cae17539'

def source(repo, name, digest=None):
    folder = 'ppo' if repo == ppo else 'puffer'
    path = cache / folder / name
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        with urllib.request.urlopen(f'https://raw.githubusercontent.com/{repo}/{name}', timeout=120) as r:
            path.write_bytes(r.read())
    data = path.read_bytes()
    if not name.endswith('.pt'):
        data = data.replace(b'\r\n', b'\n')
    if digest and hashlib.sha256(data).hexdigest() != digest:
        raise ValueError('Integrity check failed: ' + str(path))
    return data

for name, repo in [('ppo', ppo), ('g10', g10)]:
    (out / (name + '-LICENSE.txt')).write_bytes(source(repo, 'LICENSE'))
html = source(ppo, 'play/index.html', '27c188c214440c841766c49d8385a17c1724b65f67a89e636dd38a2fbf6c4c83').decode()
glue = html.split('<script>let wasm_bindgen = ', 1)[1].split('</script>', 1)[0]
(out / 'bridge.js').write_text('export const engine = ' + glue, encoding='utf8')
for key, file in [('WASM','engine.wasm'), ('WEIGHTS','ppo.bin')]:
    (out / file).write_bytes(base64.b64decode(re.search('const '+key+'_B64 = "([^"]+)"', html)[1], validate=True))

sys.path.insert(0, str(cache.resolve() / 'deps'))
import torch
import onnx
import json
torch.set_num_threads(1)
# Only the inference network is needed. Strict checkpoint loading replaces initializers.
code = source(g10, 'policy_exit_big.py', '368d8763b739bad0036390f57d5551ab8d38819ad633dbda0a5591febf39c083').decode()
code = code.replace('import pufferlib.pytorch', '').replace('pufferlib.pytorch.layer_init', 'init')
code = re.sub(r'from env.splendor_env import \([^)]+\)', '', code)
ns = dict(init=lambda m, **kw: m, NUM_ACTIONS=76, OBS_DIM=337, OBS_META_START=249, OBS_LEGAL_MASK_START=261)
exec(compile(code, 'policy_exit_big.py', 'exec'), ns)
checkpoint = 'checkpoints/r4_official_g10.pt'
source(g10, checkpoint, '079124734293aed3d48e9abfe44d039f50fc100933e027858b5b4df3b880058c')
ck = torch.load(cache / 'puffer' / checkpoint, map_location='cpu', weights_only=True)
net = ns['build_policy'](**ck['policy_config']).eval()
net.load_state_dict({k[7:]: v for k,v in ck['state_dict'].items() if k.startswith('policy.')}, strict=True)
x = torch.linspace(0, 1, 337).reshape(1,337)
torch.onnx.export(net, x, str(out / 'g10.onnx'), opset_version=17, input_names=['obs'], output_names=['logits','value'])
onnx.checker.check_model(str(out / 'g10.onnx'))
with torch.no_grad():
    (cache/'reference.json').write_text(json.dumps(net(x)[0][0].tolist()))
runtime = cache / 'node_modules/onnxruntime-web/dist'
if not runtime.exists():
    subprocess.run(['npm.cmd' if os.name=='nt' else 'npm', 'install','--prefix','.cache','--ignore-scripts','--no-audit','--no-fund','onnxruntime-web@1.20.1'],check=True)
for f in ['ort.wasm.min.mjs','ort-wasm-simd-threaded.mjs','ort-wasm-simd-threaded.wasm']:
    shutil.copyfile(runtime / f, out / f)
shutil.make_archive('splendor-study', 'zip', 'extension')
print('Built extension/ and splendor-study.zip')
