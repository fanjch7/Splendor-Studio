"""Pin engine source and prepare browser weights. No local training data is used."""
from pathlib import Path
import hashlib
import json
import os
import re
import shutil
import subprocess
import urllib.request

RUST_REV = "1828507b8d2f0e02bc03d102b9c6d29a54fa8d57"
RUST_ONNX = "d6ae3b1a35bbbd7f138912eec3eb569df714356e12b136621237d6aee8ec4d32"
DINO_REV = "b81d14aa7feed2f036d66c847831a20386504912"
DINO_FILES = {
    "dino.onnx": (
        "games/splendor/model/splendor_tok_2p.onnx",
        "e722689f8497ec7d7cd39050190b4de885a4e921f4d953794b595ef097c9c89c",
    ),
    "klent.onnx": (
        "docs/experiments/splendor_klent_12h/klent_12h_final.onnx",
        "622ed09ec908550bdec5a8a19f332f18f88966527a6393abf37f1e0f6da34ae5",
    ),
    "dino-ppo.onnx": (
        "docs/experiments/splendor_klent_12h/ppo_12h_final.onnx",
        "ed48cace179d3ec0b121ab876c77891ad64551c21e6872afa1c0607e9a97dad6",
    ),
    "dino-LICENSE.txt": (
        "LICENSE",
        "2f2c84a4bdfffb318990620bbb3b64525dcacb5dd946a1afe243a19a95a37d34",
    ),
    "catalog": (
        "games/splendor/splendor_state.cpp",
        "32c4b80c278f8099a18d0eb57816dbf5e39d5eef5e224bd478377a3905d57363",
    ),
}
CACHE = Path(".cache")
OUT = Path("extension/vendor")


def verify(data, digest):
    if hashlib.sha256(data).hexdigest() != digest:
        raise ValueError("Upstream digest mismatch: " + digest)
    return data


def unpack_attention(data):
    """Replace the Microsoft-only MHA operator with standard ONNX for ORT WASM."""
    import onnx
    from onnx import helper as h, TensorProto as T

    graph_model = onnx.load_model_from_string(data)
    g = graph_model.graph
    nodes = []
    for node in g.node:
        if node.domain != "com.microsoft" or node.op_type != "MultiHeadAttention":
            nodes.append(node)
            continue
        prefix = node.name + "/"

        def op(kind, inputs, suffix, **kw):
            v = prefix + suffix
            nodes.append(h.make_node(kind, inputs, [v], **kw))
            return v

        def const(name, typ, arr):
            v = prefix + name
            g.initializer.append(h.make_tensor(v, typ, [len(arr)], arr))
            return v

        heads = next(a.i for a in node.attribute if a.name == "num_heads")
        assert heads == 8 and len(node.input) == 6 and not any(node.input[3:5])
        shape = const("shape", T.INT64, [0, 0, heads, 32])
        q, k, v = [
            op(
                "Transpose",
                [op("Reshape", [x, shape], f"r{i}")],
                f"t{i}",
                perm=[0, 2, 3, 1] if i == 1 else [0, 2, 1, 3],
            )
            for i, x in enumerate(node.input[:3])
        ]
        score = op("MatMul", [q, k], "qk")
        scaled = op("Mul", [score, const("scale", T.FLOAT, [32 ** -0.5])], "scaled")
        masked = op("Add", [scaled, node.input[5]], "masked")
        prob = op("Softmax", [masked], "prob", axis=-1)
        z = op("Transpose", [op("MatMul", [prob, v], "weighted")], "merged", perm=[0, 2, 1, 3])
        nodes.append(
            h.make_node("Reshape", [z, const("out", T.INT64, [0, 0, 256])], list(node.output))
        )
    del g.node[:]
    g.node.extend(nodes)
    onnx.checker.check_model(graph_model)
    return graph_model.SerializeToString()


def dino():
    for target, (path, digest) in DINO_FILES.items():
        f = CACHE / "dino" / path
        if not f.exists():
            f.parent.mkdir(exist_ok=True, parents=True)
            url = f"https://raw.githubusercontent.com/Dino-Board/DinoBoard/{DINO_REV}/{path}"
            with urllib.request.urlopen(url, timeout=120) as r:
                f.write_bytes(r.read())
        raw = f.read_bytes()
        if not path.endswith(".onnx"):
            raw = raw.replace(b"\r\n", b"\n")
        verify(raw, digest)
        if target == "catalog":
            src = raw.decode()
            cards = [
                list(map(int, row))
                for row in re.findall(
                    r"\{(\d), (\d), (\d), \{(\d), (\d), (\d), (\d), (\d)\}\}", src
                )
            ]
            nobles = [
                list(map(int, row))
                for row in re.findall(r"\{\{(\d), (\d), (\d), (\d), (\d)\}\}", src)
            ]
            assert len(cards) == 90 and len(nobles) == 12
            (OUT / "dino.json").write_text(json.dumps(dict(cards=cards, nobles=nobles)))
        else:
            (OUT / target).write_bytes(unpack_attention(raw) if target == "dino.onnx" else raw)


