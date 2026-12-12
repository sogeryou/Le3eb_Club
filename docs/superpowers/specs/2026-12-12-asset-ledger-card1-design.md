# 退款追偿与资产账本 — 卡 1（资产账本）详细设计说明

> **文档状态**：设计审阅稿（待 Claude 评审 & `@sogeryou` CODEOWNERS 确认）
> **分支**：`sogeryou/asset-ledger-card1`（基于 `origin/main` @ `b219c1e`，已合入 PR #47 `v13` 与 PR #46 `v14`）
> **严格约束**：本轮**不修改** `prisma/schema.prisma`、`backend/state/jsonState.ts` 数据版本、任何业务代码或测试代码；本轮仅输出本设计文档与完整测试用例文档（`docs/testing/asset-ledger/card1-test-cases.md`）。实际落库迁移将在设计审阅通过后按 `v14 -> v15` 推进。

---

## 1. 目标、原则与范围边界

### 1.1 核心目标
落实主人要求：**「每一枚金币从充值、消费、送礼、奖励到提现和退款都能顺着流水查到」**，构建具备金融级可核对能力的资产账本底座：

1. **全变动 append-only 不可变流水**：覆盖充值、消费（冻结/释放/结算）、赠送/送礼、活动/代金券奖励、退款/拒付、提现、后台调账、改区清空、注销放弃全部资产变动；严禁 UPDATE/DELETE 任何历史分录。
2. **强数学不变量**：任何时刻、任何用户，`各科目余额 === 该科目所有已过账流水 delta 加总`，并严格守恒至兼容字段 `purchasedCoins` / `giftedCoins` / `purchasedDebt` / `frozenCoins` / `diamonds`。
3. **端到端资金流向追溯**：引入 `AssetLot`（资金批次）+ `AssetAllocationEdge`（流向边）+ `DebtObligation`（待追偿欠额单），按确定性规则追踪每一枚金币的来源与去向；退款时精准定位原充值以及用该笔充值资金产生的消费订单、送礼、关联活动奖励、衍生陪玩钻石与提现。
4. **负余额与「待追偿」欠额闭环**：允许已购余额为负，欠额独立记入「待追偿」（`recoverableDebt`）账户；欠额期间延续 PR #47 规则禁止消费与改区；后续新充值优先自动逐币抵扣欠额并产出明确抵扣流水。
5. **平滑兼容与可迁移**：无缝衔接 PR #47（`v13` 分桶与欠额禁消费）与 PR #46（`v14` 账号注销与 `store-refunds`），并给出 `v14 -> v15` JSON 与 PostgreSQL 严格镜像的完整迁移草案。

### 1.2 卡 1 与后续卡片的范围边界

| 维度 | 卡 1（本设计范围） | 后续卡片（明确排除在卡 1 外） |
| --- | --- | --- |
| 资产账本与不变量 | 不可变分录、7 科目余额核算、幂等与单事务回滚 | 多进程分布式锁 / PG 主写切换 |
| 资金追溯 | Lot/Edge 正反向图谱、退款暴露面全链路查询 | 自动扣回已结算陪玩钻石（避免无审核误伤善意陪玩） |
| 欠额追偿 | 待追偿欠额账户、充值自动抵扣、欠额列表与明细查询 | 同设备/关联账号自动封禁、黑产风险评分模型 |
| 退款入口 | 升级现有 `chargeback` 入账模型；兼容 PR #46 `store-refunds` | 接入真实 Apple App Store Server Notifications V2 / Google Play Voided Purchases Webhook |
| 提现与送礼/奖励 | 账本层一等公民模型、Lot/Edge 规范、现有 `voucher` / 提现审批接入 | 开放真实用户端法币打款渠道、完整送礼前端与活动运营配置系统 |

---

## 2. 现状盘点（基于最新 `origin/main` @ `b219c1e`，含 PR #47 `v13` 与 PR #46 `v14`）

### 2.1 现有资产字段与派生方式

| 实体 / 接口 | 位置 | 现状字段与行为 | 存在的问题 |
| --- | --- | --- | --- |
| `Wallet` | `shared/types.ts:217-227` | 持久化仅存 `userId`、`balance`（总金币）、`giftedBalance?`（赠送子桶，≥0）、`lastUpdated` | `purchasedBalance`、`purchasedDebt`、`spendingBlockedByDebt`、`frozenCoins` 仅在 API 响应中实时派生（`backend/routes/finance.ts:168-176`），未形成独立账本科目 |
| `DiamondWallet` | `backend/domain/types.ts:107` | `{ userId, balance, lastUpdated }` | 无冻结钻石字段（提现待审核期间未冻结钻石，仅审批通过时一次性扣减） |
| `WalletTransaction` | `shared/types.ts:201-215` | 混合存放金币和钻石流水；`type` 含 11 种（PR #46 增至 13 种：`+ACCOUNT_FORFEIT`, `+STORE_REFUND`） | 大部分写路径**未写 `currency`**，前端靠 `tx.currency === 'DIAMOND' \|\| tx.type === 'INCOME' \|\| tx.type === 'WITHDRAW'` 猜测币种（`client/original/WalletView.tsx:66`）；无 `seq`、无幂等键、无批次关联 |
| `coinBuckets` | `backend/domain/coinBuckets.ts:16-51` | `purchased = balance - gifted`；`purchasedDebt = purchased < 0 ? -purchased : 0`；消费先扣 `gifted` 再扣 `purchased` | 仅做桶级别拆分，无法知道具体花了哪一笔充值或哪一笔奖励 |

### 2.2 全量资产变更入口盘点与关键缺陷

| 业务场景 | 代码入口 | 当前实现方式 | 暴露的核心问题（卡 1 必须根治） |
| --- | --- | --- | --- |
| **1. 充值入账** | `backend/routes/finance.ts:145,248` → `backend/server.ts:293-313` (`addCoins`) | 增加 `purchased`，unshift `RECHARGE` 流水并调用 `persistState()` | ① 外层修改 `order.status` 与 `dailyRechargeLimits` 后再次 `persistState()`，**非单一原子边界**；② 未写 `currency`；③ 不区分「净增余额」与「抵扣待追偿欠额」，无欠额抵扣流水；④ 未生成资金批次（Lot） |
| **2. 订单冻结/释放/结算** | `backend/domain/orderFunding.ts:24-180` (`reserve`/`cancel`/`complete`) | `reserve` 扣可用余额写 `ORDER_HOLD(-totalPrice)`；`cancel` 退回原桶写 `ORDER_RELEASE(+totalPrice)`；`complete` 在 `HELD` 时不改可用余额，却再写一条 `ORDER_PAY(-totalPrice, balanceSource:'frozen')` 并在 `diamondWallets` 加钻写 `INCOME` | **① 致命不变量破坏**：`ORDER_HOLD(-100)` 与 `ORDER_PAY(-100)` 同时存在于 `walletTransactions`，直接求和会**双倍扣减 100**，导致当前无法成立 `余额 === 流水加总`；② `INCOME` 缺少 `currency:'DIAMOND'`；③ 买家金币与陪玩钻石之间无批次关联边 |
| **3. 拒付/退款扣款** | `backend/routes/finance.ts:260-322` (`POST /api/recharge/chargeback`) | 直接减 `purchased`（允许为负），写 `REFUND(-order.coins)`、`auditLogs`、`NEGATIVE_BALANCE` 风险事件 | ① 未写 `currency:'COIN'`；② 仅存 `referenceId: order.id`，**无法查到该笔充值资金流向了哪些订单/送礼/奖励/提现**；③ 欠额仅靠 `purchased < 0` 隐式表达，无独立欠额单与抵扣追踪 |
| **4. 商店已执行退款（PR #46）** | `backend/domain/storeRefund.ts`、`POST /api/admin/finance/store-refunds` | 幂等登记 `storeRefundEvents[]`，写 `STORE_REFUND(currency:'COIN', balanceEffect:'NONE', amount:-order.coins)`，**不移动可用余额** | 需在卡 1 账本中显式排除 `balanceEffect:'NONE'` 的求和影响，并补齐顺着该退款查下游资金流向的能力 |
| **5. 后台调账 & 代金券** | `backend/routes/adminOperations.ts:108-153` → `adjustCoinsDelta` / `adjustDiamondDelta` (`backend/server.ts:346-391`) | 调金币写 `ADMIN_ADJUST`（默认 `GIFTED` 桶）；代金券写 `ADMIN_ADJUST`；调钻石直接复用 `INCOME`（+）或 `WITHDRAW`（-） | ① 后台调钻与订单收入/提现混用类型，污染对账；② 代金券未归类为奖励；③ `wallet-adjust` 同请求内调金币和钻石分两次 `persistState()`，**无联合回滚**；④ 扣减校验仅看总余额 `before.balance + delta < 0`，在已购为负+赠送为正时语义模糊；⑤ `bucket=PURCHASED` 正向补发无自动抵扣欠额流水 |
| **6. 提现审批** | `backend/routes/adminOperations.ts:202-225`；用户端 `finance.ts:197-199` 503 关闭 | 审批 `APPROVE` 时调用 `adjustDiamondDelta(-diamondAmount)`，随后外层改状态并再次 `persistState()` | ① 非单次原子持久化；② 审批通过未关联上游赚取钻石的订单/送礼 Lot，无法反向追溯至原充值 |
| **7. 改区清空** | `backend/domain/regionTransfer.ts:80-91` | 单事务清 `giftedCoins` 和放弃的 `diamonds`，写 `REGION_CLEAR`（含 `currency`） | 未关闭对应的赠送 `AssetLot` 和 `DiamondLot` |
| **8. 账号注销放弃（PR #46）** | `backend/domain/accountDeletion.ts:148-160` | 到期执行写 `ACCOUNT_FORFEIT`（含 `currency`），直接置 `wallet.balance = 0`、`giftedBalance = 0` | **重大风险**：若未拦截欠额账户申请/执行注销，直接置 0 会**静默核销欠额**，破坏不可变账本与追偿规则；且未关闭对应 Lot |
| **9. 绕过流水的直接余额写入** | `backend/server.ts:259-261` (`ensureDemoBusinessUser`)；`backend/server.ts:187-188` (`pruneProductionSeedAccounts`)；`backend/routes/auth.ts:87,210`；`welcomeAuth.ts:160`；`scripts/seed-local.ts:38-39` | `ensureDemoBusinessUser` 直接赋 `wallets.user_1.balance = 120` **不写流水**；其余初始化为 `0` | **直接打破 `余额 === 流水加总`**！所有非零余额初始化（含 demo seed）都必须走账本入账 |
| **10. 送礼与活动奖励** | `shared/types.ts:204` (`GIFT_PAY`)、`backend/routes/ops.ts:254`、`adminReports.ts:132` | 仅存在枚举占位与报表统计，尚无正式后端写路由 | 卡 1 必须在账本与 Lot/Edge 层预置完整的 `GIFT_SEND`/`GIFT_INCOME` 与 `REWARD_GRANT`/`REWARD_CLAWBACK` 规范，避免未来接入时返工 |

