# 钱包 · 技术文档

> 状态：已上线代码（充值仅 sandbox；提现/兑换关闭） · 最后核对：PR #54（基于 main 724f773，2026-12-13）

## 阿语有符号金额

钱包流水与注销预览使用 `client/i18n/LocalizedNumber.tsx` 的 `LtrAmount`。RTL 标签保持原方向，金额用独立的 LTR 行内块隔离，避免负号与数字分开。验收检查字符位置，见[实拍与说明](../../testing/asset-ledger/reconciliation.md)。

## 自动还款

新充值和撤单退回的已购金币自动优先偿还最早的欠款。赠送金币不抵债。钱包只在余额下显示一行欠款提示，说明新充值自动还款（PR #54 从简），流水单列自动还款。退款原记录和欠款单保留供人工复核。七科目对账以 `assetLedgerEntries` 为准，旧版钱包记录仅供兼容展示。

## 概览

金币钱包存总额 `balance` 和赠送子桶 `giftedBalance`，已购 = `balance - giftedBalance`（可为负 = 欠款）。钻石钱包单独存 `diamondWallets[userId].balance`。所有金额变动写 `walletTransactions`（金币和钻石混在一张表）。业务读写走 JSON 状态（`backend/state/jsonState.ts`，`STORAGE_SCHEMA_VERSION = 14`），Prisma 为镜像。

```mermaid
flowchart LR
  A[POST /api/recharge/create] --> B[RechargeOrder PENDING]
  B --> C[POST /api/recharge/verify]
  C -->|verifier 通过| D[addCoins: purchased += coins, RECHARGE 流水]
  C -->|5 分钟 >3 次| E[挂起 PENDING + HIGH_FREQUENCY_RECHARGE]
  E --> F[POST /api/admin/recharge/manual APPROVE]
  D --> G[下单 ORDER_HOLD 先扣 gifted]
  H[POST /api/recharge/chargeback] -->|purchased -= coins 可为负| I[NEGATIVE_BALANCE 风控]
```

## 前端

| 文件 | 作用 |
| --- | --- |
| `client/original/pages/WalletPage.tsx` | 视图 `WALLET` 入口，组装 `WalletView` |
| `client/original/WalletView.tsx` | 金币/钻石标签、余额区（可用金币 + `walletSplit` 一行，购买数下限按 0 显示；欠款时一行 `role="alert"` 的 `debtLine`）、套餐、历史流水与筛选；第 66 行按 `currency`/`type` 猜币种 |
| `client/views/RechargeView.tsx` | 视图 `RECHARGE` 充值页 |
| `client/components/MoneyPolicyNotice.tsx` | 汇率与沙盒说明，只在充值页 `client/views/RechargeView.tsx` 显示（钱包页已去掉） |
| `client/hooks/useMoneyPolicy.ts` | 拉 `/api/money/policy` |
| `client/components/RegionChangePanel.tsx` | `walletDisplayState()`、`formatPurchasedDebtNotice()`、三语钱包文案 |
| `client/original/SupportingPages.tsx` | `OriginalWithdraw` / `OriginalExchange`：空功能页 |
| `client/app/state/useWalletAndApplication.ts` | 钱包相关前端状态 |
| `client/services/businessApi.ts` | 钱包/充值 API 封装 |
| `admin/services/adminApi.ts` | 后台调账、商店退款登记、对账 |

视图名定义在 `client/router/routes.ts`（`WALLET`、`RECHARGE`、`WITHDRAW`、`EXCHANGE_DIAMONDS`，均在 `PROTECTED_VIEWS`）。SPA 用视图状态切页，不是 URL 路由。

## 后端接口

