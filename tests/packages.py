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
        assert z.read("STUDIO-LICENSE.txt").strip() == (root / "LICENSE").read_bytes().replace(b"\r\n", b"\n").strip()
        assert not any("splendor-study" in name.lower() for name in files)
        assert sum(s.endswith("LICENSE.txt") for s in files) == 7
        assert "ORT-NOTICES.txt" in files
        out = root / ".cache" / folder
        z.extractall(out)
        print(filename, len(files), "files", (root / filename).stat().st_size, "bytes")
        return out

ext = check_package("splendor-studio.zip", "studio-extension")
portable = check_package("splendor-studio-portable.zip", "studio-portable")
manifest = json.loads((ext / "manifest.json").read_bytes())
assert manifest["manifest_version"] == 3
assert manifest["name"] == "Splendor Studio"
assert manifest["action"]["default_title"] == "Open Splendor Studio"
assert {"16", "32", "48", "128"} <= manifest["icons"].keys()
assert {"16", "24", "32"} <= manifest["action"]["default_icon"].keys()
with zipfile.ZipFile(root / "splendor-studio.zip") as z:
    for icons in [manifest["icons"], manifest["action"]["default_icon"]]:
        for size, name in icons.items():
            data = z.read(name)
            assert data[:8] == b"\x89PNG\r\n\x1a\n" and data[12:16] == b"IHDR"
            assert data[16:24] == int(size).to_bytes(4, "big") * 2
    logo = z.read("mark.svg")
    favicon = z.read("mark-32.png")
    assert b'src="mark.svg"' in z.read("index.html")
    assert b'href="mark-32.png"' in z.read("index.html")
    assert manifest["version"].encode() in z.read("START-HERE.txt").splitlines()[0]
    for name in ("coach.html", "coach.css", "coach-start.js", "coach.js", "reader.js", "watch-board.js", "float.js", "open.js"):
        assert z.read(name) == (root / "extension" / name).read_bytes().replace(b"\r\n", b"\n")
assert sorted(manifest["permissions"]) == ["activeTab", "scripting"]
assert manifest["web_accessible_resources"] == [
    {"resources": ["coach.html"], "matches": ["https://*.boardgamearena.com/*"]}
]
assert not any(manifest.get(k) for k in ("host_permissions", "optional_host_permissions", "content_scripts"))
html = (portable / "Splendor-Studio.html").read_bytes()
assert b'<title>Splendor Studio</title>' in html[:2000]
assert b'img-src data:' in html[:1000]
assert b'src="data:image/svg+xml;base64,' + base64.b64encode(logo) + b'"' in html
assert b'href="data:image/png;base64,' + base64.b64encode(favicon) + b'"' in html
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
print("Matching icons and offline assets, intact script hash, no persistent host access.")