def replay_nobles(repo):
    """Allow two additional recorded BGA noble requirements, without
    changing the ten-noble shuffle, initial seed or original checkout."""
    dest = CACHE / "compat"
    for crate in ["splendor-core", "splendor-agents"]:
        shutil.copytree(repo / "crates" / crate, dest / "crates" / crate, dirs_exist_ok=True)
    workspace = (repo / "Cargo.toml").read_text(encoding="utf8")
    workspace = re.sub(r"(?m)^(?:default-)?members = .+$", "", workspace)
    workspace = workspace.replace(
        "[workspace]", '[workspace]\nmembers=["crates/splendor-core","crates/splendor-agents"]'
    )
    (dest / "Cargo.toml").write_text(workspace, encoding="utf8")

    def edit(file, before, after):
        f = dest / "crates" / file
        content = f.read_text(encoding="utf8")
        assert content.count(before) == 1, file
        f.write_text(content.replace(before, after), encoding="utf8")

    edit("splendor-core/src/data.rs", "NOBLES: [[u8; 5]; 10]", "NOBLES: [[u8; 5]; 12]")
    edit(
        "splendor-core/src/data.rs",
        "[3, 3, 0, 0, 3],\n];",
        "[3, 3, 0, 0, 3],\n    [4, 0, 0, 4, 0],\n    [0, 3, 3, 0, 3],\n];",
    )
    edit("splendor-core/src/data.rs", "while noble < 10", "while noble < 12")
    edit("splendor-core/src/fast_actions.rs", "for noble in 0..10", "for noble in 0..12")
    for before, after in [
        ("for i in 0..10 {", "for i in 0..12 {"),
        ("=> n < 10 &&", "=> n < 12 &&"),
        ("ns >> 10", "ns >> 12"),
    ]:
        edit("splendor-core/src/lib.rs", before, after)
    edit(
        "splendor-agents/src/transfer.rs",
        "(0..10).filter(|id| all_nobles",
        "(0..12).filter(|id| all_nobles",
    )


def rust(reference=False):
    repo = CACHE / "rust"

    def git(*args):
        subprocess.run(["git", "-C", str(repo), *args], check=True)

    if not (repo / ".git").exists():
        repo.mkdir(exist_ok=True)
        git("init", "-q")
        git("remote", "add", "origin", "https://github.com/paytonjjones/splendorust.git")
    if subprocess.run(
        ["git", "-C", str(repo), "rev-parse", "--verify", "-q", "HEAD"], stdout=subprocess.DEVNULL
    ).returncode:
        git("config", "remote.origin.promisor", "true")
        git("config", "remote.origin.partialclonefilter", "blob:none")
        git("sparse-checkout", "init", "--cone")
        git(
            "sparse-checkout",
            "set",
            "crates/splendor-core",
            "crates/splendor-agents",
            "web/public/models",
        )
        git("fetch", "--depth=1", "--filter=blob:none", "origin", RUST_REV)
        git("checkout", "-q", "--detach", RUST_REV)
    rev = subprocess.check_output(["git", "-C", str(repo), "rev-parse", "HEAD"], text=True).strip()
    if rev != RUST_REV:
        raise ValueError("Unexpected SplendoRust revision: " + rev)
    subprocess.run(
        ["git", "-C", str(repo), "diff", "--quiet", "HEAD", "--", "crates", "Cargo.toml"],
        check=True,
    )
    champion = repo / "web/public/models" / (RUST_ONNX + ".onnx")
    (OUT / "champion.onnx").write_bytes(verify(champion.read_bytes(), RUST_ONNX))
    shutil.copyfile(repo / "LICENSE", OUT / "rust-LICENSE.txt")
    replay_nobles(repo)
    target = (CACHE / "target").resolve()
    cmd = [
        "cargo",
        "build",
        "--locked",
        "--release",
        "--manifest-path",
        "bridge/Cargo.toml",
        "--target",
        "wasm32-unknown-unknown",
        "--target-dir",
        str(target),
    ]
    if reference:
        cmd += ["--features", "reference"]
    # Rust embeds source locations in panic messages, even when symbols are
    # stripped. Remap absolute paths so they do not disclose the build machine.
    registry = Path(os.environ.get("CARGO_HOME", Path.home() / ".cargo")) / "registry/src"
    flags = [
        f"--remap-path-prefix={registry.resolve()}=/crates",
        f"--remap-path-prefix={Path.cwd().resolve()}=/study",
    ]
    env = dict(os.environ, CARGO_ENCODED_RUSTFLAGS="\x1f".join(flags))
    subprocess.run(cmd, check=True, env=env)
    wasm = target / "wasm32-unknown-unknown/release/study_bridge.wasm"
    data = wasm.read_bytes()
    if str(Path.cwd().resolve()).encode() in data:
        raise ValueError("Local source path in compiled module")
    (CACHE / "reference.wasm" if reference else OUT / "study.wasm").write_bytes(data)
    license_file = next(registry.glob("*/arrayvec-0.7.8/LICENSE-MIT"))
    shutil.copyfile(license_file, OUT / "arrayvec-LICENSE.txt")


if __name__ == "__main__":
    import sys

    sys.path.insert(0, str(CACHE / "deps"))
    OUT.mkdir(exist_ok=True, parents=True)
    dino()
    rust("--reference" in sys.argv)
