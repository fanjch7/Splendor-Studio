<h1 align="center"><img src="extension/mark.svg" width="38" alt="" align="absmiddle" /> Splendor Studio</h1>

<p align="center"><strong>经典双人《璀璨宝石》练习与复盘</strong><br />
试走不同招法，比较六个开源模型，看看哪一步改变了局势。</p>

<p align="center">
  <strong><a href="https://github.com/fanjch7/Splendor-Studio/releases/latest/download/splendor-studio.zip">下载 Chrome / Edge 插件</a></strong>
  &nbsp; · &nbsp;
  <strong><a href="https://github.com/fanjch7/Splendor-Studio/releases/latest/download/splendor-studio-portable.zip">下载离线便携版</a></strong>
  &nbsp; · &nbsp;
  <a href="https://github.com/fanjch7/Splendor-Studio/releases/latest">版本说明</a>
  &nbsp; · &nbsp;
  <a href="#english">English</a>
</p>

<p align="center">
  <a href="docs/panel-take.png"><img src="docs/panel-take.png" width="44%" align="top" alt="DinoBoard 推荐拿取白、蓝、黑各一枚，搜索占比 29.7%" /></a>
  &nbsp;
  <a href="docs/panel-buy.png"><img src="docs/panel-buy.png" width="44%" align="top" alt="SplendoRust 推荐购买第二层左起第三张 421 绿牌，得 2 分，搜索占比 64.1%" /></a>
</p>
<p align="center"><sub>v0.2.4 插件界面截图 · 本地回放中的两个回合 · 点击图片放大</sub></p>

## 装插件，三步就好