| 方法 | 路径 | 作用 | 鉴权 | 主要错误码 |
| --- | --- | --- | --- | --- |
| GET | `/api/recharge/packages` | 套餐 + 报价 | 无 | — |
| GET | `/api/money/policy` | 当前汇率与开关 | 无 | — |
| POST | `/api/recharge/create` | 建充值单 | 登录 | 503 `REAL_RECHARGE_UNAVAILABLE`、400 `RECHARGE_PACKAGE_INVALID`、409 `RECHARGE_QUOTE_EXPIRED`、400 `RECHARGE_METHOD_INVALID`、403 `RECHARGE_ACTION_BLOCKED`、403 `RECHARGE_DAILY_LIMIT_EXCEEDED` |
| POST | `/api/recharge/verify` | 校验收据并入账 | 登录（本人） | 402 `PAYMENT_NOT_VERIFIED`、409 `RECHARGE_TRANSACTION_USED`、409 `RECHARGE_VERIFICATION_BUSY`、409 `RECHARGE_ORDER_CLOSED`、503 `LEGACY_RECHARGE_REQUIRES_RECONCILIATION` |
| GET | `/api/wallet/balance` | 余额 + 两桶 + 欠款 + 冻结 | 登录 | — |
| GET | `/api/wallet/transactions` | 本人流水（隐藏 `ORDER_HOLD` 等内部项） | 登录 | — |
| POST | `/api/wallet/withdraw-requests` | 提现申请 | 登录 | 恒 503 `WITHDRAWAL_WORKFLOW_UNAVAILABLE` |
| POST | `/api/admin/recharge/manual` | 人工通过/拒绝挂起充值 | `RECHARGE_MANUAL` | 409 `DELETION_FUNDS_FROZEN`、400 `RECHARGE_ORDER_STATE_INVALID` |
| POST | `/api/recharge/chargeback` | 拒付：扣已购，可为负 | `RECHARGE_MANUAL` | 404 `RECHARGE_SUCCESS_ORDER_NOT_FOUND`、409 `DELETION_FUNDS_FROZEN` |
| POST | `/api/admin/finance/store-refunds` | 登记已执行的商店退款，不动余额 | `FINANCE_RECON` | 422 `STORE_REFUND_INVALID`、404 `STORE_REFUND_ORDER_NOT_FOUND`、409 `STORE_REFUND_*` |
| GET | `/api/admin/finance/reconciliation` | 对账 | `FINANCE_RECON` | — |
| POST | `/api/admin/operations/users/:id/wallet-adjust` | 调金币/钻石 | `RECHARGE_MANUAL` | 409 `DELETION_FUNDS_FROZEN`、400 `ADMIN_WALLET_DELTA_INVALID`、400 `WALLET_ADJUST_FAILED` |
| POST | `/api/admin/operations/users/:id/voucher` | 发代金券（进赠送桶） | `RECHARGE_MANUAL` | 400 `ADMIN_VOUCHER_COINS_INVALID` |
| GET | `/api/admin/operations/withdrawals` | 提现列表（按区） | `FINANCE_RECON` | — |
| POST | `/api/admin/operations/withdrawals/:id/review` | 审核历史提现，通过时扣钻石 | `FINANCE_RECON` | 400 `WITHDRAWAL_NOT_PENDING`、400 `WALLET_INSUFFICIENT_DIAMONDS` |

路由文件：`backend/routes/finance.ts`、`backend/routes/adminOperations.ts`、`backend/routes/adminAccess.ts`。

## 数据结构

- `shared/types.ts`：`Wallet`（`balance`、`giftedBalance?`；响应派生 `purchasedBalance`、`purchasedDebt`、`spendingBlockedByDebt`、`frozenCoins`）、`WalletTransaction`（13 种 `type`，含 `GIFT_PAY`、`REGION_CLEAR`、`ACCOUNT_FORFEIT`、`STORE_REFUND`；`giftedAmount`、`giftedBalanceAfter`、`balanceEffect: 'NONE'`、`currency`）、`RechargeOrder`（含 `moneyPolicy` 快照、`sandboxOnly`、`storeRefundEvents[]`）。
- `shared/money.ts`：`MoneyPolicySnapshot`、`RechargeQuote`、`PublicMoneyPolicy`。
- `backend/domain/types.ts`：`PersistedState.wallets`、`diamondWallets`、`walletTransactions`、`rechargeOrders`、`dailyRechargeLimits`、`withdrawalRequests`。
- Prisma（`prisma/schema.prisma`）：`RechargeOrder`、`Wallet`、`WalletTransaction`、`DiamondWallet`、`DailyRechargeLimit`、`WithdrawalRequest`、`PaymentIdempotency`；枚举 `WalletTransactionType` 等。
- 迁移目录：`prisma/migrations/20261128101326_initial_v11`、`20261211002000_current_json_compatibility`、`20261212053000_regions_and_account_deletion`。

## 关键流程与规则在代码里的位置

