<h1><img src="extension/mark.svg" alt="" width="39" align="absmiddle" /> Splendor Studio</h1>

经典双人《璀璨宝石》的开源离线练习与复盘工具。先自己选一步，再比较两套开源模型。可以下完整对局，也可以从历史记录里挑一步，换个走法继续试。

**[下载便携版 · Windows / macOS](https://github.com/fanjch7/Splendor-Studio/releases/latest/download/splendor-studio-portable.zip)**　·　[下载 Chrome / Edge 插件](https://github.com/fanjch7/Splendor-Studio/releases/latest/download/splendor-studio.zip)　·　[English](#english)　·　[版本说明](https://github.com/fanjch7/Splendor-Studio/releases/latest)

## 第一次使用

1. **推荐便携版**。下载并解压，用桌面 Chrome 或 Edge 打开 `Splendor-Studio.html`。模型已包含在文件中，可以断网运行。无需 Python、GPU、账号或服务器。
2. 把同目录的 `example.json` 拖进页面，点 **全局复盘**。曲线上的橙点可以跳到疑似失误的那一步。点击左侧的 P1 / P2 切换视角，右侧的旗帜打开比较列表。
3. 打开 **新对局** 选择练习方式。直接点牌面，或在 **拿筹、购买、预留** 里选一步。选中后可以对照模型，点 **确认这一步** 才会落子。可选黄金支付时，界面会显示每种付法和剩余筹码。
4. 点 **查看分析** 可以直接看建议。默认显示五个重点候选，包含两个模型的首选和能还原的实战招。点 **全部** 展开其余行动。点 **从此处分支** 可以换个走法，**返回原局** 恢复原记录。

**[读牌桌](docs/board.png)**　圆形是筹码，方形是永久折扣。卡牌左上角显示分数，右上角显示奖励宝石，下方是价格。★ 为总分，王冠为贵族。需要色名时，在分析面板右上角的设置中开启。

**旧版用户**　Splendor Study 已更名为 Splendor Studio。旧版 v1 / v2 对局可直接导入。更新前请先导出当前对局。

**插件版**　解压 `splendor-studio.zip`，在 `chrome://extensions` 或 `edge://extensions` 开启开发者模式，点击「加载已解压的扩展程序」，选择含 `manifest.json` 的目录。在普通标签页点击工具栏图标打开独立页面。更新时先导出对局，解压覆盖原插件目录，在扩展管理页点击「重新加载」，再刷新已打开的页面。GitHub 自动提供的 Source code 包需要自行构建。

**只读悬浮窗（v0.2.4 插件版）**　仅限允许外部辅助的 BGA 经典双人练习桌。请从开局点击插件图标，轮到自己时查看推荐。拖动标题栏移动悬浮窗，点「−」收起，点「＋」展开。明牌位置从所在层最左侧开始数。以「421白（2分）」为例，421 表示牌面费用按数量从大到小排列，白是永久折扣颜色，2 分是分值。右侧百分比为搜索访问占比。对手的预留牌只按层级估计。若中途打开且缺少已购牌信息，分析会暂停。关闭小窗即停止读取，刷新后需重新点击图标。插件使用 `activeTab` 和 `scripting` 临时读取当前牌桌，不执行行动。便携版仅用于离线练习和复盘。

**平台**　两个版本共用浏览器代码。离线功能已在 Windows 的 Edge 插件、Chrome 离线页面和独立 WebKit 测试环境中验证。macOS 推荐使用桌面 Chrome 或 Edge，目前尚未在 Mac 真机验证。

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

- **两种搜索**　点击进度条旁的放大镜，输入 `黄金`、`P2 购买`、轮数或 `#13`。模型搜索可选仅策略、16、64、128、256、512 次。单步次数在分析面板顶部选择，整局复盘和分支采样在右上角设置中调整。
- **行动占比**　绿条与蓝条分别对应主模型和对照模型。仅策略模式显示行动概率，搜索模式显示访问占比。点占比旁的 ⓘ 查看每一招的次数、估值和推理耗时。横线表示未搜索过该招。
- **估计胜率**　把当时行动方可见信息得到的估值换算到选定座位。每个点使用当时可用的信息，终局按真实结果结算，平局计一半。曲线未经实战校准。信息不够时留空。
- **疑似失误**　实战招和建议招分别在相同的 4、8、16 或 32 组未知牌样本中完成当前回合，再评估下一个局面。建议招平均多出至少 8 个百分点且超过两倍采样标准误时标橙。模型偏差不包含在标准误内。建议用更高搜索量或另一模型复查。
- **历史记录**　支持本工具 v1/v2、SplendoRust 双人网页或命令行记录，以及指定的已结束 BGA 单视角快照 JSON。不能直接打开对局网址、截图或纯文字日志。详见[导入格式和限制](docs/FORMATS.md)。

## English

Splendor Studio is an independent, offline practice and review tool for classic two-player Splendor. Replays exported by Splendor Study remain compatible. Six policies, side-by-side search, optional gold payments, replay branches and estimated win curves. A Chinese and English interface runs on your computer.

1. Download the [portable ZIP](https://github.com/fanjch7/Splendor-Studio/releases/latest/download/splendor-studio-portable.zip), extract it and open **Splendor-Studio.html** in desktop Chrome or Edge. Click **EN**. Windows has been tested. The same package targets macOS, pending a physical Mac check.
2. Drag **example.json** onto the page and select **Review game**. Select a chart point or open the flag menu. Click a card or choose a move in the action panel. Open **All** for the remaining moves and the info icon for precise visit counts. Start with a fast review and try 64 or 512 simulations on individual positions. You can branch from a past move and return to the original game.
3. For the [extension ZIP](https://github.com/fanjch7/Splendor-Studio/releases/latest/download/splendor-studio.zip), enable developer mode in your Chromium extensions page and load the extracted folder. Open the app from the toolbar.

Policy-only mode shows legal-action probabilities. Search shows visit shares. The common public-information PUCT driver differs from the upstream engines. The chart uses uncalibrated model estimates. Orange markers flag potentially costly decisions after matched samples of the unseen cards. Review markers are a starting point for investigation.

## Privacy and credits

The v0.2.4 extension adds a draggable, collapsible read-only panel for classic two-player BGA practice tables where outside help is allowed. Click the toolbar icon at the start of play. The extension uses `activeTab` and `scripting` to read the rendered board on demand, with no persistent host access. It never submits moves. Close the window to stop reading. Missing purchase history may prevent analysis. The portable edition does not include this feature.

Inference and file parsing run locally. The app keeps preferences and aggregate first-choice counts in local browser storage. Export your game before replacing it or closing the page. A seed can reproduce the deal, so share records only after play. The included [example](docs/example.json) is a synthetic game.

[Build and verification](docs/BUILD.md) · [Record formats](docs/FORMATS.md) · [Roadmap](ROADMAP.md)

Thanks to [SplendoRust](https://github.com/paytonjjones/splendorust/tree/1828507b8d2f0e02bc03d102b9c6d29a54fa8d57), [DinoBoard](https://github.com/Dino-Board/DinoBoard/tree/b81d14aa7feed2f036d66c847831a20386504912), [Splendor-Puffer](https://github.com/Oswfrans/splendor-puffer/tree/1a03a24a8ef6c0658b6d6c8acf843657cae17539), [domdomegg/splendor](https://github.com/domdomegg/splendor/tree/426fa50e06fe99b40620131ca962f418824bb73a), [arrayvec](https://github.com/bluss/arrayvec) and [ONNX Runtime Web](https://github.com/microsoft/onnxruntime/tree/v1.20.1). This project's code is MIT licensed. Bundled components retain their own licenses and notices. Independent project, unaffiliated with the game publisher or upstream authors.
