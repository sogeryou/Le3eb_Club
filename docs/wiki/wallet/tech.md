# 钱包 · 技术文档

> 最后核对：按原型 v4 补改确认下单和钱包（分支 fix/proto-v4-wallet-confirm，2026-12-16）、前端改版 v4 第 5 批（叠在 PR #57 上，2026-12-15）

## 阿语有符号金额

钱包流水与注销预览使用 `client/i18n/LocalizedNumber.tsx` 的 `LtrAmount`。RTL 标签保持原方向，金额用独立的 LTR 行内块隔离，避免负号与数字分开。验收检查字符位置，见[实拍与说明](../../testing/asset-ledger/reconciliation.md)。

## 自动还款

充值、奖励、后台加币、撤单退款均先偿还最早的退款欠款，余款可用。欠款未清禁止下单、送礼、转区和注销。（主人定，2026-12-14）

## 概览

JSON v16 的 balance 是可用金币减欠款。冻结金币单列，钻石另记。PG 仅做离线镜像。

```mermaid
flowchart LR
  A[POST /api/recharge/create] --> B[RechargeOrder PENDING]
  B --> C[POST /api/recharge/verify]
  C -->|verifier 通过| D[recordRecharge]
  C -->|5 分钟 >3 次| E[挂起 PENDING + HIGH_FREQUENCY_RECHARGE]
  E --> F[POST /api/admin/recharge/manual APPROVE]
  D --> G[ORDER_HOLD 冻结余额]
  H[退款追偿] --> I[不足部分记欠款和风控]
```

## 前端

| 文件 | 作用 |
| --- | --- |
| `client/original/pages/WalletPage.tsx` | 视图 `WALLET` 入口，组装 `WalletView` |
| `client/original/WalletView.tsx` | 金币/钻石标签、余额区（可用金币；欠款时一行 `role="alert"` 的 `debtLine`）、套餐（充值直接在这里选，`RECHARGE` 视图、`RechargeView`、`RechargePage`、`MoneyPolicyNotice` 已删除；非沙盒时套餐置灰禁用，下面一行「真实充值暂不可用」；充值进行中套餐也禁用）、历史流水与筛选；按 `currency`/`type` 猜币种。页面结构按原型 v4：`PageHeader`（标准返回箭头，右侧放历史 / 筛选 / 日期图标）、灰色分段切换（Coins / Diamonds，钱包页和历史页共用同一个状态）、余额居中、套餐两列、钻石页主按钮 Exchange 次按钮 Withdraw、流水是带分隔线的扁平行。只改了结构和样式，充值、筛选、日期滚轮的处理函数没动 |
| `client/lib/ledgerTime.ts` | `formatLedgerTime(timestamp, locale)`：流水时间，英语 `Dec 13, 2026 21:04`，阿语 / 土语用本语言月份名；固定公历、0–9 数字、24 小时制；读不出时间时返回「—」 |
| `client/hooks/useMoneyPolicy.ts` | 拉 `/api/money/policy` |
| `client/components/RegionChangePanel.tsx` | `walletDisplayState()`、`formatDebtNotice()`、三语钱包文案 |
| `client/original/SupportingPages.tsx` | `OriginalWithdraw` / `OriginalExchange`：空功能页，共用 `EmptyFeature`（`PageHeader` 加居中的「No data available」和一行说明） |
| `client/app/state/useWalletAndApplication.ts` | 钱包相关前端状态 |
| `client/components/rechargeCopy.ts` | 充值提示的三语文案；`rechargeFailureText` 把接口错误码和浏览器网络错误换成用户能看懂的话，原始文本不上屏 |
| `client/app/useAppState.ts` 的 `handleRecharge` | 充值流程；用 `rechargeInFlight` 这个 ref 防重入（同一帧里点两下只发一次 `/api/recharge/create`）。后端的 `/api/recharge/create` 没有幂等键，防重只在前端 |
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
| GET | `/api/wallet/balance` | 余额 + 欠款 + 冻结 | 登录 | — |
| GET | `/api/wallet/transactions` | 本人流水（隐藏 `ORDER_HOLD` 等内部项） | 登录 | — |
| POST | `/api/wallet/withdraw-requests` | 提现申请 | 登录 | 提交时冻结，见[人工登记](manual-payout.md) |
| POST | `/api/admin/recharge/manual` | 人工通过/拒绝挂起充值 | `RECHARGE_MANUAL` | 409 `DELETION_FUNDS_FROZEN`、400 `RECHARGE_ORDER_STATE_INVALID` |
| POST | `/api/recharge/chargeback` | 拒付：先追偿，缺口记欠款 | `RECHARGE_MANUAL` | 404 `RECHARGE_SUCCESS_ORDER_NOT_FOUND`、409 `DELETION_FUNDS_FROZEN` |
| POST | `/api/admin/finance/store-refunds` | [商店全额退款追偿](../../refund-recovery.md)（须 fullRefund=true） | `FINANCE_RECON` | 422 `STORE_REFUND_INVALID`、404 `STORE_REFUND_ORDER_NOT_FOUND`、409 `STORE_REFUND_*` |
| GET | `/api/admin/finance/reconciliation` | 对账 | `FINANCE_RECON` | — |
| POST | `/api/admin/operations/users/:id/wallet-adjust` | 调金币/钻石 | `RECHARGE_MANUAL` | 409 `DELETION_FUNDS_FROZEN`、400 `ADMIN_WALLET_DELTA_INVALID`、400 `WALLET_ADJUST_FAILED` |
| POST | `/api/admin/operations/users/:id/voucher` | 发代金券（先还欠款） | `RECHARGE_MANUAL` | 400 `ADMIN_VOUCHER_COINS_INVALID` |
| GET | `/api/admin/operations/withdrawals` | 提现列表（按区） | `FINANCE_RECON` | — |
| POST | `/api/admin/operations/withdrawals/:id/review` | 审核提现，通过时保留冻结，见[人工登记](manual-payout.md) | `FINANCE_RECON` | 400 `WITHDRAWAL_NOT_PENDING`、400 `WALLET_INSUFFICIENT_DIAMONDS` |