---

## 3. 核心账本架构设计

### 3.1 单一写入门面（Single Ledger Gateway）与同步原子边界

沿用本仓库在 `orderFunding.ts` 和 `regionTransfer.ts` 验证成熟的**同步原子提交 + 失败内存全量回滚**模式（适配当前单进程 JSON 权威存储，并天然映射到未来 PostgreSQL `SERIALIZABLE` 事务）：

1. **禁止散落写余额**：未来实现中，`ctx.wallets`、`ctx.diamondWallets`、`ctx.assetLedgerEntries`、`ctx.assetLots`、`ctx.assetAllocationEdges`、`ctx.debtObligations` 只能通过 `AssetLedgerService` 变更。
2. **绝不在财务提交边界内 `await`**：所有外部校验（如支付收据校验 `verifyPaymentIdempotent`）必须在进入 `ledger.commit()` 之前完成。
3. **全量快照与回滚**：一次业务操作分配唯一的 `txGroupId`，在提交边界内按「校验不变量 → 分配 `seq` → 追加不可变分录与边 → 更新余额投影与业务单状态 → 写审计日志 → 单次 `persistState()`」执行；若 `persistState()` 抛出任何异常，恢复所有变更的钱包、业务单引用，并截断本次追加的数组尾部，保证内存与磁盘 100% 一致。

### 3.2 七科目正交账户模型与强不变量

为彻底根治 `ORDER_HOLD` 与 `ORDER_PAY` 双重扣减问题，并把「待追偿」欠额独立成账，每个用户 `userId` 在账本中维护 **7 个正交的非负整数科目**（全部满足 `Number.isSafeInteger(v) && v >= 0`，禁止小数）：

| 科目代码 (`LedgerAccount`) | 钱包投影字段 | 业务含义 | 合法范围 |
| --- | --- | --- | --- |
| `PURCHASED_AVAILABLE` | `wallet.purchasedAvailable` | 可用已购金币（未冻结、未抵扣） | `>= 0` |
| `GIFTED_AVAILABLE` | `wallet.giftedBalance` | 可用赠送/活动奖励金币（未冻结） | `>= 0` |
| `COIN_FROZEN_PURCHASED` | `wallet.frozenPurchased` | 订单冻结中的已购金币 | `>= 0` |
| `COIN_FROZEN_GIFTED` | `wallet.frozenGifted` | 订单冻结中的赠送金币 | `>= 0` |
| `RECOVERABLE_DEBT` | `wallet.recoverableDebt` | **待追偿欠额**（已购金币退款超额欠平台的正数金额） | `>= 0` |
| `DIAMOND_AVAILABLE` | `diamondWallet.balance` | 可用钻石余额 | `>= 0` |
| `DIAMOND_FROZEN` | `diamondWallet.frozenBalance` | 提现处理中冻结钻石（当前流程为 0，预留给异步打款） | `>= 0` |

#### 3.2.1 七条不可违背的强不变量（Invariants）

1. **INV-1（科目余额 === 流水加总）**：对任意用户 $u$ 与任意科目 $a \in \text{LedgerAccount}$：
   $$\text{StoredBalance}(u, a) \equiv \sum_{\substack{e \in \text{assetLedgerEntries}(u) \\ e.\text{balanceEffect} = \text{'POSTED'}}} (e.\text{deltas}[a] \ ?? \ 0)$$
2. **INV-2（可用已购与待追偿互斥不变量）**：任意已提交状态必满足：
   $$\text{purchasedAvailable}(u) = 0 \ \lor \ \text{recoverableDebt}(u) = 0$$
   （原因：任何正向已购入账或冻结已购释放，必须优先在同一 `txGroupId` 内自动抵扣 `RECOVERABLE_DEBT` 至 `0` 后，剩余部分才能留存在 `PURCHASED_AVAILABLE`。）
3. **INV-3（兼容字段精确恒等式 — 100% 兼容 PR #47）**：
   - `purchasedCoins = purchasedAvailable - recoverableDebt`（可为负！）
   - `giftedCoins = giftedAvailable`（恒 $\ge 0$）
   - `purchasedDebt = recoverableDebt`（恒 $\ge 0$，且 `purchasedCoins < 0 ? -purchasedCoins : 0 === recoverableDebt` 由 INV-2 数学保证）
   - `spendingBlockedByDebt = recoverableDebt > 0`（等价于 `purchasedCoins < 0`）
   - `wallet.balance = purchasedCoins + giftedCoins = purchasedAvailable - recoverableDebt + giftedAvailable`
   - `frozenCoins = frozenPurchased + frozenGifted`
   - `diamonds = diamondAvailable`
4. **INV-4（冻结与在途订单一致）**：
   - `frozenPurchased(u) === SUM(HELD orders of u: coinSplit.purchased)`
   - `frozenGifted(u) === SUM(HELD orders of u: coinSplit.gifted)`
   - `frozenCoins(u) === SUM(HELD orders of u: totalPrice)`
5. **INV-5（Lot 资金批次守恒）**：对每一个 `AssetLot` $L$：
   $$L.\text{remainingAmount} + L.\text{heldAmount} + \sum_{\text{settled/reclaimed/repaid/cleared/forfeited/deducted}} \text{edge.amount} \equiv L.\text{initialAmount}$$
   且所有用户的可用批次之和严格等于对应可用科目余额：
   - $\sum_{L \in \text{PURCHASED}(u)} L.\text{remainingAmount} \equiv \text{purchasedAvailable}(u)$
   - $\sum_{L \in \text{GIFTED}(u)} L.\text{remainingAmount} \equiv \text{giftedAvailable}(u)$
   - $\sum_{L \in \text{DIAMOND}(u)} L.\text{remainingAmount} \equiv \text{diamondAvailable}(u)$
