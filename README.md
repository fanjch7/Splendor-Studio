<h1 align="center"><img src="extension/mark.svg" width="38" alt="" align="absmiddle" /> Splendor Studio</h1>

<p align="center"><strong>经典双人《璀璨宝石》 · 策略研究与对局复盘</strong><br />
用同一个局面，看看不同模型如何权衡拿筹、预留和购买。</p>

<p align="center">
  <a href="#源码导读">源码导读</a> &nbsp; · &nbsp;
  <a href="docs/FORMATS.md">对局格式</a> &nbsp; · &nbsp;
  <a href="https://github.com/fanjch7/Splendor-Studio/issues">交流与联系</a> &nbsp; · &nbsp;
  <a href="#english">English</a>
</p>

> **关于试用**　这里公开源码和研究示例，欢迎阅读、讨论。为维护线上对局的公平性，本仓库不公开提供插件或便携版安装包。如想用于离线练习、赛后复盘或研究，请[联系作者](https://github.com/fanjch7/Splendor-Studio/issues/new?title=Splendor%20Studio%20%E8%AF%95%E7%94%A8%E4%BA%A4%E6%B5%81)并简单说明用途。群友也可以直接私信我。Issue 内容公开，请勿留下私人联系方式。

## 一局牌，哪些地方值得回看？

![示例对局的估计胜率曲线和两个模型的行动比较](docs/review.png)

橙点标出值得回看的回合。复盘时，先想想当时为什么这样走，再比较另一种走法。在相同的未知牌样本下，如果换招后模型给出的平均胜率估计高出至少 8 个百分点，且差异超过两倍采样标准误，程序就会标橙。模型也可能看错，标记只是讨论的起点。

## 两个回合，读懂搜索结果

<p align="center">
  <a href="docs/panel-take.png"><img src="docs/panel-take.png" width="44%" align="top" alt="DinoBoard 推荐拿取白、蓝、黑各一枚，搜索占比 29.7%" /></a>
  &nbsp;
  <a href="docs/panel-buy.png"><img src="docs/panel-buy.png" width="44%" align="top" alt="SplendoRust 推荐购买第二层左起第三张 421 绿牌，得 2 分，搜索占比 64.1%" /></a>
</p>
<p align="center"><sub>v0.2.4 插件界面截图 · 本地回放中的两个回合 · 点击图片放大</sub></p>

第一张图中，拿白、蓝、黑各一枚排在首位，但只占 29.7% 的搜索次数，其他选择也值得比较。第二张图中，模型把 128 次搜索中的 82 次分给了购买「421绿（2分）」这个行动。**64.1% 是搜索访问占比，不代表胜率。** 牌名里的 421 来自三种宝石的标价，绿色表示永久折扣，买下后得 2 分。

## 源码导读

| 想了解的问题 | 从这里读起 |
| --- | --- |
| 怎样判断合法行动，黄金可以怎么付？ | [规则与支付](extension/rules.js) |
| 怎样让不同模型评估同一局面？ | [模型适配](extension/models.js) |
| 怎样分配搜索次数，比较两种走法？ | [搜索与分支比较](extension/search.js) |
| 怎样从历史记录还原当时可见的信息？ | [对局记录](extension/records.js) · [历史导入](extension/archive.js) |
| 怎样检验规则和隐藏信息处理？ | [规则测试](tests/rules.mjs) · [验证说明](docs/BUILD.md) |

<details>
<summary><strong>六套公开模型与使用范围</strong></summary>

| 选项 | 上游权重与用途 |
| --- | --- |
| DinoBoard · Token | 双人主模型，适合作为日常复盘的一方 |
| SplendoRust · Entity | 使用 SplendoRust 的实体编码与公开 champion 权重 |
| DinoBoard · KLENT 12h | 同一实验中的 KLENT 版本 |
| DinoBoard · PPO 12h | 可与上面的 KLENT 版本直接对照 |
| Puffer G10 | 双人 G10，也负责支付与退筹子步骤 |
| domdomegg · PPO | 原始 PPO 行动策略，配合 G10 局面估值 |

各模型采用本项目的统一搜索器，结果会和上游完整程序有所不同。支付与退筹共享 G10 策略。SplendoRust 的贵族选择、domdomegg PPO 遇到额外贵族时的决策也交给 G10。单步界面会标明替用来源。

</details>

<details>
<summary><strong>公平对局与隐私</strong></summary>

请勿在排位、比赛或其他不允许外部辅助的场合使用实时分析。请在对局结束后再分享记录，分享前移除玩家信息。对局种子可能还原发牌顺序。

研究原型使用 `activeTab` 和 `scripting` 按需读取当前页面的可见信息。模型推理和文件解析在本机完成，对手的预留牌仅按层级估计。

</details>

## English

Splendor Studio is a source code project for studying classic two-player Splendor through model comparison and post-game review. The screenshots show local replay examples. Search percentages measure visit shares, not win probabilities.

To support fair play, this repository does not distribute ready-to-use extensions or portable builds. For offline practice or research inquiries, [contact the author](https://github.com/fanjch7/Splendor-Studio/issues/new). Issues are public. Please keep personal contact details private.

## 开源与致谢

[实现与验证](docs/BUILD.md) · [存档格式](docs/FORMATS.md) · [开发路线](ROADMAP.md) · [MIT License](LICENSE)

Thanks to [SplendoRust](https://github.com/paytonjjones/splendorust/tree/1828507b8d2f0e02bc03d102b9c6d29a54fa8d57), [DinoBoard](https://github.com/Dino-Board/DinoBoard/tree/b81d14aa7feed2f036d66c847831a20386504912), [Splendor-Puffer](https://github.com/Oswfrans/splendor-puffer/tree/1a03a24a8ef6c0658b6d6c8acf843657cae17539), [domdomegg/splendor](https://github.com/domdomegg/splendor/tree/426fa50e06fe99b40620131ca962f418824bb73a), [arrayvec](https://github.com/bluss/arrayvec) and [ONNX Runtime Web](https://github.com/microsoft/onnxruntime/tree/v1.20.1). This project's code is MIT licensed. Bundled components retain their own licenses and notices. Independent project, unaffiliated with the game publisher or upstream authors.