1. **[下载插件 ZIP](https://github.com/fanjch7/Splendor-Studio/releases/latest/download/splendor-studio.zip)**，解压到一个固定文件夹。安装后请保留这个文件夹。
2. **打开扩展管理页**。Chrome 地址栏输入 `chrome://extensions`，Edge 输入 `edge://extensions`，开启「开发者模式」。
3. **点击「加载已解压的扩展程序」**，选中能直接看到 `manifest.json` 的文件夹。点浏览器右上角的拼图图标，找到 **Splendor Studio**，把它固定到工具栏。

**打开悬浮窗**　仅在允许外部辅助的 BGA 经典双人练习桌使用。开局时点击工具栏上的绿色 **S**，轮到你时就能看到推荐。拖动标题栏移动，点 **−** 收起，点 **×** 关闭并停止读取。所有行动由你自己操作。

**看懂推荐**　图中的「421绿（2分）」表示牌面标出的三种宝石费用分别为 4、2、1 颗，买下后提供绿色折扣并得 2 分。下方写着牌的位置。右侧 **64.1%** 表示 128 次搜索里有 82 次访问了这个行动。这是搜索占比，不代表胜率。

## 想离线练习或复盘？

**[下载便携版 ZIP](https://github.com/fanjch7/Splendor-Studio/releases/latest/download/splendor-studio-portable.zip)**，解压后用电脑上的 Chrome 或 Edge 打开 `Splendor-Studio.html`。已装插件的用户在普通网页点绿色 **S**，也能打开练习页。

- **自己打一局**　点「新对局」，选好行动后点「查看分析」，对比模型的选择，再点「确认这一步」。
- **先看一局示例**　把解压目录里的 `example.json` 拖进页面，点「全局复盘」。点曲线上的橙色标记，回到疑似失误的那一步。
- **试试另一种走法**　点「从此处分支」继续下，想回去时点「返回原局」。

![示例复盘中的估计胜率曲线、疑似失误和两套模型的行动占比](docs/review.png)

<details>
<summary><strong>安装、更新和常见问题</strong></summary>

- **该下哪个文件？** 想用悬浮窗选插件版，只想练习和复盘选便携版。两个版本都自带模型，无需 Python、独立显卡或服务器。请用上方下载链接，GitHub 的 Source code 包需要自行构建。
- **支持哪些电脑？** Windows 已测试。macOS 建议使用桌面 Chrome 或 Edge，尚未在 Mac 真机验证。
- **没看到推荐？** 确认已进入经典双人练习桌并轮到自己。刷新牌桌后要重新点绿色 S。中途打开可能缺少已购牌记录，建议从开局保持悬浮窗开启。
- **怎么更新？** 先导出当前对局，再将新版解压覆盖原插件目录。在扩展管理页点「重新加载」，然后刷新牌桌。旧版 Splendor Study 的 v1 / v2 存档仍可导入。
- **能直接导入 BGA 网址吗？** 目前需要支持的对局文件。详见[导入格式](docs/FORMATS.md)和[牌桌图解](docs/board.png)。

</details>

<details>
<summary><strong>模型怎么选？如何理解搜索占比和胜率曲线？</strong></summary>

第一次用可以保留默认设置。复盘时可以对照 DinoBoard 和 SplendoRust，先快速看完整局，再对关键回合加大搜索次数。

| 选项 | 上游权重与用途 |
| --- | --- |
| DinoBoard · Token | 双人主模型，适合作为日常复盘的一方 |
| SplendoRust · Entity | 使用 SplendoRust 的实体编码与公开 champion 权重 |
| DinoBoard · KLENT 12h | 同一实验中的 KLENT 版本 |
| DinoBoard · PPO 12h | 可与上面的 KLENT 版本直接对照 |
| Puffer G10 | 双人 G10，也负责支付与退筹子步骤 |
| domdomegg · PPO | 原始 PPO 行动策略，配合 G10 局面估值 |

各模型采用本项目的统一搜索器，结果会和上游完整程序有所不同。支付与退筹共享 G10 策略。SplendoRust 的贵族选择、domdomegg PPO 遇到额外贵族时的决策也交给 G10。单步界面会标明替用来源。

- **两种搜索**　点击进度条旁的放大镜，输入 `黄金`、`P2 购买`、轮数或 `#13`。模型搜索可选仅策略、16、64、128、256、512 次。单步次数在分析面板顶部选择，整局复盘和分支采样在右上角设置中调整。
- **行动占比**　绿条与蓝条分别对应主模型和对照模型。仅策略模式显示行动概率，搜索模式显示访问占比。点占比旁的 ⓘ 查看每一招的次数、估值和推理耗时。横线表示未搜索过该招。
- **估计胜率**　把当时行动方可见信息得到的估值换算到选定座位。每个点使用当时可用的信息，终局按真实结果结算，平局计一半。曲线未经实战校准。信息不够时留空。
- **疑似失误**　实战招和建议招分别在相同的 4、8、16 或 32 组未知牌样本中完成当前回合，再评估下一个局面。建议招平均多出至少 8 个百分点且超过两倍采样标准误时标橙。模型偏差不包含在标准误内。建议用更高搜索量或另一模型复查。
- **历史记录**　支持本工具 v1/v2、SplendoRust 双人网页或命令行记录，以及指定的已结束 BGA 单视角快照 JSON。不能直接打开对局网址、截图或纯文字日志。详见[导入格式和限制](docs/FORMATS.md)。

</details>

<details>
<summary><strong>权限与隐私</strong></summary>

插件使用 `activeTab` 和 `scripting`，在你点击图标后临时读取当前练习桌的可见信息，不会替你提交行动。对手预留牌只按层级估计。模型推理和文件解析都在本机完成，浏览器会保存偏好和首选统计。对局种子可以还原发牌顺序，请在对局结束后再分享存档。

</details>

## English

Splendor Studio is an independent practice and review tool for classic two-player Splendor. Six open models run locally.

- **[Chrome / Edge extension](https://github.com/fanjch7/Splendor-Studio/releases/latest/download/splendor-studio.zip)** · Extract the ZIP, open `chrome://extensions` or `edge://extensions`, enable **Developer mode**, then choose **Load unpacked** and select the folder containing `manifest.json`. On a BGA practice table where outside help is allowed, click the green S at the start of play. The read-only panel shows search visit shares. Close it to stop reading.
- **[Portable edition](https://github.com/fanjch7/Splendor-Studio/releases/latest/download/splendor-studio-portable.zip)** · Extract the ZIP, open **Splendor-Studio.html** in desktop Chrome or Edge and select **EN**. Drag in **example.json**, click **Review game** and select an orange marker to explore an alternative move.

## 开源与致谢

[构建与验证](docs/BUILD.md) · [存档格式](docs/FORMATS.md) · [开发路线](ROADMAP.md) · [MIT License](LICENSE)

Thanks to [SplendoRust](https://github.com/paytonjjones/splendorust/tree/1828507b8d2f0e02bc03d102b9c6d29a54fa8d57), [DinoBoard](https://github.com/Dino-Board/DinoBoard/tree/b81d14aa7feed2f036d66c847831a20386504912), [Splendor-Puffer](https://github.com/Oswfrans/splendor-puffer/tree/1a03a24a8ef6c0658b6d6c8acf843657cae17539), [domdomegg/splendor](https://github.com/domdomegg/splendor/tree/426fa50e06fe99b40620131ca962f418824bb73a), [arrayvec](https://github.com/bluss/arrayvec) and [ONNX Runtime Web](https://github.com/microsoft/onnxruntime/tree/v1.20.1). This project's code is MIT licensed. Bundled components retain their own licenses and notices. Independent project, unaffiliated with the game publisher or upstream authors.