6. **INV-6（待追偿欠额单守恒）**：对每笔 `DebtObligation` $D$：
   $$D.\text{remainingAmount} \equiv D.\text{principalAmount} - \sum_{\substack{g \in \text{DEBT\_REPAY} \\ g.\text{targetId} = D.\text{debtId}}} g.\text{amount} \ge 0$$
   且对任意用户 $u$：$\sum_{D \in \text{Debts}(u)} D.\text{remainingAmount} \equiv \text{recoverableDebt}(u)$。
7. **INV-7（Append-Only 不可变性与链完整性）**：
   - `assetLedgerEntries` 与 `assetAllocationEdges` **只能尾部追加**，绝不允许修改或删除已落盘记录；
   - 全局 `seq` 严格递增（`1, 2, 3, ...` 无空洞、无重排）；
   - 每条 `AssetLedgerEntry` 携带 `prevHash` 与 `entryHash = SHA256(canonical(prevHash, seq, entryId, txGroupId, userId, category, balanceEffect, deltas, referenceType, referenceId, idempotencyKey, timestamp))`，与现有 `auditLogs` 保持一致的防篡改链。

### 3.3 全资产变动类型与分录规则表

下表定义全部 19 种规范 `LedgerCategory`（覆盖充值、消费、赠送、退款、奖励、提现及平台治理操作），确保**每一笔变动都有确定科目分录、确定 Lot/Edge 行为和向后兼容的 `WalletTransaction` 映射**：

| 业务大类 | `LedgerCategory` | `balanceEffect` | 科目 `deltas`（单位：整数币/钻） | Lot / Edge 动作 | 兼容旧 `WalletTransaction.type` |
| --- | --- | --- | --- | --- | --- |
| **充值** | `RECHARGE` | `POSTED` | `PURCHASED_AVAILABLE: +C` | 创建 `AssetLot(COIN, PURCHASED, initial=C)` | `RECHARGE` |
| **欠额抵扣** | `DEBT_REPAY` | `POSTED` | `PURCHASED_AVAILABLE: -R`, `RECOVERABLE_DEBT: -R` | 源 `Lot` 按 FIFO 生成 `DEBT_REPAY` 边指向 `DebtObligation` | `DEBT_REPAY`（新增展示） |
| **消费-冻结** | `ORDER_HOLD` | `POSTED` | `GIFTED_AVAILABLE: -g`, `COIN_FROZEN_GIFTED: +g`, `PURCHASED_AVAILABLE: -p`, `COIN_FROZEN_PURCHASED: +p` | 先赠后购+同桶 FIFO 生成 `HOLD` 边（`remaining -= amt`, `held += amt`） | `ORDER_HOLD` |
| **消费-释放** | `ORDER_RELEASE` | `POSTED` | `COIN_FROZEN_GIFTED: -g`, `GIFTED_AVAILABLE: +g`, `COIN_FROZEN_PURCHASED: -p`, `PURCHASED_AVAILABLE: +p` | 按原 `HOLD` 边精准退回原 `fromLotId`（写 `HOLD_RELEASE` 边）；若当前有欠额则同事务追加 `DEBT_REPAY` | `ORDER_RELEASE` |
| **消费-完单** | `ORDER_PAY` | `POSTED` | 正常冻结单：`COIN_FROZEN_GIFTED: -g`, `COIN_FROZEN_PURCHASED: -p`（**不再扣可用余额！**）；无冻结历史单直接扣可用 | 将订单 `HOLD` 边确认为 `SPEND_ORDER` 边（`held -= amt`） | `ORDER_PAY` |
| **消费-陪玩入钻** | `ORDER_INCOME` | `POSTED` | `DIAMOND_AVAILABLE: +D`（陪玩账户） | 创建陪玩 `AssetLot(DIAMOND, initial=D)`；写入买家 Coin Lot → 陪玩 Diamond Lot 的 `MINT_DIAMOND` 边 | `INCOME` |
| **送礼-支出** | `GIFT_SEND` | `POSTED` | `GIFTED_AVAILABLE: -g`, `PURCHASED_AVAILABLE: -p` | 先赠后购+同桶 FIFO 写入 `SPEND_GIFT` 边 | `GIFT_PAY` |
| **送礼-收钻** | `GIFT_INCOME` | `POSTED` | `DIAMOND_AVAILABLE: +D`（收礼人账户） | 创建收礼人 `AssetLot(DIAMOND, initial=D)`；写入 `MINT_DIAMOND` 边 | `INCOME` |
| **奖励-发放** | `REWARD_GRANT` | `POSTED` | `GIFTED_AVAILABLE: +G` | 创建 `AssetLot(COIN, GIFTED)`；若由某充值活动触发，追加 `REWARD_LINK(rechargeLot -> rewardLot)` 边 | `REWARD_GRANT`（代金券/活动） |
| **奖励-追回** | `REWARD_CLAWBACK` | `POSTED` | `GIFTED_AVAILABLE: -k`（仅扣剩余赠币，不产生已购欠额） | 对目标奖励 Lot 写入 `REWARD_CLAWBACK` 边 | `ADMIN_ADJUST` |
| **退款-扣回/记欠** | `REFUND_CLAWBACK` | `POSTED` | `PURCHASED_AVAILABLE: -a`, `RECOVERABLE_DEBT: +d`（其中 $a+d = C$） | 优先收回原 `lot_R` 剩余额（`REFUND_RECLAIM`），不足则按 FIFO 收回其他可用已购 Lot，仍不足则创建 `DebtObligation(principal=d)`，并落盘 `REFUND_EXPOSURE` 追溯边 | `REFUND` |
| **退款-商店登记（PR #46）** | `STORE_REFUND_NOTICE` | `NONE` | `{}`（**不动任何余额**） | 关联 `rechargeOrder.id` / `lot_R` 供追溯查询，不扣余额、不建欠额 | `STORE_REFUND` |
| **提现-申请冻结** | `WITHDRAW_HOLD` | `POSTED` | `DIAMOND_AVAILABLE: -W`, `DIAMOND_FROZEN: +W` | 对陪玩 `DiamondLot` 按 FIFO 写 `WITHDRAW_HOLD` 边 | `WITHDRAW`（预留） |
| **提现-驳回释放** | `WITHDRAW_RELEASE` | `POSTED` | `DIAMOND_FROZEN: -W`, `DIAMOND_AVAILABLE: +W` | 精准归还原 `DiamondLot`（写 `WITHDRAW_RELEASE` 边） | `WITHDRAW_RELEASE`（预留） |
| **提现-审核出款** | `WITHDRAW_SETTLE` | `POSTED` | 冻结单：`DIAMOND_FROZEN: -W`；现行无预冻结审批单：`DIAMOND_AVAILABLE: -W` | 写 `WITHDRAW_SETTLE` 边指向 `withdrawalRequest.id` | `WITHDRAW` |
| **后台调账** | `ADMIN_ADJUST` | `POSTED` | 金币增/减或钻石增/减（严格区分币种与桶；若 `PURCHASED` 正向补发且存在欠额，同事务自动追加 `DEBT_REPAY`） | 正向建 Lot（`ADMIN_PURCHASED` / `ADMIN_GIFTED` / `ADMIN_DIAMOND`）；负向按桶+FIFO 写 `ADMIN_DEDUCT` 边 | `ADMIN_ADJUST` |
| **改区清空** | `REGION_CLEAR` | `POSTED` | `GIFTED_AVAILABLE: -g` 及/或 `DIAMOND_AVAILABLE: -d` | 关闭全部剩余 `GIFTED` / `DIAMOND` Lot（写 `REGION_CLEAR` 边） | `REGION_CLEAR` |
| **注销放弃（PR #46）** | `ACCOUNT_FORFEIT` | `POSTED` | `PURCHASED_AVAILABLE: -p`, `GIFTED_AVAILABLE: -g`, `DIAMOND_AVAILABLE: -d`（前提：`recoverableDebt === 0` 且无冻结） | 关闭全部剩余 Lot（写 `ACCOUNT_FORFEIT` 边） | `ACCOUNT_FORFEIT` |
| **迁移期初** | `OPENING_MIGRATION` | `POSTED` | 按 v14 快照精确写入各非零科目 | 生成期初 `AssetLot` / `HOLD` 边 / `DebtObligation` | 不对 C 端历史页暴露 |

