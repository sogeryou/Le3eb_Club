# 退款追偿与资产账本 · 技术文档

> 状态：开发中（main 上只有欠款/退款的前置逻辑；卡 1 设计在分支 `sogeryou/asset-ledger-card1`，尚未合入 main） · 最后核对：main a8062f7（2026-12-12）

## 概览

**main 现状**：没有独立账本。金币用 `Wallet.balance` + `giftedBalance` 两桶表示，欠款 = 已购桶为负（`purchasedDebt`）。拒付直接扣已购桶，商店退款只登记（`balanceEffect: 'NONE'`）。流水 `walletTransactions` 不保证「余额 == 流水之和」。

**卡 1 设计**：新增单一写入门面 `AssetLedgerService`，所有资产变动在一次同步提交里完成「校验不变量 → 分配 `seq` → 追加分录和边 → 更新余额投影与业务单 → 审计 → 单次 `persistState()`」，失败全量回滚。

```mermaid
flowchart LR
  R[充值 RECHARGE] --> L1[AssetLot PURCHASED]
  L1 -->|HOLD / SPEND_ORDER| O[订单]
  O -->|MINT_DIAMOND| D[陪玩 DiamondLot]
  D -->|WITHDRAW_SETTLE| W[提现单]
  L1 -->|SPEND_GIFT| G[礼物]
  RF[退款 REFUND_CLAWBACK] -->|REFUND_RECLAIM| L1
  RF -->|缺口| DEBT[DebtObligation]
  R2[后续充值] -->|DEBT_REPAY FIFO| DEBT
```

## 前端

main：
- `client/original/WalletView.tsx`：欠款横幅、「消费已暂停」。
- `client/components/RegionChangePanel.tsx`：`walletDisplayState()`、`formatPurchasedDebtNotice()`（三语欠款文案）。
- `client/views/OrderConfirmView.tsx`：捕获 `WALLET_PURCHASED_DEBT_BLOCKED` 显示欠款说明。
- `client/components/AccountDeletion.tsx`：注销页显示各余额。

卡 1 计划（未合入）：钱包流水展示 `DEBT_REPAY` 抵扣明细；注销页 `DELETION_BLOCKED_BY_DEBT` 三语提示 + 客服工单入口；后台中文页面「用户账本」「待追偿欠款」「退款资金追溯」「对账」。

## 后端接口

main 已有：

| 方法 | 路径 | 作用 | 鉴权 | 主要错误码 |
| --- | --- | --- | --- | --- |
| POST | `/api/recharge/chargeback` | 拒付扣已购桶（可负），写 `REFUND` 流水 + `NEGATIVE_BALANCE` 风控 | `RECHARGE_MANUAL` | 404 `RECHARGE_SUCCESS_ORDER_NOT_FOUND`、409 `DELETION_FUNDS_FROZEN` |
| POST | `/api/admin/finance/store-refunds` | 登记已执行商店退款，幂等，不动余额 | `FINANCE_RECON` | 422 `STORE_REFUND_INVALID`、404 `STORE_REFUND_ORDER_NOT_FOUND`、409 `STORE_REFUND_CHANNEL_MISMATCH` / `STORE_REFUND_EVENT_CONFLICT` / `STORE_REFUND_ORDER_NOT_PAID` / `STORE_REFUND_LEGACY_RECONCILIATION_REQUIRED` |
| GET | `/api/wallet/balance` | 返回 `purchasedBalance`、`purchasedDebt`、`spendingBlockedByDebt` | 登录 | — |
| POST | `/api/orders` | 欠款拦截 | 登录 | 409 `WALLET_PURCHASED_DEBT_BLOCKED` |
| POST | 改区审批（见 [用户分区](../regions/tech.md)） | 欠款拦截 | `REGION_REVIEW` | 409 `REGION_BALANCE_INVALID` |
| POST | 注销申请（`backend/routes/accountDeletion.ts`） | 余额为负被拒 | 登录 | 409 `DELETION_INVALID_FUNDS` |

卡 1 计划新增（设计第 7 节，未合入）：

