# 导入和导出对局

点击「导入」或把一个 JSON 拖入页面。只支持经典双人局，文件上限 4,000,000 字节。导入前建议先导出正在练习的对局。记录在浏览器中解析，解析失败会保留当前局面。

| 来源 | 支持范围 |
| --- | --- |
| Splendor Studio v2 | 本版本的导出格式，支持未完成的练习、整局与分支。可直接试用 [example.json](example.json)。 |
| Splendor Study v1 | 旧版的 `version`、`seed`、`moves`。先用旧版引擎重放，恢复其彩色筹码优先的支付。超出新规则集合的旧动作会跳过比较。 |
| SplendoRust | 双人网页日志 `splendor-web-replay-v1` 或命令行 `format: 1`，引擎必须为 `splendorust-v2`。 |
| BGA 单视角局面存档 | 从开局到终局的完整 `format: 1`、`frames` 快照，字段说明见下。没有从网站拉取历史记录的功能。 |

BGA 对局网址、网页存档、截屏、纯文字日志、仅事件列表或旧工具的运行状态文件无法作为上述快照直接导入。不同网站及导出器生成的 JSON 不一定兼容。

## Splendor Studio 与 SplendoRust

原 Splendor Study 的 v1、v2 对局都能直接打开。新导出的文件名为 `splendor-studio-<seed>.json`，继续使用 `splendor-study-v2` 标识，便于旧版读取。

下面的 SplendoRust 网页记录能复现一个有三种合法付法的局面。将内容保存为 UTF-8 的 JSON 并导入，跳到最后一步，可核对保留黄金、保留红色或保留绿色的差别。

```json
{
  "schema": "splendor-web-replay-v1",
  "engine": "splendorust-v2",
  "players": 2,
  "seed": "42",
  "turns": 6,
  "revision": 7,
  "actions": [
    [1,10,0,0,0,0,0],
    [0,2,0,0,0,0,0],
    [0,0,0,2,0,0,0],
    [0,0,2,0,0,0,0],
    [0,1,0,0,1,1,0],
    [1,5,0,0,0,0,0],
    [3,2,0,0,0,0,0]
  ]
}
```

命令行记录将 `schema` 字段换成 `"format": 1`，Studio v2 则使用 `"schema": "splendor-study-v2"`。推荐用十进制字符串保留 64 位无符号种子。`turns` 统计已完成的单人回合，`revision` 统计含支付等子步骤在内的行动数。两项可省略，提供时必须吻合。最多 1,200 个行动。所有行动从开局或分支起点依次验证。

每个行动固定七个字节，未用字段填零。颜色顺序为白、蓝、绿、红、黑、金。槽位和 ID 从 0 开始。

| 首字节 | 后续字段 |
| --- | --- |
| 0 | 拿取的五色筹码数 |
| 1 / 3 | 预留 / 购买市场槽位 0–11，从第一层开始 |
| 2 | 盲留的牌堆 0–2 |
| 4 | 购买的个人预留槽位 0–2 |
| 5 | 实付的五色筹码数。折后总价扣除实付彩色筹码后，差额由黄金支付 |
| 6 | 退回的六种筹码数，含黄金 |
| 7 | 选择的贵族 ID |

从历史步骤开始走另一条路线时，Studio 会保存当时的行动方视角 `origin`，用新种子抽取未知部分。后续翻牌可能与原记录不同。分支不包含旧记录的后续动作。点击「返回原局」可恢复旧记录。含种子的记录能重现发牌顺序，请只在对局结束后分享。

## BGA format 1 快照

这里指一种特定的已结束对局存档结构。`players` 为按行动顺序排列的两项对象数组，各含 `id`，`view` 为记录者 ID。`expected` 为终局两人得分。以下字段必须与各帧匹配。

- `cards` 按外部 ID 查表，每张牌为 `[层级, 折扣颜色, 分数, 五色成本数组]`。层级从 1 开始，颜色从 0 开始。`nobles` 按外部 ID 查到五色需求数组。导入器用牌面信息匹配内部 ID。
- `frames` 有 2–500 项。每帧需要 `move`、`market`、`deck`、`bank`、`nobles`、`p`。市场为从低到高的三排牌 ID，每排至多四张。牌堆为三个数量，银行为六色库存，贵族列表为尚未领取的 ID。
- `p` 按座位列出 `s` 得分、`b` 五色折扣、`g` 六色筹码和 `hand` 预留牌。记录者手牌为牌 ID，另一方手牌只给负层级编号 `-1`、`-2`、`-3`。
- 首帧必须是未行动的完整开局，牌堆剩余数量为 `[36,26,16]`。步骤号递增，纯界面步骤造成的间隔需要由 `ui_skips` 说明。可选字段 `actor`、`next_actor`、`kind`、`phase`、`card`、`card_points` 会辅助核对行动。
- 终局需满足同轮结束条件，比分需匹配。程序按时间顺序追踪公开预留、购买和可见的牌。不会用后面翻出的牌补齐当时的私有信息。无法唯一还原时，相关步骤仅供浏览。若拿筹和退筹的组合不唯一，该回合可以有局面估值，但不会强行判定实战行动。

BGA 原档不提供直接二次导出，以免误传玩家身份。可以从能够还原的局面创建 Studio 分支。曲线仅绘制主行动起点和终局，跳过数还包括无法评估的子步骤，因此两者数量可能不同。

## English summary

Drop a single local JSON file up to 4 MB. Splendor Studio (including legacy Study v1/v2) and two-player SplendoRust web or CLI journals are supported. The sample above ends at a choice between three payments. Each action uses seven bytes, including a type byte and zero padding. The five colored counts in a payment imply the gold required to meet its discounted cost. The supplied [complete example](example.json) is a synthetic Study game.

BGA import requires a finished single-view format-1 frame archive with full opening, player inventories, card and noble catalogs, sequential frames and final scores. Links and event-only logs are unsupported. Unrecoverable decisions are skipped. Branches resample hidden cards from the information available to the acting player.
