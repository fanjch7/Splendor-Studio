# Splendor Study

经典双人《璀璨宝石》的离线练习与复盘工具。先自己选一步，再比较两套开源模型。可以下完整对局，也可以从历史记录里挑一步，换个走法继续试。

**[下载便携版 · Windows / macOS](https://github.com/fanjch7/Splendor-Study/releases/latest/download/splendor-study-portable.zip)**　·　[下载 Chrome / Edge 插件](https://github.com/fanjch7/Splendor-Study/releases/latest/download/splendor-study.zip)　·　[English](#english)　·　[版本说明](https://github.com/fanjch7/Splendor-Study/releases/latest)

## 第一次使用

1. **推荐便携版**。下载并解压，用桌面 Chrome 或 Edge 打开 `Splendor-Study.html`。模型已包含在文件中，可以断网运行。无需 Python、GPU、账号或服务器。
2. 把同目录的 `example.json` 拖进页面，点击 **全局复盘**。橙点表示值得回看的回合，点击曲线或下方比较卡可以定位到原局面。点击 **切换视角** 可在 P1 和 P2 之间切换。
3. 先用 **快速复盘** 看整局，在关键位置把 **每步搜索** 调到 64 或 512，再点 **直接看分析**。点击其他行动可以比较后果，选择 **从此处分支** 可以改走，**返回原记录** 会还原导入的棋谱。
4. 想自己打牌时，选择 **与主模型对练** 和先后手。买牌时可以保留黄金，也可以用黄金替代已有的彩色筹码。界面同时列出每种付法和剩余筹码。仅有一种合法付法时自动结算。

**插件版**　解压 `splendor-study.zip`，在 `chrome://extensions` 或 `edge://extensions` 开启开发者模式，点击「加载已解压的扩展程序」，选择含 `manifest.json` 的目录。点击工具栏图标打开独立页面。GitHub 自动提供的 Source code 包需要自行构建。

**平台**　两个版本共用浏览器代码。已在 Windows 的 Edge 插件、Chrome 离线页面和独立 WebKit 测试环境中验证。macOS 推荐使用桌面 Chrome 或 Edge，目前尚未在 Mac 真机验证。

![示例对局的估计胜率曲线、疑似失误和两套模型的搜索占比](docs/review.png)

## 选哪两个模型

默认用 **DinoBoard · Token** 和 **SplendoRust · Entity** 对照。希望快速扫完整局时，也可以选择较轻的 G10 或 KLENT。共提供四个开源项目的六套权重，未包含项目维护者的私有模型。

| 选项 | 上游权重与用途 |
| --- | --- |
| DinoBoard · Token | 双人主模型，适合作为日常复盘的一方 |
| SplendoRust · Entity | 使用 SplendoRust 的实体编码与公开 champion 权重 |
| DinoBoard · KLENT 12h | 同一实验中的 KLENT 版本 |
| DinoBoard · PPO 12h | 可与上面的 KLENT 版本直接对照 |
| Puffer G10 | 双人 G10，也负责支付与退筹子步骤 |
| domdomegg · PPO | 原始 PPO 行动策略，配合 G10 局面估值 |

各模型采用本项目的统一搜索器，结果会和上游完整程序有所不同。支付与退筹共享 G10 策略。SplendoRust 的贵族选择、domdomegg PPO 遇到额外贵族时的决策也交给 G10。单步界面会标明替用来源。

## 怎么看分析

- **两种搜索**　「查找历史行动」可以输入 `黄金`、`P2 购买`、轮数或 `#13`。模型搜索可选仅策略、16、64、128、256、512 次。单步分析与整局复盘分别设置，耗时任务可以点击「停止」。
- **行动占比**　仅策略时，括号里是该模型给合法行动分配的概率。搜索时显示根节点访问占比，下方列出访问次数和该行动的平均估值。未搜索过的行动用横线表示估值。占比和获胜概率是两个不同的量。
- **估计胜率**　把当时行动方可见信息得到的估值换算到选定座位。每个点使用当时可用的信息，终局按真实结果结算，平局计一半。曲线未经实战校准。信息不够时留空。
- **疑似失误**　实战招和建议招分别在相同的 4、8、16 或 32 组未知牌样本中完成当前回合，再评估下一个局面。建议招平均多出至少 8 个百分点且超过两倍采样标准误时标橙。模型偏差不包含在标准误内。建议用更高搜索量或另一模型复查。
- **历史记录**　支持本工具 v1/v2、SplendoRust 双人网页或命令行记录，以及指定的已结束 BGA 单视角快照 JSON。不能直接打开对局网址、截图或纯文字日志。详见[导入格式和限制](docs/FORMATS.md)。

## English

Offline practice and post-game analysis for classic two-player Splendor. Six policies, side-by-side search, optional gold payments, replay branches and estimated win curves. A Chinese and English interface runs on your computer.

1. Download the [portable ZIP](https://github.com/fanjch7/Splendor-Study/releases/latest/download/splendor-study-portable.zip), extract it and open **Splendor-Study.html** in desktop Chrome or Edge. Click **English**. Windows has been tested. The same package targets macOS, pending a physical Mac check.
2. Drag **example.json** onto the page and select **Review game**. Click a chart point or a comparison card. Start with a fast review and try 64 or 512 simulations on individual positions. You can branch from a past move and return to the original game.
3. For the [extension ZIP](https://github.com/fanjch7/Splendor-Study/releases/latest/download/splendor-study.zip), enable developer mode in your Chromium extensions page and load the extracted folder. Open the app from the toolbar.

Policy-only mode shows legal-action probabilities. Search shows visit shares. The common public-information PUCT driver differs from the upstream engines. The chart uses uncalibrated model estimates. Orange markers flag potentially costly decisions after matched samples of the unseen cards. Review markers are a starting point for investigation.

## Privacy and credits

Inference and file parsing run locally. The extension requests no host permissions. The app keeps preferences and aggregate first-choice counts in local browser storage. Export your game before replacing it or closing the page. A seed can reproduce the deal, so share records only after play. The included [example](docs/example.json) is a synthetic game.

[Build and verification](docs/BUILD.md) · [Record formats](docs/FORMATS.md) · [Roadmap](ROADMAP.md)

Thanks to [SplendoRust](https://github.com/paytonjjones/splendorust/tree/1828507b8d2f0e02bc03d102b9c6d29a54fa8d57), [DinoBoard](https://github.com/Dino-Board/DinoBoard/tree/b81d14aa7feed2f036d66c847831a20386504912), [Splendor-Puffer](https://github.com/Oswfrans/splendor-puffer/tree/1a03a24a8ef6c0658b6d6c8acf843657cae17539), [domdomegg/splendor](https://github.com/domdomegg/splendor/tree/426fa50e06fe99b40620131ca962f418824bb73a), [arrayvec](https://github.com/bluss/arrayvec) and [ONNX Runtime Web](https://github.com/microsoft/onnxruntime/tree/v1.20.1). This project's code is MIT licensed. Bundled components retain their own licenses and notices. Independent study project, unaffiliated with the game publisher or upstream authors.