| 方法 | 路径 | 作用 | 鉴权 | 主要错误码 |
| --- | --- | --- | --- | --- |
| GET | `/api/admin/finance/users/:userId/ledger` | 用户完整流水 + 实时对账 | `FINANCE_RECON` | 404 `ADMIN_USER_NOT_FOUND`、400 `LEDGER_QUERY_INVALID` |
| GET | `/api/admin/finance/debts` | 全局欠款队列（可按区） | `FINANCE_RECON` | — |
| GET | `/api/admin/finance/users/:userId/debts` | 单用户欠款单与抵扣明细 | `FINANCE_RECON` | — |
| GET | `/api/admin/finance/refunds/:lookupId/trace` | 按充值单 / 交易号 / 退款分录 / 商店退款事件追溯 | `FINANCE_RECON` | 404 `REFUND_TRACE_NOT_FOUND` |
| GET | `/api/admin/finance/invariants/check` | 跑 INV-1 ~ INV-7 | `FINANCE_RECON` | — |
| POST | 注销申请 | 有欠款直接拒 | 登录 | 409 `DELETION_BLOCKED_BY_DEBT` |

## 数据结构

main：
- `shared/types.ts`：`Wallet`、`WalletTransaction`（`REFUND`、`STORE_REFUND`、`balanceEffect`）、`RechargeOrder.storeRefundEvents[]`。
- `backend/domain/types.ts`：`riskEvents.type` 含 `NEGATIVE_BALANCE`、`ACCOUNT_DELETION_CONFLICT`；`users[].deletionReview`。
- JSON `STORAGE_SCHEMA_VERSION = 14`。

卡 1 设计（`v14 → v15`，未合入）：
- 新集合：`assetLedgerEntries`（`seq`、`txGroupId`、`idempotencyKey`、`category`、`deltas`、`snapshotsAfter`）、`assetLots`（`bucket`、`initialAmount`、`remainingAmount`、`heldAmount`）、`assetAllocationEdges`（`edgeType`、`fromLotId`、`toLotId`、`amount`、`derivedAmount`）、`debtObligations`（`principalAmount`、`repaidAmount`、`remainingAmount`、`status`）。
- 7 个账户 `LedgerAccount`：`PURCHASED_AVAILABLE`、`GIFTED_AVAILABLE`、`COIN_FROZEN_PURCHASED`、`COIN_FROZEN_GIFTED`、`RECOVERABLE_DEBT`、`DIAMOND_AVAILABLE`、`DIAMOND_FROZEN`。
- 19 种 `LedgerCategory`，含 `RECHARGE`、`DEBT_REPAY`、`ORDER_HOLD/RELEASE/PAY`、`ORDER_INCOME`、`GIFT_SEND`、`GIFT_INCOME`、`REWARD_GRANT/CLAWBACK`、`REFUND_CLAWBACK`、`STORE_REFUND_NOTICE`、`WITHDRAW_*`、`ADMIN_ADJUST`、`REGION_CLEAR`、`ACCOUNT_FORFEIT`、`OPENING_MIGRATION`。
- `Wallet` 增 `purchasedAvailable`、`recoverableDebt`、`frozenPurchased`、`frozenGifted`；`DiamondWallet` 增 `frozenBalance`。
- Prisma 新模型 `AssetLedgerEntry`、`AssetLot`、`AssetAllocationEdge`、`DebtObligation`，无触发器。

## 关键流程与规则在代码里的位置

main：

| 规则 | 位置 |
| --- | --- |
| 已购/赠送拆分、欠款判断 | `backend/domain/coinBuckets.ts`：`coinSplit`、`purchasedDebt`、`hasPurchasedDebt` |
| 拒付扣款 + 风控 + 回滚 | `backend/routes/finance.ts`：`POST /api/recharge/chargeback` |
| 商店退款幂等登记 | `backend/domain/storeRefund.ts`：`recordStoreRefund` |
| 下单欠款拦截 | `backend/domain/orderFunding.ts`：`reserve`；`backend/routes/business.ts` |
| 改区欠款拦截 | `backend/domain/regionTransfer.ts`（`REGION_BALANCE_INVALID`） |
| 注销负余额拦截、冲突队列 | `backend/domain/accountDeletion.ts`：`check`、`conflict` |
| 迁移时保留欠款 | `backend/domain/regionMigration.ts` |