路由文件：`backend/routes/finance.ts`、`backend/routes/adminOperations.ts`、`backend/routes/adminAccess.ts`。

## 数据结构

- Wallet 使用 balance、availableCoins、recoverableDebt、frozenCoins。WalletTransaction 记录币种、金额和变动后余额。RechargeOrder 保留报价快照。
- `shared/money.ts`：`MoneyPolicySnapshot`、`RechargeQuote`、`PublicMoneyPolicy`。
- `backend/domain/types.ts`：`PersistedState.wallets`、`diamondWallets`、`walletTransactions`、`rechargeOrders`、`dailyRechargeLimits`、`withdrawalRequests`。
- Prisma（`prisma/schema.prisma`）：`RechargeOrder`、`Wallet`、`WalletTransaction`、`DiamondWallet`、`DailyRechargeLimit`、`WithdrawalRequest`、`PaymentIdempotency`；枚举 `WalletTransactionType` 等。
- 迁移目录：`prisma/migrations/20261128101326_initial_v11`、`20261211002000_current_json_compatibility`、`20261212053000_regions_and_account_deletion`。

## 关键流程与规则在代码里的位置

| 规则 | 位置 |
| --- | --- |
| 统一扣款和还款 | `backend/domain/assetLedger.ts` |
| 充值入账 | recordRecharge |
| 后台调账 | recordAdminAdjust |
| 调钻石（正写 `INCOME`、负写 `WITHDRAW`） | `backend/server.ts`：`adjustDiamondDelta` |
| 封禁/风控/注销拦截 | `backend/server.ts`：`getBanError`（`RISK_HOLD` 只拦充值/提现） |
| 汇率配置与校验 | `backend/policy/moneyConfig.ts`：`makeMoneyConfig`、`quoteRecharge`、`buildRechargePackages`、`validatePackages` |
| 提现报价 | `backend/policy/money.ts`：`computeWithdraw` |
| 收据校验（商店校验器恒拒） | `backend/payments/verifier.ts`：`SandboxVerifier`、`AppStoreVerifier`、`PlayBillingVerifier`、`verifyPaymentIdempotent` |
| 人工打款占位 | `backend/payments/payout.ts`：`ManualPayoutChannel`、`manualPayoutMarkPaid` |
| [商店全额退款追偿](../../refund-recovery.md)（须 fullRefund=true） | `backend/domain/storeRefund.ts`：`recordStoreRefund` |
| 冻结金币统计 | `backend/domain/orderFunding.ts`：`frozenCoinsFor` |
| 运营转区 | `backend/domain/regionTransfer.ts` |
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