> **关键修复说明**：`ORDER_HOLD`（可用→冻结）与 `ORDER_PAY`（冻结→核销）作用于不同科目，从而既完整记录了订单资金生命周期，又彻底消除了原有 `walletTransactions` 对同一笔订单重复扣除 `totalPrice` 的不变量冲突。

---

## 4. 资金流向追溯模型（Lot / Allocation / Edge）

### 4.1 实体数据结构

```ts
export type LedgerAccount =
  | 'PURCHASED_AVAILABLE'
  | 'GIFTED_AVAILABLE'
  | 'COIN_FROZEN_PURCHASED'
  | 'COIN_FROZEN_GIFTED'
  | 'RECOVERABLE_DEBT'
  | 'DIAMOND_AVAILABLE'
  | 'DIAMOND_FROZEN';

export type LedgerDeltas = Partial<Record<LedgerAccount, number>>; // 仅非零整数

export type AssetLedgerEntry = {
  id: string;                      // led_<uuid>
  seq: number;                     // 全局严格递增整数，从 1 开始
  txGroupId: string;               // 同一原子事务内多条关联分录共享
  idempotencyKey: string;          // 全局唯一幂等键（如 recharge:verify:<orderId>）
  userId: string;
  category: LedgerCategory;
  balanceEffect: 'POSTED' | 'NONE';
  currency: 'COIN' | 'DIAMOND';
  deltas: LedgerDeltas;
  snapshotsAfter: {
    purchasedAvailable: number;
    giftedAvailable: number;
    frozenPurchased: number;
    frozenGifted: number;
    recoverableDebt: number;
    diamondAvailable: number;
    diamondFrozen: number;
    purchasedCoins: number;        // purchasedAvailable - recoverableDebt
    totalCoins: number;            // purchasedCoins + giftedAvailable
  };
  referenceType:
    | 'RECHARGE' | 'ORDER' | 'GIFT' | 'REWARD' | 'REFUND'
    | 'DEBT' | 'WITHDRAWAL' | 'REGION_REQUEST' | 'ACCOUNT_DELETION'
    | 'ADMIN_ACTION' | 'MIGRATION';
  referenceId: string;
  reversalOfEntryId?: string;      // 冲正/撤销时指向原分录
  description: string;
  actorId?: string;                // 触发操作的用户/管理员/system
  timestamp: number;               // epoch ms
  prevHash: string;                // 上一条分录的 entryHash（首条为 'GENESIS'）
  entryHash: string;               // SHA-256 防篡改摘要
};

export type AssetLot = {
  id: string;                      // lot_<uuid>
  seq: number;                     // 全局递增序，用于同毫秒 FIFO 决胜
  userId: string;
  assetType: 'COIN' | 'DIAMOND';
  bucket: 'PURCHASED' | 'GIFTED' | 'DIAMOND';
  sourceType:
    | 'RECHARGE' | 'REWARD_GRANT' | 'VOUCHER'
    | 'ADMIN_PURCHASED' | 'ADMIN_GIFTED' | 'ADMIN_DIAMOND'
    | 'ORDER_INCOME' | 'GIFT_INCOME' | 'OPENING_MIGRATION';
  sourceRefId: string;             // 如 rechargeOrder.id / order.id / giftId / rewardId
  originLedgerEntryId: string;
  initialAmount: number;           // 不可变正整数
  remainingAmount: number;         // 派生缓存，必须满足 INV-5
  heldAmount: number;              // 派生缓存，必须满足 INV-5
  createdAt: number;
  refundedAt?: number;             // 原充值已退款标记（仅 PURCHASED RECHARGE Lot）
};

export type AssetAllocationEdge = {
  id: string;                      // edge_<uuid>
  seq: number;
  txGroupId: string;
  ledgerEntryId: string;
  edgeType:
    | 'HOLD' | 'HOLD_RELEASE' | 'SPEND_ORDER' | 'SPEND_GIFT'
    | 'MINT_DIAMOND' | 'REWARD_LINK'
    | 'WITHDRAW_HOLD' | 'WITHDRAW_RELEASE' | 'WITHDRAW_SETTLE'
    | 'REFUND_RECLAIM' | 'REFUND_EXPOSURE'
    | 'DEBT_REPAY' | 'REWARD_CLAWBACK'
    | 'REGION_CLEAR' | 'ACCOUNT_FORFEIT' | 'ADMIN_DEDUCT';
  fromLotId: string;
  toLotId?: string;                // 跨资产衍生（MINT_DIAMOND）或充值触发奖励（REWARD_LINK）
  targetType:
    | 'ORDER' | 'GIFT' | 'REWARD' | 'WITHDRAWAL' | 'DEBT'
    | 'REFUND' | 'REGION_TRANSFER' | 'ACCOUNT_DELETION' | 'ADMIN_ADJUST';
  targetId: string;
  amount: number;                  // 严格正整数（来源资产单位）
  derivedAmount?: number;          // MINT_DIAMOND 专用：该边对应生成的目标钻石数
  policyId?: string;               // MINT_DIAMOND 专用：结算时的 moneyPolicy.policyId
  createdAt: number;
};

export type DebtObligation = {
  id: string;                      // debt_<uuid>
  userId: string;
  originRefundEntryId: string;
  rechargeOrderId: string;
  originLotId: string;
  principalAmount: number;         // 原始待追偿欠额，不可变 > 0
  repaidAmount: number;            // 派生缓存 === SUM(DEBT_REPAY edges)
  remainingAmount: number;         // principalAmount - repaidAmount >= 0
  status: 'OPEN' | 'PARTIALLY_REPAID' | 'SETTLED';
  createdAt: number;
  settledAt?: number;
};
```

### 4.2 确定性分摊与跨币种流转规则

```mermaid
flowchart LR
  R["充值单 RechargeOrder (100)"] --> LR["CoinLot PURCHASED (100)"]
  R -. "REWARD_LINK (活动返利)" .-> LG["CoinLot GIFTED (20)"]
  LR --> |"HOLD / SPEND_ORDER (70)"| O1["订单 Order #1"]
  LG --> |"HOLD / SPEND_ORDER (20)"| O1
  O1 --> |"MINT_DIAMOND (90钻)"| DC1["陪玩 DiamondLot (90)"]
  DC1 --> |"WITHDRAW_SETTLE (60钻)"| W1["提现单 W1"]
  LR --> |"SPEND_GIFT (20)"| G1["送礼 Gift #1"]
  G1 --> |"MINT_DIAMOND (20钻)"| DC2["收礼人 DiamondLot (20)"]
  LR --> |"REFUND_RECLAIM (10)"| RF["退款单 Refund (100)"]
  RF --> |"缺口 90"| DB["待追偿 DebtObligation (90)"]
  R2["后续充值 #2 (120)"] --> LR2["CoinLot PURCHASED (120)"]
  LR2 --> |"DEBT_REPAY (90)"| DB
  LR2 --> |"剩余可用 (30)"| AV["可用已购余额 (30)"]
```

1. **金币消耗顺序（消费订单 / 送礼 / 后台扣减）**：
   - 先消耗 `bucket === 'GIFTED'`，不足再消耗 `bucket === 'PURCHASED'`（严格延续 PR #47 规则）。
   - 同桶内严格按 **`(createdAt ASC, seq ASC, id ASC)` FIFO** 逐批扣减，生成对应的 `HOLD` / `SPEND_GIFT` 边。
2. **订单取消 / 超时释放归还原位**：
   - 遍历该订单所有 `HOLD` 边，按原 `fromLotId` 与 `amount` 写入配对的 `HOLD_RELEASE` 边，恢复原 Lot 的 `remainingAmount` 并减少 `heldAmount`；**绝不修改原 Lot 的 `createdAt` 和 `seq`**，杜绝用户通过反复下单取消洗掉早期充值批次的 FIFO 顺序。
3. **跨币种衍生分摊（Coin Lot → Order / Gift → Diamond Lot）**：
   - 一笔总价为 $T$ 金币的订单（或送礼），由 $k$ 条来源边（金额分别为 $c_1, c_2, \dots, c_k$，满足 $\sum c_i = T$）构成，结算给陪玩/收礼人共 $D$ 钻石（依据订单锁定快照 `settlementDiamonds`）。
   - 为保证每条 `MINT_DIAMOND` 边的 `derivedAmount` 为**精确非负整数且加总严格等于 $D$**，采用 **最大余额法（Hamilton / Largest Remainder Method，使用 `decimal.js` 28 位精度）**：
     - 计算精确配额 $q_i = D \times c_i / T$，先取整 $d_i = \lfloor q_i \rfloor$；
     - 剩余 $r = D - \sum d_i$ 枚钻石按小数余数 $(q_i - d_i)$ 降序、平局按来源边 `seq ASC` 依次给前 $r$ 条边各 $+1$。
   - 当 `orderDiamondsPerCoin === 1`（当前默认配置）且 $D = T$ 时，每条边精确 1:1 得到 $d_i = c_i$。
