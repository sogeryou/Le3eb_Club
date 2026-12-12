# 礼物 · 技术文档

> 状态：已定规则，待开发（本文是计划方案；下文标「现有」的是 main 上已存在、会复用的模块） · 最后核对：main a8062f7（2026-12-12）

## 概览

计划：新增 `POST /api/gifts/send`。在一次同步提交里完成：校验 → 按「先赠送后已购」从送礼人扣金币 → 按 `orderDiamondsPerCoin` 给收礼陪玩加钻石 → 写两条流水（送礼人 `GIFT_PAY`，含 `giftedAmount`；收礼人钻石收入）→ 写礼物记录和聊天事件 → 单次 `persistState()`；任一步失败全量回滚。账本卡 1 合入后，改为走 `AssetLedgerService` 的 `GIFT_SEND` / `GIFT_INCOME` 分录和 `SPEND_GIFT` / `MINT_DIAMOND` 边。

```mermaid
sequenceDiagram
  participant C as 客户端(聊天/陪玩主页)
  participant API as POST /api/gifts/send (计划)
  participant W as 钱包两桶 coinBuckets
  participant L as 资产账本(卡1)
  C->>API: giftId, quantity, recipientId, requestId
  API->>API: 同区 / 欠款 / 注销 / 封禁 / 风控 / 拉黑 校验
  API->>W: debitSplit(先赠送后已购)
  API->>L: GIFT_SEND + GIFT_INCOME（同一事务）
  API-->>C: 新余额 + 礼物记录
```

## 前端

现有（会复用或替换）：
- `client/original/OriginalPresentation.tsx`：礼物面板占位（`showGiftPanel`，只显示「暂未开放」，当前无入口打开）。
- `client/app/state/useWalletAndApplication.ts`：已有 `showGiftPanel`、`selectedGiftId`、`giftQuantity` 状态。
- `client/original/WalletView.tsx`：钻石页「Gifting unavailable」说明，开放后要改。
- `client/original/source-labels.ts`：相关阿语文案。

计划改动：
- 聊天入口：`client/views/ImDetailView.tsx`（输入区加礼物按钮）。
- 陪玩主页入口：`client/original/pages/CompanionProfilePage.tsx`。
- 新增礼物面板组件与 `businessApi.sendGift()`（`client/services/businessApi.ts`）。
- 钱包流水展示 `GIFT_PAY` 与礼物收入，显示赠送/已购各扣多少。

## 后端接口（计划）

| 方法 | 路径 | 作用 | 鉴权 | 主要错误码（计划） |
| --- | --- | --- | --- | --- |
| GET | `/api/gifts/catalog` | 返回礼物目录（三语名、价格、图标） | 无 / 可选登录 | — |
| POST | `/api/gifts/send` | 送礼 | 登录 | 409 `WALLET_PURCHASED_DEBT_BLOCKED`、409 `WALLET_INSUFFICIENT_BALANCE`、404 收礼人不存在或跨区、403 封禁/风控、409 注销中、409 幂等冲突 |
| GET | 后台送礼流水 | 运营查询 | 待定权限 | — |

路径、错误码名均为计划，待开发时确定。欠款错误码沿用现有 `WALLET_PURCHASED_DEBT_BLOCKED`（账本设计第 6 节要求送礼入口同步接入该拦截）。

## 数据结构

现有：
- `shared/types.ts` `WalletTransaction.type` 已含 `'GIFT_PAY'`；字段 `giftedAmount`、`giftedBalanceAfter`、`currency` 可直接用来记「赠送扣多少」。
- Prisma 枚举 `WalletTransactionType` 已含 `GIFT_PAY`。
- `backend/routes/ops.ts`：后台看板 `giftCoins` 统计 `GIFT_PAY` 流水。
- `backend/routes/adminReports.ts`：陪玩报表 `giftIncomeCoins` 目前写死 0。
- `backend/policy/settlement.ts` `POINT_WEIGHTS.giftIncomeUsd`、`backend/algo/m5LevelEngine.ts` `giftIncomeUsd`：等级积分里的礼物收入项。

