"""Verify the two release artifacts and extract them for the browser smoke tests."""
import base64
import hashlib
import json
from pathlib import Path
import re
import zipfile

root = Path(__file__).resolve().parents[1]
model_files = {
    "study.wasm", "engine.wasm", "ppo.bin", "champion.onnx", "dino.onnx",
    "klent.onnx", "dino-ppo.onnx", "dino.json", "g10.onnx", "ort-wasm-simd-threaded.wasm"
}
def check_package(filename, folder):
    with zipfile.ZipFile(root / filename) as z:
        files = z.namelist()
        assert len(set(files)) == len(files)
        assert z.testzip() is None
        for name in files:
            assert re.fullmatch(r"(vendor/)?[a-zA-Z0-9_.-]+", name) and ".." not in name
            assert not name.startswith(".")
            payload = z.read(name)
            for marker in [str(root).encode(), str(Path.home()).encode()]:
                assert marker not in payload, name
        assert z.read("example.json").strip() == (root / "docs/example.json").read_bytes().strip()
        assert "START-HERE.txt" in files
        assert sum(s.endswith("LICENSE.txt") for s in files) == 7
        assert "ORT-NOTICES.txt" in files
        out = root / ".cache" / folder
        z.extractall(out)
        print(filename, len(files), "files", (root / filename).stat().st_size, "bytes")
        return out

ext = check_package("splendor-study.zip", "check-extension")
portable = check_package("splendor-study-portable.zip", "check-portable")
manifest = json.loads((ext / "manifest.json").read_bytes())
assert manifest["manifest_version"] == 3
assert not any(manifest.get(k) for k in ("permissions", "host_permissions", "content_scripts"))
html = (portable / "Splendor-Study.html").read_bytes()
script = html.split(b'<script type="module">')[1].split(b"</script>")[0]
digest = base64.b64encode(hashlib.sha256(script).digest())
assert b"'sha256-" + digest + b"'" in html[:1000]
assets = set()
for match in re.finditer(rb'data-bin="([^"]+)">([^<]+)</script>', html):
    name = match[1].decode()
    assert name not in assets
    assets.add(name)
    data = base64.b64decode(match[2], validate=True)
    if name != "worker.js":
        assert name in model_files and data == (ext / "vendor" / name).read_bytes()
assert model_files | {"worker.js"} == assets
print("Matching offline assets, intact script hash, no website permissions.")