| 规则 | 位置 |
| --- | --- |
| 两桶拆分、先扣赠送、欠款判断 | `backend/domain/coinBuckets.ts`：`coinSplit`、`debitSplit`、`purchasedDebt`、`hasPurchasedDebt`、`walletFrom` |
| 充值入账（只进已购） | `backend/server.ts`：`addCoins` |
| 后台调金币（默认 GIFTED，扣时先赠送） | `backend/server.ts`：`adjustCoinsDelta` |
| 调钻石（正写 `INCOME`、负写 `WITHDRAW`） | `backend/server.ts`：`adjustDiamondDelta` |
| 封禁/风控/注销拦截 | `backend/server.ts`：`getBanError`（`RISK_HOLD` 只拦充值/提现） |
| 汇率配置与校验 | `backend/policy/moneyConfig.ts`：`makeMoneyConfig`、`quoteRecharge`、`buildRechargePackages`、`validatePackages` |
| 提现报价（未接流程） | `backend/policy/money.ts`：`computeWithdraw` |
| 收据校验（商店校验器恒拒） | `backend/payments/verifier.ts`：`SandboxVerifier`、`AppStoreVerifier`、`PlayBillingVerifier`、`verifyPaymentIdempotent` |
| 人工打款占位 | `backend/payments/payout.ts`：`ManualPayoutChannel`、`manualPayoutMarkPaid` |
| 商店退款登记（幂等，`balanceEffect: 'NONE'`） | `backend/domain/storeRefund.ts`：`recordStoreRefund` |
| 冻结金币统计 | `backend/domain/orderFunding.ts`：`frozenCoinsFor` |
| 改区清赠送金币 | `backend/domain/regionTransfer.ts` |
| 注销放弃资产 | `backend/domain/accountDeletion.ts` |

## 配置与环境变量

| 变量 | 用途 |
| --- | --- |
| `MONEY_POLICY_JSON` | 覆盖汇率/套餐/提现参数，启动时严格校验，非法则启动失败 |
| `PAYMENT_PROVIDER` | `sandbox` / `appstore` / `play` / `mixed`；只有非生产 + `sandbox` 能充值 |
| `SANDBOX_SECRET` | 沙盒收据 HMAC 密钥 |
| `PAYMENT_WEBHOOK_SECRET` | 支付回调密钥（预留） |
| `NODE_ENV` | `production` 时关闭沙盒充值 |
| `STORAGE_BACKEND`、`STORAGE_DATA_DIR`、`DATABASE_URL` | 存储位置 |

## 测试

- 单元：`tests/unit/coin-buckets.spec.ts`、`money.spec.ts`、`configurable-money.spec.ts`、`payment-verifier.spec.ts`、`store-refund.spec.ts`、`region-transfer.spec.ts`
- 集成：`tests/integration/payment-sandbox.spec.ts`、`real-recharge-closed.spec.ts`、`money-config-startup.spec.ts`、`admin-operations.spec.ts`、`regions.spec.ts`、`core-journey.spec.ts`
- 回归：`tests/regression/withdraw-payout-formula.spec.ts`
- E2E：`tests/e2e/configured-recharge.spec.ts`、`tests/e2e/regions.spec.ts`
- 截图：`docs/testing/regions/wallet-*.png`、`docs/testing/card8/screenshots/wallet-*.jpg`

## 相关 PR 与设计文档

- [卡 5：金额配置验收](../../card-5-verification.md)
- [用户分区设计（含两桶）](../../superpowers/specs/2026-12-11-user-regions-design.md)
- [用户分区说明](../../user-regions.md)、[分区测试](../../testing/regions/README.md)
- [账号注销设计](../../superpowers/specs/2026-12-11-account-deletion-design.md)
- 资产账本设计见 [asset-ledger 技术文档](../asset-ledger/tech.md)
- PR #47（两桶与欠款禁消费）、PR #46（注销与 store-refunds）——编号引自账本设计文档
- 相关板块：[用户分区](../regions/tech.md) · [账号注销](../account-deletion/tech.md) · [陪玩与订单](../orders/tech.md) · [礼物](../gifts/tech.md) · [部署与运维](../deployment/tech.md)

## 已知限制 / 待确认

- `addCoins`、提现审核等在一次请求中多次 `persistState()`，不是单一原子边界。
- 后台调钻石复用 `INCOME` / `WITHDRAW` 类型，与订单收入、提现混在一起。
- 每日充值限额按服务器本地时区零点重置——与三区用户时区关系待确认。
- `/api/recharge/chargeback` 后台前端无入口，只能调接口——是否需要界面待确认。
- 15% 内购抽成、第三方支付：代码无实现，方案待确认。
