# Splendor Study

Offline decision training and replay analysis for two-player Splendor. Compare two open-source policies, **Splendor-Puffer G10** and **domdomegg PPO**, in a standalone Chromium extension. Chinese and English UI. No account, server or GPU required at runtime.

## 安装与使用

1. 从 [Releases](https://github.com/fanjch7/Splendor-Study/releases/latest) 下载 **splendor-study.zip** 并解压。GitHub 自动生成的 Source code 压缩包需要自行构建。
2. 在 Edge 打开 `edge://extensions`，在 Chrome 打开 `chrome://extensions`。启用开发者模式，选择「加载解压缩的扩展」，选中包含 manifest.json 的目录。
3. 点击扩展图标，先试「每日一题」。选择一步后查看两个模型的策略概率。也可以直接揭晓，或选择 G10、PPO 作为对练对手。

**复盘**　导入本工具导出的 JSON，拖动时间轴或点击「查找分歧回合」。点击步骤编号可以查看原行动与模型建议。回退后续走会替换后面的步骤，保留原记录请先导出。对练默认你先手，回退后转为双边分析。

**读数**　百分比是各模型在共同候选动作上归一化的策略概率。两种模型都只做一次前向推理，未启用树搜索。首选吻合率只记录未揭晓前的选择，与棋力和胜率含义不同。「模型对测」使用两副随机开局，各换边一次，样本仅够演示流程。

**规则范围**　沿用 domdomegg 的双人 WASM 引擎，支付时优先使用彩色筹码，暂不支持主动用黄金替代已有彩色筹码。至少三种颜色可拿时，过滤 G10 不支持的单拿和异色双拿。对手盲留的牌面在双方模型输入中屏蔽。复盘使用当前行动方视角。仅支持本项目 v1 记录，不读取其他网页。

## Quick start

Extract **splendor-study.zip** from [Releases](https://github.com/fanjch7/Splendor-Study/releases/latest). In your Chromium extensions page enable developer mode and load the extracted folder. Click the toolbar icon, then **English**. Pick a move before revealing the two policies. Daily positions use a UTC day seed and alternating greedy policies. Replay files contain only the format version, seed and action IDs. A replay lets you inspect both seats and reproduce the deal, so share only after practice.

### What the numbers mean

Each column is a masked softmax over the same supported actions. No search, visit counts or calibrated win probabilities are included. Different policies can disagree even when both moves are good. The four-game comparison swaps seats on two deals. Treat it as a smoke test.

### Build from source

Use Python 3.10 or 3.11 in a virtual environment and Node.js 20+ with npm. Run from the project root.

```sh
python -m pip install torch==2.3.0 numpy==1.24.4 onnx==1.16.1 protobuf==4.25.5
python build.py
npm install --prefix .cache --ignore-scripts --no-audit --no-fund playwright-core@1.57.0
npx --yes playwright@1.57.0 install chromium
node tests/smoke.cjs
```

Alternatively set CHROMIUM to an Edge executable for testing. The build fetches pinned upstream files, checks SHA-256 before executing the G10 network definition, loads its checkpoint with weights_only, exports ONNX, and packages local WASM dependencies. It uses the MIT-licensed prebuilt engine and PPO weights. Load the generated **extension/** folder. Tests compare 76 browser logits against a PyTorch fixture, exercise the UI and replay round trip, check blind-reserve masking and run complete matches.

### Integration notes

- [Splendor-Puffer](https://github.com/Oswfrans/splendor-puffer/tree/1a03a24a8ef6c0658b6d6c8acf843657cae17539) by Oswin Frans, MIT. Raw G10 policy, 337 inputs and 76 outputs.
- [domdomegg/splendor](https://github.com/domdomegg/splendor/tree/426fa50e06fe99b40620131ca962f418824bb73a) by Adam Jones, MIT. Browser rules engine and 267-input, 77-output PPO network. This adapter redacts the opponent's blind slots and restricts token actions to the common subset. The engine spends colored tokens before gold, so discretionary gold substitution is unavailable.
- [ONNX Runtime Web](https://github.com/microsoft/onnxruntime/tree/v1.20.1), Microsoft, MIT. Local single-threaded WASM. Distribution includes licenses and notices.
- Language and aggregate choice counts use local storage. The extension requests no site or host permissions. No analytics or external inference calls.

See [ROADMAP.md](ROADMAP.md) for planned work. Independent study project, unaffiliated with the publisher or the upstream authors. MIT for this project's code. Third-party components retain their own notices.