计划新增：
- 礼物目录配置文件（参照 `shared/games.ts` 的 `GAME_CATALOG` 写法，放 `shared/`），每项：`id`、`price`（金币）、三语 `name`（`ar`/`en`/`tr`）、图标、上下架。
- `PersistedState.giftRecords`：`id`、`senderId`、`recipientId`、`giftId`、`quantity`、`totalCoins`、`coinSplit { purchased, gifted }`、`diamonds`、`moneyPolicy` 快照、`requestId`、`createdAt`。
- 聊天送礼事件：现有 `shared/directMessages.ts` 的 `ConversationOrderEvent` 只有订单事件，需新增礼物事件类型或消息种类。
- 收礼钻石流水：卡 1 前用 `INCOME` + `referenceId = giftRecord.id`（与订单收入同类型，需靠 `referenceId` 区分）；卡 1 后用 `GIFT_INCOME`。
- JSON schema 版本、Prisma 模型与迁移目录：开发时定。

## 关键流程与规则在代码里的位置（会复用的现有模块）

| 规则 | 复用位置 |
| --- | --- |
| 先扣赠送再扣已购 | `backend/domain/coinBuckets.ts`：`debitSplit`、`applyDelta`、`walletFrom`、`ledgerBuckets` |
| 欠款拦截 | `coinBuckets.hasPurchasedDebt` |
| 原子提交 + 回滚模板 | `backend/domain/orderFunding.ts`：`commit()`（扣金币 + 加钻石 + 流水 + 回滚） |
| 结算比例 1 金币 = 1 钻石 | `backend/policy/moneyConfig.ts`：`moneyConfig.orderDiamondsPerCoin`、`moneySnapshot` |
| 同区校验 | `backend/domain/regionScope.ts`：`differentRegions`、`companionRegion` |
| 拉黑校验 | `ctx.social.blocked`（同下单） |
| 封禁 / 冻结 / 注销 | `backend/server.ts`：`getBanError`（注意：`RISK_HOLD` 目前只拦充值/提现，送礼需单独判 `accountStatus === 'RISK_HOLD'`；`BanModuleKey` 无礼物模块，是否新增待确认） |
| 幂等 | 仿 `POST /api/orders` 的 `requestId` + 签名 |
| 账本（卡 1 后） | `GIFT_SEND`、`GIFT_INCOME`、`SPEND_GIFT`、`MINT_DIAMOND`（最大余额法分摊），见 [资产账本技术文档](../asset-ledger/tech.md) |

## 配置与环境变量

- 现有 `MONEY_POLICY_JSON`：`orderDiamondsPerCoin` 同时决定收礼钻石比例。
- 礼物目录走仓库内配置文件，不用环境变量。

## 测试（计划）

- 单元：送礼扣桶顺序（只有赠送 / 混合 / 只有已购）、流水记录赠送/已购拆分、钻石按比例取整、失败回滚。
- 集成：跨区拒绝、欠款拒绝、注销中拒绝、封禁/冻结/风控拒绝、余额不足、幂等重复提交只扣一次、并发送礼。
- E2E：三语送礼弹窗（阿语 RTL）、聊天页和陪玩主页两个入口、陪玩钻石流水出现礼物收入。
- 卡 1 合入后：`assertLedgerInvariants` 每例通过；对应用例 `I-FLOW-03`（测试用例文档）。

## 相关 PR 与设计文档

- [资产账本卡 1 设计](../../superpowers/specs/2026-12-12-asset-ledger-card1-design.md)（在分支 sogeryou/asset-ledger-card1，尚未合入 main；3.3 节送礼分录、4.2 节分摊）
- [卡 3：私信](../../card-3-verification.md)
- [卡 5：金额配置](../../card-5-verification.md)
- [用户分区说明](../../user-regions.md)
- 相关板块：[资产账本](../asset-ledger/tech.md) · [聊天](../chat/tech.md) · [钱包](../wallet/tech.md) · [陪玩与订单](../orders/tech.md) · [用户分区](../regions/tech.md)

## 已知限制 / 待确认

- 收礼对象是否限陪玩（规则写「同区用户」，钻石只有陪玩能用）。
- 礼物目录是否分区、价格是否分区。
- 送礼后是否允许撤回 / 退款。
- 是否新增 `BanModuleKey` 礼物模块（目前没有）。
- 卡 1 未合入前上线，收礼钻石流水暂用 `INCOME` 还是先等卡 1。
- 礼物收入是否计入陪玩等级积分（`giftIncomeUsd` 权重已存在）。