4. **陪玩提现分摊**：
   - 提现从陪玩 `DiamondLot` 按 **FIFO `(createdAt ASC, seq ASC, id ASC)`** 扣减，写入 `WITHDRAW_HOLD` / `WITHDRAW_SETTLE` 边。
   - 反向追溯提现或正向追溯退款时，若一个 `DiamondLot` 由多笔 `MINT_DIAMOND` 边注入（注：设计上**每笔订单/送礼收入独立创建一个 `DiamondLot`**，因此 `DiamondLot` 与订单/送礼是 1:1 映射！），可 O(1) 精准反查每笔提现中包含多少枚来自特定充值单的衍生钻石（对于单个 `DiamondLot` 内部分提现，按比例精确标注受影响上限与区间，避免虚报）。
5. **活动奖励关联（`REWARD_LINK`）**：
   - 凡是因某笔充值触发的赠币/首充返利/满充奖励，在创建 `REWARD_GRANT` 赠送 Lot 时同步写入 `REWARD_LINK(fromLotId = rechargeLot.id, toLotId = rewardLot.id, amount = rewardAmount)`；
   - 退款追溯时自动沿着 `REWARD_LINK` 展开该笔充值附带产出的所有奖励及其后续消费、送礼去向。

### 4.3 退款发生时的精确核算与暴露面记录

当充值单 `R`（已成功入账 $C$ 枚已购金币，对应 `originLot = lot_R`）发生正式退款/拒付时：

1. **前置校验与幂等**：
   - 校验 `idempotencyKey = refund:clawback:<channel>:<eventId>` 或 `refund:clawback:<rechargeOrderId>`；重复请求返回原结果（200）；同键不同参数返回 `409`。
   - 校验该 `rechargeOrder` 未曾执行过 `REFUND_CLAWBACK`（单笔全额充值最多追偿扣账一次）。
   - 兼容 PR #46：若 `user.deletion` 存在（处于注销冷却期或已墓碑化），按 PR #46 冻结语义拒绝直接改动可用余额（返回 `409 DELETION_FUNDS_FROZEN`），由 `store-refunds`（`balanceEffect: 'NONE'`）记录并仍可查询追溯报告。
2. **可用余额扣回与待追偿欠额计算**：
   - 设用户当前 `purchasedAvailable = P`（由 INV-2，若已有旧欠额则 `P === 0`）：
     - 实际从可用已购池扣回：`reclaimed = Math.min(P, C)`；
     - 新增待追偿欠额：`newDebt = C - reclaimed`（$\ge 0$）。
   - 扣回 `reclaimed` 的 Lot 顺序：
     1. 优先扣减 `lot_R` 自身剩余 `remainingAmount`（写入 `REFUND_RECLAIM` 边）；
     2. 若 `lot_R.remainingAmount < reclaimed`，按 FIFO 扣减该用户其他 `PURCHASED` Lot 剩余额（写入 `REFUND_RECLAIM` 边，表示以用户后续/其他已购余额抵销本次退款债务）。
   - 若 `newDebt > 0`：创建 `DebtObligation(principalAmount = newDebt, remainingAmount = newDebt, status = 'OPEN')`，并写入 `NEGATIVE_BALANCE` 高危风控事件。
3. **主分录与暴露面固化**：
   - 写入一条 `REFUND_CLAWBACK` 分录：`deltas: { ...(reclaimed > 0 ? { PURCHASED_AVAILABLE: -reclaimed } : {}), ...(newDebt > 0 ? { RECOVERABLE_DEBT: +newDebt } : {}) }`。
   - 标记 `lot_R.refundedAt = now`，并依据 `lot_R` 的出边汇总出不可变的暴露面快照（直接关联 `HELD` 订单、已完成订单、送礼、关联活动奖励及对应陪玩/提现单），供后台秒级展示。

---

## 5. 负余额、「待追偿」欠额与充值自动抵扣规则

### 5.1 完整状态机与边界样例

#### 样例 1：分批充值抵扣欠额（部分抵扣 → 恰好清零 / 超额结余）
假设用户初始余额为 0：
1. **T1 充值 `R1`（100 金币）**：
   - 分录 #1 `RECHARGE`：`PURCHASED_AVAILABLE: +100`；建 `lot_R1(100)`。
   - 状态：`purchasedAvailable=100, recoverableDebt=0, purchasedCoins=100`。
2. **T2 活动奖励 `RW1`（30 赠送金币）**：
   - 分录 #2 `REWARD_GRANT`：`GIFTED_AVAILABLE: +30`；建 `lot_G1(30)`。
   - 状态：`purchasedCoins=100, giftedCoins=30, total=130`。
3. **T3 下单并完单 `O1`（110 金币，陪玩 `C1`）**：
   - 分录 #3 `ORDER_HOLD`：`GIFTED_AVAILABLE: -30, COIN_FROZEN_GIFTED: +30, PURCHASED_AVAILABLE: -80, COIN_FROZEN_PURCHASED: +80`。
   - 分录 #4 `ORDER_PAY`：`COIN_FROZEN_GIFTED: -30, COIN_FROZEN_PURCHASED: -80`；分录 #5 `ORDER_INCOME(C1)`：`DIAMOND_AVAILABLE: +110`。
   - 状态：`purchasedAvailable=20, giftedAvailable=0, recoverableDebt=0, purchasedCoins=20`；`lot_R1` 剩 `20`。
4. **T4 运营再发代金券 `V1`（20 赠送金币）**：
   - 分录 #6 `REWARD_GRANT`：`GIFTED_AVAILABLE: +20`。
   - 状态：`purchasedAvailable=20, giftedAvailable=20, total=40`。
5. **T5 `R1` 发生全额退款（100 金币）**：
   - `reclaimed = min(20, 100) = 20`，`newDebt = 80`。
   - 分录 #7 `REFUND_CLAWBACK`：`PURCHASED_AVAILABLE: -20, RECOVERABLE_DEBT: +80`；建 `debt_1(principal=80, remaining=80, status='OPEN')`。
   - 状态：`purchasedAvailable=0, recoverableDebt=80, giftedAvailable=20`；对外兼容：`purchasedCoins=-80, purchasedDebt=80, wallet.balance=-60, spendingBlockedByDebt=true`。
   - 此时用户尝试消费 10 金币（即使有 20 赠币）→ **返回 `409 WALLET_PURCHASED_DEBT_BLOCKED`**；申请改区审批 → **`409 REGION_BALANCE_INVALID`**；申请账号注销 → **`409 DELETION_BLOCKED_BY_DEBT`**。
6. **T6 用户再充值 `R2`（50 金币，不足以还清 80 欠额）**：
   - 同 `txGroupId` 内连续写入两条分录：
     - 分录 #8 `RECHARGE`：`PURCHASED_AVAILABLE: +50`；建 `lot_R2(50)`。
     - 分录 #9 `DEBT_REPAY`：`PURCHASED_AVAILABLE: -50, RECOVERABLE_DEBT: -50`；写 `DEBT_REPAY` 边 `lot_R2 -> debt_1 (50)`；`debt_1.remaining = 30, status = 'PARTIALLY_REPAID'`，`lot_R2.remaining = 0`。
   - 状态：`purchasedAvailable=0, recoverableDebt=30, giftedAvailable=20, purchasedCoins=-30, spendingBlockedByDebt=true`（仍禁止消费）。
7. **T7 用户再充值 `R3`（50 金币，超过剩余 30 欠额）**：
   - 同 `txGroupId` 内连续写入两条分录：
     - 分录 #10 `RECHARGE`：`PURCHASED_AVAILABLE: +50`；建 `lot_R3(50)`。
     - 分录 #11 `DEBT_REPAY`：`PURCHASED_AVAILABLE: -30, RECOVERABLE_DEBT: -30`；写 `DEBT_REPAY` 边 `lot_R3 -> debt_1 (30)`；`debt_1.remaining = 0, status = 'SETTLED'`，`lot_R3.remaining = 20`。
   - 状态：`purchasedAvailable=20, recoverableDebt=0, giftedAvailable=20, purchasedCoins=+20, wallet.balance=40, spendingBlockedByDebt=false`（自动解除消费与改区限制，后续消费继续先花 20 赠币、再花 `lot_R3` 的 20 已购币！）。