卡 1 关键规则（设计文档节号）：

| 规则 | 设计位置 |
| --- | --- |
| 7 条不变量 INV-1 ~ INV-7（含余额 == 流水之和、可用已购与欠款互斥） | 3.2.1 |
| 分录规则表 | 3.3 |
| 先赠后购 + 同桶 FIFO `(createdAt, seq, id)`；取消按原边退回 | 4.2 |
| 跨币种分摊：最大余额法 | 4.2 第 3 条 |
| 退款：先扣原 lot，再 FIFO 扣其他已购 lot，缺口开欠款单 | 4.3 |
| 欠款 FIFO 抵扣与边界表 | 5.1 |
| 与 PR #46 / #47 兼容 | 6 |
| 离线迁移 `scripts/ledger-migration.ts`（默认 dry-run） | 8.3 |

## 配置与环境变量

- main 无账本专用变量；相关的有 `MONEY_POLICY_JSON`、`PAYMENT_PROVIDER`、`STORAGE_BACKEND`、`STORAGE_DATA_DIR`、`DATABASE_URL`。
- 卡 1 设计：「有欠款禁注销」不设开关。

## 测试

main：
- `tests/unit/coin-buckets.spec.ts`、`tests/unit/store-refund.spec.ts`、`tests/unit/account-deletion.spec.ts`、`tests/unit/region-transfer.spec.ts`、`tests/unit/region-migration.spec.ts`
- `tests/integration/regions.spec.ts`、`tests/integration/account-deletion.spec.ts`
- `tests/e2e/regions.spec.ts`；截图 `docs/testing/regions/wallet-debt-*.png`、`order-debt-blocked-*.png`、`admin-debt-zh.png`

卡 1 计划（测试用例文档）：`tests/helpers/ledgerInvariants.ts`（`assertLedgerInvariants`）、`tests/unit/asset-ledger-{invariants,immutability,debt,lots}.spec.ts`、`tests/integration/asset-ledger-{flows,concurrency,trace,authz}.spec.ts`、`tests/e2e/asset-ledger.spec.ts`；含 500 步随机操作每步对账（U-INV-07）。

## 相关 PR 与设计文档

- [卡 1 设计说明](../../superpowers/specs/2026-12-12-asset-ledger-card1-design.md)（在分支 sogeryou/asset-ledger-card1，尚未合入 main）
- [卡 1 测试用例](../../testing/asset-ledger/card1-test-cases.md)（在分支 sogeryou/asset-ledger-card1，尚未合入 main）
- [账号注销设计](../../superpowers/specs/2026-12-11-account-deletion-design.md)、[注销运维](../../account-deletion-operations.md)
- [分区设计](../../superpowers/specs/2026-12-11-user-regions-design.md)、[注册与退款预检](../../testing/regions/registration-refund-preflight.md)
- PR #46（注销 + store-refunds）、PR #47（两桶 + 欠款禁消费）、PR #49（客服工单）——编号引自设计文档
- 相关板块：[钱包](../wallet/tech.md) · [陪玩与订单](../orders/tech.md) · [礼物](../gifts/tech.md) · [账号注销](../account-deletion/tech.md) · [用户分区](../regions/tech.md) · [客服工单](../support-tickets/tech.md) · [后台管理](../admin/tech.md) · [数据存储](../data-storage/tech.md)

## 已知限制 / 待确认

- main 上 `ORDER_HOLD` + `ORDER_PAY` 对同一单双记负数，流水无法与余额对上；卡 1 改成冻结账户进出。
- main 上注销到期写 `ACCOUNT_FORFEIT` 直接清零，若有欠款会被静默核销；卡 1 前由注销前置检查兜底。
- PG 迁移目录名：设计写 `20261212150000_asset_ledger_card1`，分支工作区里正在写的是 `20261212143000_asset_ledger`——以哪个为准待确认。
- 设计 7.1 节写「`chargeback` 强制写 `auditLogs` 哈希链」，与「不做哈希链」的审定结论字面冲突——应理解为不做，待确认。
- 卡 1 不自动扣回陪玩钻石；后续追偿策略卡范围待定。
- 真实商店退款通知（App Store Server Notifications V2 / Play Voided Purchases）接入时间待确认。
