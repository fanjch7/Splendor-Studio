"""Compare decomposed WASM attention with the upstream CPU custom operator."""
from pathlib import Path
import json
import sys
import numpy as np
import onnxruntime as ort

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root / ".cache/deps"))
import onnx

raw = root / ".cache/dino/games/splendor/model/splendor_tok_2p.onnx"
model = onnx.load(str(raw))
nodes = []
for node in model.graph.node:
    if node.domain == "com.microsoft" and node.op_type == "MultiHeadAttention":
        heads = next(a.i for a in node.attribute if a.name == "num_heads")
        name = node.name + "_expanded"
        nodes.append(onnx.helper.make_node("Concat", [node.input[5]] * heads, [name], axis=1))
        node.input[5] = name
    nodes.append(node)
del model.graph.node[:]
model.graph.node.extend(nodes)
session = ort.InferenceSession(model.SerializeToString(), providers=["CPUExecutionProvider"])
samples = json.loads((root / ".cache/verify.json").read_text())["dino"]
errors = []
for row in samples:
    pi, v = session.run(None, {"features": np.array([row["x"]], dtype=np.float32)})
    target = np.r_[pi[0], v[0, 0]]
    errors.append(float(np.max(np.abs(target - row["y"]))))
print("DinoBoard CPU vs WASM max absolute error", max(errors))
assert max(errors) < 0.0003