#### 样例 2：所有关键边界条件处理规范

| 边界场景 | 处理规则 | 不变量保障 |
| --- | --- | --- |
| **欠额恰好还清**（欠 30，充 30） | `RECHARGE(+30)` + `DEBT_REPAY(-30)`，`debt.status = 'SETTLED'`，`purchasedAvailable = 0, recoverableDebt = 0, spendingBlockedByDebt = false` | INV-1/2/6 全满足 |
| **多笔欠额并存**（`debt_1=50`, `debt_2=40`，充 60） | 按 `DebtObligation(createdAt ASC, id ASC)` FIFO 逐笔抵扣：`debt_1` 还 50 结清，`debt_2` 还 10 剩 30；同 `txGroupId` 下写入两条 `DEBT_REPAY` 边（对应 `debt_1` 与 `debt_2`） | 逐笔逐币精准归属 |
| **欠额期间收到赠送/活动奖励/代金券** | 仅入 `GIFTED_AVAILABLE`，**绝不抵扣** `RECOVERABLE_DEBT`，且不解除 `spendingBlockedByDebt` | 严守 PR #47 不挪用赠币还债原则 |
| **欠额期间存在在途 `HELD` 订单** | 退款时不强拆进行中订单；若订单后续**取消释放**，退回的 `frozenPurchased` 回到 `PURCHASED_AVAILABLE` 后，同 `txGroupId` **自动触发 `DEBT_REPAY`** 优先还欠额；退回的 `frozenGifted` 回到 `GIFTED_AVAILABLE` 不还债 | 永不打破互斥不变量 INV-2 |
| **运营人工补发 `ADMIN_ADJUST(bucket=PURCHASED)`** | 仅用于修正漏记的真实充值；入账后若存在 `RECOVERABLE_DEBT > 0`，同事务自动触发 `DEBT_REPAY` | 维持 INV-2，防止同时有可用已购与欠额 |
| **欠额期间运营人工扣减金币** | `wallet-adjust` 负向扣金币在 `recoverableDebt > 0` 时，仅允许从 `GIFTED_AVAILABLE` 扣减且不得超过 `giftedAvailable`；禁止通过调账抹零 `RECOVERABLE_DEBT` | 防止绕过正规追偿/核销流程 |

---

## 6. 与 PR #46（`v14`）及 PR #47（`v13`）的兼容衔接矩阵

| 关联 PR / 能力 | 现行契约 | 卡 1 兼容与演进策略 |
| --- | --- | --- |
| **PR #47 欠额禁消费** (`main`) | `purchased < 0` 时下单/无冻结历史单结算返回 `409 WALLET_PURCHASED_DEBT_BLOCKED`；改区审批返回 `409 REGION_BALANCE_INVALID` | 100% 保留错误码、HTTP 状态码与响应字段；统一以 `recoverableDebt > 0` 判定（数学等价 `purchasedCoins < 0`）；新增的送礼入口同步接入该拦截 |
| **PR #47 钱包响应** (`main`) | `GET /api/wallet/balance` 返回 `balance`, `purchasedBalance`, `giftedBalance`, `purchasedDebt`, `spendingBlockedByDebt`, `frozenCoins` | 全部字段原样保留并严格等价；增量透出 `purchasedAvailable` 与 `recoverableDebt` |
| **PR #46 `store-refunds`** (`main`, `v14`) | `POST /api/admin/finance/store-refunds` 写 `WalletTransaction(type='STORE_REFUND', balanceEffect='NONE')` + `rechargeOrder.storeRefundEvents[]`，不动余额 | 卡 1 保留该接口与 `balanceEffect: 'NONE'` 契约不变，同步映射为 `AssetLedgerEntry(category='STORE_REFUND_NOTICE', balanceEffect='NONE', deltas={})`；① 不参与余额累加；② 支持直接用 `storeRefundEventId` 调用追溯接口查看下游流向；③ 对非注销账号，若后续执行正式追偿 `REFUND_CLAWBACK`，允许基于同一 `rechargeOrderId` 升级入账且全生命周期只扣账一次 |
| **PR #46 账号注销冻结与墓碑** (`main`, `v14`) | 注销冷却期内 `chargeback` 返回 `409 DELETION_FUNDS_FROZEN`；到期执行写 `ACCOUNT_FORFEIT` 并清零余额 | ① 冷却期/已注销账户继续拒绝直接扣改余额（`409 DELETION_FUNDS_FROZEN`），但可走 `store-refunds` 并完整追溯下游未注销陪玩/收礼人；② **强化防逃债**：注销申请与到期执行前校验 `recoverableDebt === 0`，有欠额拒绝注销（`409 DELETION_BLOCKED_BY_DEBT`），绝不允许注销抹债 |
| **Schema 版本链** | `v12` → `v13 (PR #47)` → `v14 (PR #46，当前 main)` | 卡 1 固定占用 **`v15`**；严格基于 `v14` 递进，保留 `v13` 和 `v14` 迁移逻辑 |

---

## 7. 后台查询 API 契约与权限设计

### 7.1 权限矩阵与访问隔离

| 端点 | 所需权限 | 普通用户 | `CONTENT_ADMIN` / `RISK_ADMIN` | `FINANCE_ADMIN` | `SUPER_ADMIN` | 审计要求 |
| --- | --- | --- | --- | --- | --- | --- |
| `GET /api/wallet/balance` | `authMiddleware`（仅本人） | 允许（本人） | 允许（本人） | 允许（本人） | 允许（本人） | — |
| `GET /api/wallet/transactions` | `authMiddleware`（仅本人） | 允许（本人） | 允许（本人） | 允许（本人） | 允许（本人） | — |
| `GET /api/admin/finance/users/:userId/ledger` | `FINANCE_RECON` | `403 AUTH_ADMIN_ONLY` | `403 AUTH_PERMISSION_DENIED` | 允许 | 允许 | 敏感读取可记结构化访问日志 |
| `GET /api/admin/finance/debts` | `FINANCE_RECON` | `403` | `403` | 允许 | 允许 | 支持 `adminRegionMatches` 区域筛选 |
| `GET /api/admin/finance/users/:userId/debts` | `FINANCE_RECON` | `403` | `403` | 允许 | 允许 | — |
| `GET /api/admin/finance/refunds/:lookupId/trace` | `FINANCE_RECON` | `403` | `403` | 允许 | 允许 | — |
| `GET /api/admin/finance/invariants/check` | `FINANCE_RECON` | `403` | `403` | 允许 | 允许 | — |
| `POST /api/recharge/chargeback` | `RECHARGE_MANUAL` | `403` | `403` | 允许 | 允许 | 强制写 `auditLogs` 哈希链 + 幂等键 |

### 7.2 API 契约明细

#### 1) `GET /api/admin/finance/users/:userId/ledger`
- **用途**：按用户查询完整不可变资产流水与实时核对结论。
- **Query 参数**：
  - `currency?: 'COIN' | 'DIAMOND'`
  - `category?: LedgerCategory`（支持逗号分隔多选）
  - `referenceId?: string`
  - `txGroupId?: string`
  - `start?: number`, `end?: number`（epoch ms）
  - `page`, `pageSize`（默认 50，最大 200）, `cursor`, `sortDir?: 'desc' | 'asc'`（默认按 `seq desc`）
- **响应 `200 OK`**：
  ```json
  {
    "user": { "id": "u_1", "username": "alice", "region": "ar", "accountStatus": "ACTIVE" },
    "balances": {
      "purchasedAvailable": 20,
      "giftedAvailable": 20,
      "frozenPurchased": 0,
      "frozenGifted": 0,
      "recoverableDebt": 0,
      "diamondAvailable": 0,
      "diamondFrozen": 0,
      "purchasedCoins": 20,
      "totalCoins": 40,
      "spendingBlockedByDebt": false
    },
    "reconciliation": {
      "balanced": true,
      "checkedEntries": 11,
      "hashChainValid": true,
      "discrepancies": []
    },
    "items": [
      {
        "id": "led_...",
        "seq": 11,
        "txGroupId": "txg_...",
        "idempotencyKey": "debt:repay:order_r3:debt_1",
        "category": "DEBT_REPAY",
        "balanceEffect": "POSTED",
        "currency": "COIN",
        "deltas": { "PURCHASED_AVAILABLE": -30, "RECOVERABLE_DEBT": -30 },
        "snapshotsAfter": { "purchasedAvailable": 20, "recoverableDebt": 0, "purchasedCoins": 20, "totalCoins": 40 },
        "referenceType": "DEBT",
        "referenceId": "debt_1",
        "description": "Auto-repay recoverable debt from recharge order_r3",
        "timestamp": 1765500000000
      }
    ],
    "page": 1,
    "pageSize": 50,
    "total": 11,
    "nextCursor": null
  }
  ```
- **错误码**：`404 ADMIN_USER_NOT_FOUND`、`400 LEDGER_QUERY_INVALID`、`403 AUTH_ADMIN_ONLY` / `AUTH_PERMISSION_DENIED`。

#### 2) `GET /api/admin/finance/debts` 与 `GET /api/admin/finance/users/:userId/debts`
- **用途**：全局待追偿欠额队列与单用户欠额及抵扣明细查询。
- **Query 参数**（列表）：`status?: 'OPEN' | 'PARTIALLY_REPAID' | 'SETTLED'`、`region?: 'ar' | 'tr' | 'en'`、`userId?: string`、`minRemaining?: number`、`page`/`pageSize`/`cursor`。
- **响应 `200 OK`**（单用户视图）：
  ```json
  {
    "userId": "u_1",
    "summary": {
      "totalRecoverableDebt": 30,
      "openDebtCount": 1,
      "totalPrincipal": 80,
      "totalRepaid": 50,
      "spendingBlockedByDebt": true
    },
    "obligations": [
      {
        "id": "debt_1",
        "rechargeOrderId": "order_r1",
        "originRefundEntryId": "led_7",
        "originLotId": "lot_r1",
        "principalAmount": 80,
        "repaidAmount": 50,
        "remainingAmount": 30,
        "status": "PARTIALLY_REPAID",
        "createdAt": 1765490000000,
        "repayments": [
          {
            "edgeId": "edge_...",
            "ledgerEntryId": "led_9",
            "sourceLotId": "lot_r2",
            "sourceRechargeOrderId": "order_r2",
            "amount": 50,
            "timestamp": 1765495000000
          }
        ]
      }
    ]
  }
  ```

#### 3) `GET /api/admin/finance/refunds/:lookupId/trace`
- **用途**：顺着退款（支持传 `rechargeOrderId`、渠道 `transactionId`、`refundLedgerEntryId` 或 PR #46 `storeRefundEventId`）一站式追溯原充值与全部下游流向。
- **响应 `200 OK`**：
  ```json
  {
    "lookup": { "input": "txn_001", "matchedBy": "TRANSACTION_ID" },
    "recharge": {
      "rechargeOrderId": "order_r1",
      "userId": "u_1",
      "transactionId": "txn_001",
      "paymentMethod": "APPLE_PAY",
      "amountUsd": 1,
      "coins": 100,
      "status": "REFUNDED",
      "originLotId": "lot_r1",
      "timestamp": 1765400000000
    },
    "refundSummary": {
      "mode": "CLAWBACK",
      "refundLedgerEntryId": "led_7",
      "storeRefundEvents": [],
      "reclaimedFromOriginLot": 20,
      "reclaimedFromOtherLots": 0,
      "debtCreated": 80,
      "debtRepaid": 50,
      "debtRemaining": 30
    },
    "downstream": {
      "heldOrders": [],
      "orders": [
        {
          "orderId": "ord_1",
          "status": "COMPLETED",
          "orderTotalCoins": 110,
          "fundedByOriginLotCoins": 80,
          "companionId": "cp_1",
          "companionUserId": "u_cp1",
          "derivedDiamonds": 80,
          "diamondLotId": "lot_d1",
          "companionWithdrawals": [
            { "withdrawalId": "wd_1", "status": "APPROVED", "totalWithdrawalDiamonds": 60, "linkedMaxAffectedDiamonds": 60 }
          ]
        }
      ],
      "gifts": [],
      "linkedRewards": [
        {
          "rewardLotId": "lot_rw1",
          "rewardGrantRefId": "camp_first_topup",
          "initialCoins": 20,
          "remainingCoins": 0,
          "spentBreakdown": [{ "targetType": "ORDER", "targetId": "ord_2", "amount": 20 }]
        }
      ],
      "otherOutflows": []
    },
    "graph": {
      "nodes": [{ "id": "lot_r1", "kind": "COIN_LOT", "label": "充值批次 #1 (100)", "amount": 100 }],
      "edges": [{ "id": "edge_...", "from": "lot_r1", "to": "ord_1", "edgeType": "SPEND_ORDER", "amount": 80 }]
    },
    "invariantCheck": {
      "balanced": true,
      "originInitialCoins": 100,
      "accountedCoins": 100,
      "breakdown": {
        "remaining": 0,
        "held": 0,
        "spentOrders": 80,
        "spentGifts": 0,
        "reclaimed": 20,
        "regionCleared": 0,
        "forfeited": 0,
        "adminDeducted": 0
      }
    }
  }
  ```
- **错误码**：`404 REFUND_TRACE_NOT_FOUND`、`403 AUTH_ADMIN_ONLY` / `AUTH_PERMISSION_DENIED`。

#### 4) `GET /api/admin/finance/invariants/check`
- **用途**：对单用户（`?userId=...`）或全库运行 INV-1 至 INV-7 完整对账校验。
- **响应 `200 OK`**：`{ balanced: boolean, checkedUsers: number, checkedEntries: number, checkedLots: number, checkedDebts: number, violations: Array<{ invariant: string, entityId: string, expected: unknown, actual: unknown }> }`。

#### 5) 用户端增量契约（向后兼容）
- `GET /api/wallet/transactions`：支持可选分页参数 `cursor`/`pageSize` 与 `category` 过滤；暴露 `DEBT_REPAY`、`REWARD_GRANT`、`GIFT_PAY` 等面向用户的清晰流水项（继续隐藏内部 `ORDER_HOLD` 与 `OPENING_MIGRATION`）；返回 `currency`、`deltas` 摘要与欠额抵扣元信息（`repaidDebtAmount`、`remainingDebtAfter`），供三语前端展示「充值 50 金币（自动抵扣待追偿欠额 30，实得可用 20）」。

### 7.3 CODEOWNERS 审核要点（`.github/CODEOWNERS`）
实施卡 1 代码将触及 `.github/CODEOWNERS` 中受 `@sogeryou` 保护的敏感路径：`/backend/policy/`、`/backend/payments/`、`/backend/state/`、`/backend/domain/types.ts`。需 `@sogeryou` 在审阅本设计及后续实施 PR 时重点拍板确认以下 5 项决策：

1. **欠额与跨 Lot 抵扣**：单笔充值退款时，优先收回原 Lot 剩余额；若用户另有其他可用已购 Lot，自动按 FIFO 抵扣自身退款债务（不让用户一边有可用已购余额、一边背负待追偿欠额，满足 INV-2）。
2. **欠额期间在途 `HELD` 订单取消释放**：退回的已购部分自动触发 `DEBT_REPAY` 还债，赠送部分退回赠送桶不还债。
3. **欠额禁止注销**：有 `recoverableDebt > 0` 的用户禁止提交注销申请与执行注销（防逃债），返回 `409 DELETION_BLOCKED_BY_DEBT`。
4. **陪玩侧暂不自动追扣**：卡 1 退款追溯精准定位受影响的陪玩钻石与提现单，**但不自动扣减陪玩余额**，留待后续追偿策略卡由运营或风控规则处理。
5. **PG 不可变触发器与只读权限**：是否在 PostgreSQL 迁移中直接添加 `BEFORE UPDATE OR DELETE` 触发器强制保护 `AssetLedgerEntry` 与 `AssetAllocationEdge`（推荐开启，与 `pg-import.ts` 纯追加模式完全兼容）。

---

## 8. 后续 `v14 -> v15` JSON 与 PostgreSQL 严格镜像迁移草案（本轮不动代码）

### 8.1 版本演进路径
- `v11/v12`（主干基线）→ `v13`（PR #47：分桶 + 区域 + 欠额禁消费）→ `v14`（PR #46：账号注销 + `store-refunds`）→ **`v15`（卡 1：资产账本）**。
- 卡 1 代码基于当前 `v14` 主干推进，`backend/state/jsonState.ts` 中保留 `< 13` 和 `< 14` 的完整迁移逻辑，并在 `< 15` 中执行幂等升级。

### 8.2 JSON `PersistedState` (`v15`) 变更草案

在 `backend/domain/types.ts` 的 `PersistedState` 中新增以下持久化集合（并在 `defaultState()` / `sanitizePersistedState()` / `validateStoredCollections()` 同步注册）：

| 集合名 | 类型 | 主键 | 说明 |
| --- | --- | --- | --- |
| `assetLedgerEntries` | `AssetLedgerEntry[]` | `id` | Append-only 资产流水（全局 `seq` 严格递增） |
| `assetLots` | `AssetLot[]` | `id` | 资金批次（金币已购/赠送 & 钻石） |
| `assetAllocationEdges` | `AssetAllocationEdge[]` | `id` | Append-only 批次流向边 |
| `debtObligations` | `DebtObligation[]` | `id` | 待追偿欠额单 |

存量实体可选字段增量（向后兼容）：
- `Wallet`：`purchasedAvailable?: number`、`recoverableDebt?: number`、`frozenPurchased?: number`、`frozenGifted?: number`（保留 `balance`、`giftedBalance`、`lastUpdated`）。
- `DiamondWallet`：`frozenBalance?: number`。
- 注：不再单独新增非规范单对象元数据集合，`nextSeq` 与 `lastHash` 可在启动时直接由 `assetLedgerEntries` 尾部 O(1) 推导，从而与 `scripts/generate-pg-models.mjs` 的集合遍历机制 100% 兼容！

### 8.3 离线迁移工具与期初建账规则（`scripts/ledger-migration.ts`）

参照 `backend/domain/regionMigration.ts` 的安全工程规范：
1. **默认 dry-run**，必须对 disposable 副本运行，生成含 `sourceHash` 与逐条 diff 的 SHA-256 `manifest`，支持 CAS 安全回滚（任何运行期变更后拒绝回滚）。
2. **不编造历史来源，但严格保证 v15 起点即满足 INV-1 ~ INV-7**：
   - 遍历按 `userId ASC` 排序的每个存量用户：
     - 从现有 `wallets[u]`、`diamondWallets[u]` 与 `orders`（`fundingStatus === 'HELD'`）精确计算 7 科目初始值：`purchasedAvailable = Math.max(0, split.purchased)`、`recoverableDebt = purchasedDebt(split)`、`giftedAvailable = split.gifted`、`frozenPurchased`、`frozenGifted`、`diamondAvailable`、`diamondFrozen = 0`。
     - 若 7 科目存在任一非零值，写入 1 条确定性 `OPENING_MIGRATION` 分录（`idempotencyKey = "migration:v15:opening:" + userId`）。
     - 为非零的 `purchasedAvailable` / `giftedAvailable` / `diamondAvailable` 各建 1 条 `sourceType: 'OPENING_MIGRATION'` 期初 `AssetLot`；为每笔存量 `HELD` 订单建期初冻结 `AssetLot` + `HOLD` 边；为存量 `recoverableDebt > 0` 建 1 条期初 `DebtObligation`（如存在唯一对应 `REFUNDED` 充值单则填写 `rechargeOrderId`，否则标记 `LEGACY_DEBT`）。
   - 同时保留原有 `walletTransactions` 完整只读历史，绝不删改；对 `ensureDemoBusinessUser` 等 seed 路径改造为通过 `AssetLedgerService` 写入合法初始流水。
3. **迁移门禁**：写入目标文件前自动跑全量 `assertLedgerInvariants(state)`，存在任何差异直接失败中止。

### 8.4 PostgreSQL 严格镜像草案（`prisma/schema.prisma` + `pg-import.ts`）

按照 `scripts/generate-pg-models.mjs` 规则从 `PersistedState` 派生，保证 JSON 与 PostgreSQL 字段 1:1 严格镜像：

```prisma
// 节选草案（v15，本轮不写入 prisma/schema.prisma）

model AssetLedgerEntry {
  id                String                      @id
  seq               Float                       @unique
  txGroupId         String
  idempotencyKey    String                      @unique
  userId            String
  category          AssetLedgerEntryCategory
  balanceEffect     AssetLedgerEntryBalanceEffect
  currency          AssetLedgerEntryCurrency
  deltas            Json
  snapshotsAfter    Json
  referenceType     AssetLedgerEntryReferenceType
  referenceId       String
  reversalOfEntryId String?
  description       String
  actorId           String?
  timestamp         Float
  prevHash          String
  entryHash         String
  user              User                        @relation("AssetLedgerEntryuserId", fields: [userId], references: [id], onDelete: Restrict)

  @@index([userId, seq])
  @@index([txGroupId])
  @@index([referenceId])
}

model AssetLot {
  id                  String             @id
  seq                 Float              @unique
  userId              String
  assetType           AssetLotAssetType
  bucket              AssetLotBucket
  sourceType          AssetLotSourceType
  sourceRefId         String
  originLedgerEntryId String
  initialAmount       Decimal            @db.Decimal(30, 12)
  remainingAmount     Decimal            @db.Decimal(30, 12)
  heldAmount          Decimal            @db.Decimal(30, 12)
  createdAt           Float
  refundedAt          Float?
  user                User               @relation("AssetLotuserId", fields: [userId], references: [id], onDelete: Restrict)

  @@index([userId, assetType, bucket, createdAt, seq])
  @@index([sourceRefId])
}

model AssetAllocationEdge {
  id            String                        @id
  seq           Float                         @unique
  txGroupId     String
  ledgerEntryId String
  edgeType      AssetAllocationEdgeEdgeType
  fromLotId     String
  toLotId       String?
  targetType    AssetAllocationEdgeTargetType
  targetId      String
  amount        Decimal                       @db.Decimal(30, 12)
  derivedAmount Decimal?                      @db.Decimal(30, 12)
  policyId      String?
  createdAt     Float
  fromLot       AssetLot                      @relation("AssetAllocationEdgefromLotId", fields: [fromLotId], references: [id], onDelete: Restrict)

  @@index([fromLotId])
  @@index([toLotId])
  @@index([targetType, targetId])
  @@index([ledgerEntryId])
}

model DebtObligation {
  id                  String               @id
  userId              String
  originRefundEntryId String
  rechargeOrderId     String
  originLotId         String
  principalAmount     Decimal              @db.Decimal(30, 12)
  repaidAmount        Decimal              @db.Decimal(30, 12)
  remainingAmount     Decimal              @db.Decimal(30, 12)
  status              DebtObligationStatus
  createdAt           Float
  settledAt           Float?
  user                User                 @relation("DebtObligationuserId", fields: [userId], references: [id], onDelete: Restrict)

  @@index([userId, status, createdAt])
  @@index([rechargeOrderId])
}
```

#### PostgreSQL 不可变触发器与导入校验草案
1. **数据库层防篡改触发器**（置于 `v15` Prisma SQL migration 中）：
   ```sql
   CREATE OR REPLACE FUNCTION prevent_immutable_ledger_mutation()
   RETURNS trigger AS $$
   BEGIN
     RAISE EXCEPTION 'Table % is append-only; UPDATE and DELETE are forbidden', TG_TABLE_NAME;
   END;
   $$ LANGUAGE plpgsql;

   CREATE TRIGGER trg_asset_ledger_entries_immutable
     BEFORE UPDATE OR DELETE ON "AssetLedgerEntry"
     FOR EACH ROW EXECUTE FUNCTION prevent_immutable_ledger_mutation();

   CREATE TRIGGER trg_asset_allocation_edges_immutable
     BEFORE UPDATE OR DELETE ON "AssetAllocationEdge"
     FOR EACH ROW EXECUTE FUNCTION prevent_immutable_ledger_mutation();
   ```
2. **`scripts/pg-import.ts` 扩展顺序与断言**：
   - 将 `ordered` 数组在满足外键顺序的位置追加：`'assetLedgerEntries'`, `'assetLots'`, `'debtObligations'`, `'assetAllocationEdges'`；
   - `scripts/pg-snapshot-schema.ts` 通过 `scripts/generate-pg-models.mjs` 自动重建，严格将 `schemaVersion` union 扩展至 `15`，保持 `.strict()` 拒绝未知字段；
   - `importSnapshot()` 在 `SERIALIZABLE` 事务提交前运行账本不变量验证，任一用户 `SUM(deltas) !== Wallet/DiamondWallet` 或哈希链断裂直接回滚整个导入事务。
