# 退款追偿与资产账本 — 卡 1（资产账本）完整测试用例文档

> **配套设计文档**：`docs/superpowers/specs/2026-12-12-asset-ledger-card1-design.md`
> **状态**：已按审定简化项（无 SHA-256 哈希链、无 PG 不可变触发器）及主人拍板第 3 条（欠额禁注销 + 客服工单入口 + 冷静期新欠额进注销冲突队列）更新。以下为验收场景，自动化覆盖见文末。
> **通用前提**：所有测试使用一次性隔离存储（`tests/helpers/isolatedApp.ts`）与 `.invalid` 测试邮箱，零外部支付网络依赖、零业务 API Mock。

---

## 0. 全局不变量断言器规范（所有单测/集测复用）

后续实现阶段应在 `tests/helpers/ledgerInvariants.ts` 提供统一校验器 `assertLedgerInvariants(state, userId?)`，每条资产类测试结束后必须全部通过以下 7 项强断言：

| 编号 | 断言名称 | 精确断言条件 |
| --- | --- | --- |
| **INV-1** | 科目余额 === 流水加总 | 对目标用户 7 个科目（`PURCHASED_AVAILABLE`, `GIFTED_AVAILABLE`, `COIN_FROZEN_PURCHASED`, `COIN_FROZEN_GIFTED`, `RECOVERABLE_DEBT`, `DIAMOND_AVAILABLE`, `DIAMOND_FROZEN`），持久余额严格等于该用户所有 `balanceEffect === 'POSTED'` 的 `assetLedgerEntries` 对应 `deltas[account]` 之和，且全为非负安全整数 |
| **INV-2** | 可用已购与待追偿互斥 | `purchasedAvailable === 0 \|\| recoverableDebt === 0` |
| **INV-3** | 兼容字段恒等 | `purchasedCoins === purchasedAvailable - recoverableDebt`；`purchasedDebt === recoverableDebt`；`wallet.balance === purchasedCoins + giftedAvailable`；`spendingBlockedByDebt === (recoverableDebt > 0)`；`frozenCoins === frozenPurchased + frozenGifted`；`diamonds === diamondAvailable` |
| **INV-4** | 冻结与在途订单守恒 | `frozenPurchased === SUM(HELD orders.coinSplit.purchased)`；`frozenGifted === SUM(HELD orders.coinSplit.gifted)` |
| **INV-5** | Lot 批次守恒 | 每个 `AssetLot`：`remainingAmount + heldAmount + SUM(终态出边) === initialAmount`；同用户所有 `PURCHASED`/`GIFTED`/`DIAMOND` Lot 的 `remainingAmount` 之和分别等于对应 `AVAILABLE` 科目 |
| **INV-6** | 欠额单守恒 | 每笔 `DebtObligation`：`remainingAmount === principalAmount - SUM(DEBT_REPAY edges) >= 0`；用户所有未结清欠额单 `remainingAmount` 之和等于 `recoverableDebt` |
| **INV-7** | Append-Only 与序列完整 | `assetLedgerEntries` 的 `seq` 为严格递增连续正整数；`idempotencyKey` 全局唯一；代码层 append-only 不可变保护（按审定简化项：无 SHA-256 哈希链、无 PG 触发器） |

---

## 1. 单元测试用例（建议落地：`tests/unit/asset-ledger-*.spec.ts`）

### 1.1 不变量：余额 === 流水加总（`tests/unit/asset-ledger-invariants.spec.ts`）

| 用例 ID | 优先级 | 场景与输入 | 预期结果与断言 |
| --- | --- | --- | --- |
| **U-INV-01** | P0 | 新用户初始化零余额钱包，无流水 | 7 科目均为 `0`，`purchasedCoins=0, recoverableDebt=0, spendingBlockedByDebt=false`，INV-1~7 全通过 |
| **U-INV-02** | P0 | 充值 `100` → 下单冻结 `60`（`ORDER_HOLD`）→ 完单结算 `60`（`ORDER_PAY` + 陪玩 `ORDER_INCOME +60`） | 修复旧双重扣减缺陷：买家 `purchasedAvailable=40, frozenPurchased=0`；`SUM(PURCHASED_AVAILABLE deltas) === 100 - 60 === 40`；`SUM(COIN_FROZEN_PURCHASED deltas) === +60 - 60 === 0`；陪玩 `diamondAvailable=60`，INV-1~7 通过 |
| **U-INV-03** | P0 | 充值 `50` + 奖励 `30` → 下单冻结 `70`（`30赠 + 40购`）→ 订单取消释放（`ORDER_RELEASE`） | `giftedAvailable=30, purchasedAvailable=50, frozenCoins=0`，`HOLD_RELEASE` 精准回到原 `GIFTED`/`PURCHASED` Lot，INV-1~7 通过 |
| **U-INV-04** | P0 | 充值 `50` + 奖励 `30` → 下单冻结 `70` → 完单结算 `70` | 买家 `giftedAvailable=0, purchasedAvailable=10, frozenCoins=0`；陪玩 `diamondAvailable=70`，INV-1~7 通过 |
| **U-INV-05** | P0 | 充值 `70` + 奖励 `30` + 陪玩钻 `20` → 改区审批通过（`REGION_CLEAR`） | `purchasedAvailable=70` 不变，`giftedAvailable=0`, `diamondAvailable=0`；对应 `GIFTED`/`DIAMOND` Lot 写入 `REGION_CLEAR` 边归零；INV-1~7 通过 |
| **U-INV-06** | P0 | 充值 `100` → 写入 PR #46 `STORE_REFUND_NOTICE (balanceEffect='NONE', deltas={})` | `purchasedAvailable` 保持 `100`，`recoverableDebt=0`；`STORE_REFUND_NOTICE` 不参与科目加总；INV-1~7 通过 |
| **U-INV-07** | P0 | 随机确定性种子（`seed=20261212`）执行 500 步随机合法操作（充值、活动奖励、下单冻结、取消、完单、送礼、退款、还债、提现、后台调账） | **每一步结束后**均执行 `assertLedgerInvariants(state)` 零违规 |
| **U-INV-08** | P1 | 尝试写入小数金额（`10.5`）、`NaN`、`Infinity`、`<= 0` 或超过 `Number.MAX_SAFE_INTEGER` 的金额 | 账本入口直接抛出 `LEDGER_AMOUNT_INVALID`，任何数组与余额零变更 |

### 1.2 Append-Only 防篡改与事务回滚（`tests/unit/asset-ledger-immutability.spec.ts`）

| 用例 ID | 优先级 | 场景与输入 | 预期结果与断言 |
| --- | --- | --- | --- |
| **U-IMM-01** | P0 | 落盘一条 `AssetLedgerEntry` 和一条 `AssetAllocationEdge` 后，调用服务层禁止修改/删除接口或尝试在严格模式下直接改写返回记录属性 | 落盘对象已被 `Object.freeze` 深度冻结，原地修改抛出 `TypeError`；服务层不暴露任何 `updateEntry`/`deleteEntry` 方法 |
| **U-IMM-02** | P0 | 人工构造一份 JSON 快照，篡改历史第 3 条分录的 `deltas`（如 `100` 改为 `200`）或删除中间第 2 条分录，调用 `verifyLedgerIntegrity(state)` | 精准检测到 `SEQ_GAP` / `BALANCE_MISMATCH` 并返回违规 `seq` 与 `entryId` |
| **U-IMM-03** | P0 | 使用相同 `idempotencyKey` 和相同载荷连续提交 2 次充值入账 | 第 1 次写入 1 条分录与 1 个 Lot；第 2 次返回原 `entryId` 且 `assetLedgerEntries.length` 与余额不变 |
| **U-IMM-04** | P0 | 使用相同 `idempotencyKey` 但不同金额/用户提交 | 拒绝并抛出 `LEDGER_IDEMPOTENCY_CONFLICT`，不写入任何数据 |
| **U-IMM-05** | P0 | 在复杂多步事务（充值还债 + 建 Lot + 更新 Debt + 写 AuditLog）中注入 `persistState()` 抛出 `ENOSPC` 错误 | 捕获异常后内存态**完全回滚**：`wallets`、`diamondWallets`、`assetLedgerEntries`、`assetLots`、`assetAllocationEdges`、`debtObligations`、`auditLogs` 与执行前逐字段完全一致 |

### 1.3 负余额、待追偿欠额与充值自动抵扣（`tests/unit/asset-ledger-debt.spec.ts`）

| 用例 ID | 优先级 | 场景与输入 | 预期结果与断言 |
| --- | --- | --- | --- |
| **U-DEBT-01** | P0 | 充值 `R1(100)` 未消费 → 全额退款 `100` | `purchasedAvailable=0`, `recoverableDebt=0`, `purchasedCoins=0`；无 `DebtObligation` 创建；`lot_R1` 写 `REFUND_RECLAIM(100)` 归零 |
| **U-DEBT-02** | P0 | 充值 `R1(100)` → 消费完单 `80` → `R1` 退款 `100` | `reclaimed=20`, `newDebt=80`；`purchasedAvailable=0`, `recoverableDebt=80`, `purchasedCoins=-80`, `spendingBlockedByDebt=true`；创建 `debt_1(principal=80, remaining=80, status='OPEN')` |
| **U-DEBT-03** | P0 | 充值 `R1(100)` + 奖励 `30` → 消费 `110`（`30赠+80购`）→ 再发代金券 `20` → `R1` 退款 `100` | `purchasedAvailable=0, recoverableDebt=80, giftedAvailable=20, purchasedCoins=-80, wallet.balance=-60`；**赠币 `20` 丝毫未被挪用抵债**；INV-1~7 通过 |
| **U-DEBT-04** | P0 | 承接 `recoverableDebt=80, giftedAvailable=20` → 新充值 `R2(50)`（不足还清） | 同 `txGroupId` 生成 `RECHARGE(+50)` + `DEBT_REPAY(-50 purchasedAvailable, -50 recoverableDebt)`；`debt_1.repaid=50, remaining=30, status='PARTIALLY_REPAID'`；`lot_R2.remaining=0`；`purchasedCoins=-30, spendingBlockedByDebt=true` |
| **U-DEBT-05** | P0 | 承接 `recoverableDebt=30` → 新充值 `R3(30)`（恰好还清） | 生成 `RECHARGE(+30)` + `DEBT_REPAY(-30)`；`debt_1.remaining=0, status='SETTLED'`；`purchasedAvailable=0, recoverableDebt=0, purchasedCoins=0, spendingBlockedByDebt=false` |
| **U-DEBT-06** | P0 | 承接 `recoverableDebt=30, giftedAvailable=20` → 新充值 `R3(50)`（超额还清） | 生成 `RECHARGE(+50)` + `DEBT_REPAY(-30)`；`debt_1.status='SETTLED'`；`lot_R3.remaining=20`；`purchasedAvailable=20, recoverableDebt=0, giftedAvailable=20, wallet.balance=40, spendingBlockedByDebt=false` |
| **U-DEBT-07** | P0 | 两笔充值分别退款形成多笔欠额：`debt_1(principal=50, t=1000)`、`debt_2(principal=40, t=2000)` → 用户新充值 `60` | 按 FIFO 逐笔抵扣：`debt_1` 抵扣 `50` 变为 `SETTLED`，`debt_2` 抵扣 `10` 变为 `PARTIALLY_REPAID (remaining=30)`；生成 2 条 `DEBT_REPAY` 边，总额 `60`，`recoverableDebt=30` |
| **U-DEBT-08** | P0 | 欠额 `80` 状态下发放活动奖励 `50` / 代金券 `50` / 后台赠送调账 `+50 (bucket=GIFTED)` | `giftedAvailable` 增加，**不生成 `DEBT_REPAY`**，`recoverableDebt` 仍为 `80`，`spendingBlockedByDebt` 仍为 `true` |
| **U-DEBT-09** | P0 | 充值 `R1(100)` → 下单冻结 `O1(70 purchased)` → `R1` 退款 `100`（收回可用 `30`，记欠 `70`）→ 随后 `O1` 取消释放 `70` | 取消释放 `O1` 时，同 `txGroupId` 写 `ORDER_RELEASE(+70 purchasedAvailable)` + `DEBT_REPAY(-70 purchasedAvailable, -70 recoverableDebt)`；最终 `purchasedAvailable=0, recoverableDebt=0, frozenPurchased=0`，**INV-2 互斥不变量全程成立** |
| **U-DEBT-10** | P1 | 欠额 `40` 状态下运营补发漏单 `ADMIN_ADJUST(+60, bucket='PURCHASED')` | 自动先抵扣 `40` 欠额，余 `20` 入 `purchasedAvailable`，`recoverableDebt=0`，满足 INV-2 |

### 1.4 FIFO 与批次分摊确定性（`tests/unit/asset-ledger-lots.spec.ts`）

| 用例 ID | 优先级 | 场景与输入 | 预期结果与断言 |
| --- | --- | --- | --- |
| **U-LOT-01** | P0 | 依次入账：`lot_R1(PURCHASED, 50, t=1)`、`lot_G1(GIFTED, 20, t=2)`、`lot_R2(PURCHASED, 60, t=3)`、`lot_G2(GIFTED, 15, t=4)` → 消费 `100` | 严格按「先赠后购 + 同桶 FIFO」拆分 4 条边：`lot_G1(20)` → `lot_G2(15)` → `lot_R1(50)` → `lot_R2(15)`；剩余 `lot_R2=45`，其余为 `0` |
| **U-LOT-02** | P0 | 同一毫秒 `t=1000` 连续入账 `lot_A(30, seq=1)` 与 `lot_B(30, seq=2)` → 消费 `40` | 确定性按 `seq ASC` 先耗尽 `lot_A(30)` 再消耗 `lot_B(10)`，多次重复执行结果位级一致 |
| **U-LOT-03** | P0 | `lot_R1(50, t=1)`、`lot_R2(50, t=2)` → 下单 `O1(40)` 冻结 `lot_R1(40)` → `O1` 取消释放 → 再下单 `O2(30)` | 取消后 `lot_R1` 恢复 `remaining=50` 且保留原 `t=1, seq=1`；`O2(30)` 依然优先消耗 `lot_R1(30)`，无法通过取消订单洗掉旧批次顺序 |
| **U-LOT-04** | P0 | 跨币种最大余额法分摊：订单总价 `3` 金币由 3 个不同 Lot 各出 `1` 金币组成，测试非 1:1 比例（如 `settlementDiamonds = 5`） | 按 Hamilton 法整数拆分得 `[2, 2, 1]`（按 `edge.seq ASC` 决胜），加总 `2+2+1 === 5 === settlementDiamonds`，无浮点误差、无 1 钻丢失 |
| **U-LOT-05** | P0 | 充值 `R1(100)` 触发首充活动奖励 `RW1(20)`（写 `REWARD_LINK: lot_R1 -> lot_RW1`），随后用户消费 `30`（花掉 `lot_RW1(20)` + `lot_R1(10)`） | 从 `lot_R1` 顺图追溯同时命中的下游包含：订单消耗 `lot_R1(10)` 以及关联奖励 `lot_RW1(20)` 消耗在同一订单 |
| **U-LOT-06** | P0 | 离线 `v14 -> v15` 迁移器：输入含正常用户、欠额用户（`purchased=-40, gifted=10`）、有 `HELD` 订单用户、有钻石用户的 v14 快照 | 迁移后所有用户通过 `assertLedgerInvariants`；再次对 v15 执行保持幂等；使用 `manifest` 可无损回滚至 `sourceHash`；修改任意一条运行态记录后回滚被 `MIGRATION_ROLLBACK_CONFLICT` 拒绝 |

---

## 2. API 集成测试用例（建议落地：`tests/integration/asset-ledger-*.spec.ts`）

### 2.1 六大资产变动全覆盖（`tests/integration/asset-ledger-flows.spec.ts`）

| 用例 ID | 优先级 | 覆盖变动类型 | 请求链路与步骤 | 预期响应与状态断言 |
| --- | --- | --- | --- | --- |
| **I-FLOW-01** | P0 | **充值** | 1) `POST /api/recharge/create` + `POST /api/recharge/verify`（Sandbox）；2) 触发高频挂起后 `POST /api/admin/recharge/manual` (`APPROVE`) | 两笔均生成 `RECHARGE` 分录 + `PURCHASED` Lot；`GET /api/wallet/balance` 余额一致；`GET /api/admin/finance/invariants/check` 返回 `balanced: true` |
| **I-FLOW-02** | P0 | **消费（完整生命周期）** | 下单 `POST /api/orders` → 接单 → 双方开服 → 提交凭证 → 买家完单 `POST /api/orders/:id/complete`；另测取消/拒单/超时自动释放/后台争议强取消 | 下单冻结时 `frozenCoins` 增加；完单时买家冻结归零（不重复扣可用）、陪玩 `diamondWallet` 增加且建立 `MINT_DIAMOND` 边；取消类全部精准回原桶原 Lot |
| **I-FLOW-03** | P0 | **赠送 / 送礼** | 触发送礼账本写入（先赠后购），并测欠额时送礼拦截 | 正常送礼产生 `GIFT_SEND`（买家）+ `GIFT_INCOME`（收礼人）+ `SPEND_GIFT` / `MINT_DIAMOND` 边；欠额时返回 `409 WALLET_PURCHASED_DEBT_BLOCKED` |
| **I-FLOW-04** | P0 | **奖励 / 代金券** | `POST /api/admin/operations/users/:id/voucher` 发放代金券 & 触发带 `REWARD_LINK` 的充值活动奖励 | 进入 `GIFTED_AVAILABLE` 并写入 `REWARD_GRANT` 分录与 `GIFTED` Lot；在用户欠额期间发放绝不抵扣欠额 |
| **I-FLOW-05** | P0 | **退款 & PR #46 兼容** | 1) 正常用户执行 `POST /api/recharge/chargeback`；2) PR #46 `POST /api/admin/finance/store-refunds` 登记商店退款（含已注销墓碑账号） | 1) 产生 `REFUND_CLAWBACK`、欠额单、`NEGATIVE_BALANCE` 风险事件、审计哈希链；2) `store-refunds` 返回 `balanceEffect: 'NONE'`，不动余额，但可顺着 `eventId` 查出下游流向；冷却期账号调用 `chargeback` 返回 `409 DELETION_FUNDS_FROZEN` |
| **I-FLOW-06** | P0 | **提现** | 1) 普通用户调 `POST /api/wallet/withdraw-requests` 维持 `503 WITHDRAWAL_WORKFLOW_UNAVAILABLE`；2) 对存在待审提现单的陪玩执行 `POST /api/admin/operations/withdrawals/:id/review` (`APPROVE` 与 `REJECT`) | `APPROVE` 单事务写入 `WITHDRAW_SETTLE` + 陪玩 `DiamondLot` FIFO 边，余额与流水严格相等；`REJECT` 不扣减余额 |
| **I-FLOW-07** | P1 | **后台调账原子性** | `POST /api/admin/operations/users/:id/wallet-adjust` 同请求修改 `coinDelta` 与 `diamondDelta`；构造钻石不足使第二步失败，以及 `coinBucket: 'PURCHASED'` 补发 | 任一校验/落盘失败时**两者同时回滚**，绝不留半写状态；调钻分录独立记 `ADMIN_ADJUST(currency:'DIAMOND')`，不再混入 `INCOME`/`WITHDRAW` |
| **I-FLOW-08** | P0 | **改区与注销联动（含第 3 条拍板规则）** | 1) 欠额用户尝试改区审批与账号注销申请；2) 7 天注销冷静期内新产生欠额后到期触发 `executeDue` | 1) 改区审批返回 `409 REGION_BALANCE_INVALID`；注销申请返回 `409 DELETION_BLOCKED_BY_DEBT`；2) 冷静期新欠额到期**不执行注销**，自动转入现有后台注销冲突队列（`GET /api/admin/account-deletion/conflicts`，`reason: 'DELETION_BLOCKED_BY_DEBT'`）；还清欠额后恢复正常 |

### 2.2 并发、幂等与故障恢复（`tests/integration/asset-ledger-concurrency.spec.ts`）

| 用例 ID | 优先级 | 场景与步骤 | 预期结果与断言 |
| --- | --- | --- | --- |
| **I-CONC-01** | P0 | 对同一 `PENDING` 充值单并发发送 5 个 `POST /api/recharge/verify`（同 `transactionId`） | 仅 1 个入账成功，其余返回 `409 RECHARGE_VERIFICATION_BUSY` 或 `alreadyProcessed: true`；账本仅 1 条 `RECHARGE` 分录与 1 个 Lot |
| **I-CONC-02** | P0 | 对同一 `transactionId` 并发/重复发送 `POST /api/recharge/chargeback` 与 `POST /api/admin/finance/store-refunds` | 仅扣账/记账一次，不重复制造双倍 `DebtObligation`；同 `eventId` 复查幂等返回 `200`，不同订单复用同 `eventId` 返回 `409 STORE_REFUND_EVENT_CONFLICT` |
| **I-CONC-03** | P0 | 用户处于 `recoverableDebt = 50` 状态，并发发起 `POST /api/recharge/verify`（充 100 还债）与 `POST /api/orders`（下单 20） | 无论调度先后：要么下单在还债前被 `409 WALLET_PURCHASED_DEBT_BLOCKED` 拒绝，要么下单在还债后成功冻结 `20`；最终 `assertLedgerInvariants` 100% 通过 |
| **I-CONC-04** | P1 | 同一 `requestId` 并发发起 3 次 `POST /api/orders`（同参数 vs 不同参数） | 同参数仅冻结 1 次并返回同一 `order.id`；不同参数返回 `409 ORDER_REQUEST_MISMATCH` 且不额外冻结 |
| **I-CONC-05** | P0 | 模拟持久化失败（将 `STORAGE_DATA_DIR` 设为不可写或故障注入），依次尝试充值、下单、退款、后台调账 | 每次接口返回 `500/503`，内存与磁盘状态零污染；恢复可写并重启服务后，启动加载成功且 `invariants/check` 返回 `balanced: true` |

### 2.3 退款追溯全链路与欠额抵扣（`tests/integration/asset-ledger-trace.spec.ts`）

| 用例 ID | 优先级 | 场景与步骤 | 预期结果与断言 |
| --- | --- | --- | --- |
| **I-TRACE-01** | P0 | **全链路多跳综合测试**：<br>1. 买家 `u_buyer` 充值 `R1 = 100`（`txn_r1`）并触发关联活动奖励 `RW1 = 20`（`REWARD_LINK`）；<br>2. 买家再充值 `R2 = 50`；<br>3. 买家对陪玩 `C1` 下单 `O1 = 80` 并完单（消耗 `RW1:20 + R1:60`，`C1` 获 `80` 钻）；<br>4. 买家向 `C2` 送礼 `G1 = 40`（消耗 `R1:40`，`C2` 获 `40` 钻）；<br>5. 陪玩 `C1` 审批提现 `W1 = 60` 钻；<br>6. 对 `txn_r1` 执行 `POST /api/recharge/chargeback`（`R1` 已花完 `100`，但用户还剩 `R2:50`，故收回 `R2:50`、新增欠额 `50`）；<br>7. 调用 `GET /api/admin/finance/refunds/txn_r1/trace` | 1. `recharge.originLotId === lot_R1`；<br>2. `refundSummary`: `reclaimedFromOriginLot=0, reclaimedFromOtherLots=50, debtCreated=50, debtRemaining=50`；<br>3. `downstream.orders` 精准包含 `O1`（`fundedByOriginLotCoins=60, derivedDiamonds=60`）及其陪玩提现 `W1`；<br>4. `downstream.gifts` 精准包含 `G1`（`fundedByOriginLotCoins=40, derivedDiamonds=40`）；<br>5. `downstream.linkedRewards` 精准包含 `RW1(20)` 且标明已消耗于 `O1`；<br>6. `invariantCheck.balanced === true`（`spentOrders(60) + spentGifts(40) === 100`） |
| **I-TRACE-02** | P0 | 对 I-TRACE-01 的同一退款，分别以 `rechargeOrderId`、`transactionId`、`refundLedgerEntryId` 以及 PR #46 `storeRefundEventId` 调用 `GET /api/admin/finance/refunds/:lookupId/trace` | 4 种入口返回完全一致的追溯主体与 `graph` 节点/边集合 |
| **I-TRACE-03** | P0 | 承接 I-TRACE-01（欠额 `50`），买家先后充值 `R3(20)`、`R4(50)`，调用 `GET /api/admin/finance/users/:id/debts` 与 `GET /api/admin/finance/users/:id/ledger` | `debts` 显示 `status='SETTLED'`, `repayments` 含 `[R3:20, R4:30]`；`ledger` 显示对应 `RECHARGE` + `DEBT_REPAY` 成对分录且 `reconciliation.balanced === true`；最终 `purchasedAvailable=20, recoverableDebt=0` |
| **I-TRACE-04** | P1 | 在途冻结订单 `O_held(30)` 占用 `lot_R1(30)` 时发生 `R1` 退款，分别在 `O_held` 冻结中、取消释放后、或完单后调用 `trace` | 冻结中归入 `downstream.heldOrders`；取消释放后自动抵扣欠额并在 `repayments` 可见；完单后归入 `downstream.orders` 并关联陪玩钻石 |

### 2.4 权限控制与跨用户隔离（`tests/integration/asset-ledger-authz.spec.ts`）

| 用例 ID | 优先级 | 角色 / 请求 | 预期结果 |
| --- | --- | --- | --- |
| **I-AUTH-01** | P0 | 未携带 Token 访问 `/api/wallet/balance`、`/api/wallet/transactions` 及所有 `/api/admin/finance/*` | 全部返回 `401 AUTH_UNAUTHORIZED` |
| **I-AUTH-02** | P0 | 普通用户 `user_A` 访问 `/api/wallet/transactions`（并尝试附带 `?userId=user_B`） | 严格忽略查询参数中的他人 `userId`，仅返回 `user_A` 本人流水，零越权泄露 |
| **I-AUTH-03** | P0 | 普通用户 `user_A` 访问 `GET /api/admin/finance/users/:id/ledger`、`/debts`、`/refunds/:id/trace`、`/invariants/check` | 全部返回 `403 AUTH_ADMIN_ONLY` |
| **I-AUTH-04** | P0 | `CONTENT_ADMIN` 与 `RISK_ADMIN`（均无 `FINANCE_RECON`）访问上述 4 个财务只读接口 | 全部返回 `403 AUTH_PERMISSION_DENIED` |
| **I-AUTH-05** | P0 | `FINANCE_ADMIN`（有 `FINANCE_RECON` + `RECHARGE_MANUAL`）与 `SUPER_ADMIN` 访问上述接口；另建仅有 `FINANCE_RECON` 无 `RECHARGE_MANUAL` 的管理员调用 `POST /api/recharge/chargeback` | 只读查询均 `200 OK`；缺少 `RECHARGE_MANUAL` 调用写接口返回 `403 AUTH_PERMISSION_DENIED` |
| **I-AUTH-06** | P1 | 合法管理员查询不存在的 `userId` / `lookupId`，或传入畸形参数（`pageSize=99999`、`start=abc`、`category=INVALID`） | 返回规范 `404 ADMIN_USER_NOT_FOUND` / `404 REFUND_TRACE_NOT_FOUND` / `400 LEDGER_QUERY_INVALID`，不泄露内部异常堆栈 |

### 2.5 PostgreSQL 严格镜像验证（CI `postgres` job：`tests/integration/pg-import.spec.ts` 扩展）

| 用例 ID | 优先级 | 场景与步骤 | 预期结果与断言 |
| --- | --- | --- | --- |
| **I-PG-01** | P0 | 生成包含全部 4 张新账本表 + 欠额 + 退款追溯边的 `v15` 快照，连续 2 次调用 `importSnapshot(prisma, snapshot)` | 第 1 次全表精确入库（`Decimal(30,12)` 零精度损失）；第 2 次幂等匹配 `inserted === 0`；字段冲突直接回滚报错 |
| **I-PG-02** | P0 | 传入破坏 INV-1（余额 ≠ 流水加总）或 `seq` 断裂的 `v15` 快照调用 `importSnapshot` | 导入器在提交前运行不变量校验并拒绝回滚，数据库保持干净 |
| **I-PG-03** | P0 | 在 PostgreSQL 中读取已导入的 4 张新表并核对每用户 `SUM(deltas)` 与 `"Wallet"` / `"DiamondWallet"` 表记录 | 100% 匹配，零偏差 |

---

## 3. E2E 与三语 / 后台截图验收用例（建议落地：`tests/e2e/asset-ledger.spec.ts`）

> 沿用 `docs/testing/regions/README.md` 的浏览器实测规范：基于一次性真实后端（无 API Mock），视口覆盖移动端（`390x844`，校验无横向滚动溢出）与后台桌面端（`1440x900`）。

### 3.1 用户端三语（English / العربية RTL / Türkçe）验收用例

| 用例 ID | 覆盖语言 | 页面路径与操作流程 | 核心 UI / 文案 / 交互断言 | 验收截图输出 |
| --- | --- | --- | --- | --- |
| **E2E-USER-01** | `en`, `ar` (RTL), `tr` | 构造欠额 `80` + 赠币 `30` 用户 → 登录进入钱包首页（`WalletView`）→ 打开流水历史（`History`） | ① 可用显示 `0`、余额下一行欠款提示（欠额 `80`，新充值自动还款），拆分显示「已购 0 · 赠送 30」（PR #54 从简）；② 历史页显示 `REFUND` 扣回与欠额记录；③ **无原始错误码/英文泄露/中文泄露**；④ `ar` 保持 `dir="rtl"` 且图标/数字无重叠溢出；⑤ 日期统一公历（`gregory`） | `docs/testing/asset-ledger/screenshots/wallet-debt-ledger-{en,ar,tr}.png` |
| **E2E-USER-02** | `en`, `ar` (RTL), `tr` | 欠额 `80` 状态下进入下单确认页（`OrderConfirmView`）点击提交订单 | 消费被后端 `409` 拦截，前端展示本地化「请先充值抵扣待追偿欠额」提示，不展示原始 `WALLET_PURCHASED_DEBT_BLOCKED` 键名 | 复用或校验下单阻断横幅断言 |
| **E2E-USER-03** | `en`, `ar` (RTL), `tr` | 用户发起 Sandbox 充值 `50` 金币（不足还清 `80`）→ 刷新钱包与流水历史 | ① 欠额更新为 `30`，仍显示一行欠款提示；② 流水历史清晰展示「充值 `+50`」与「自动抵扣待追偿欠额 `-50`（剩余欠额 `30`）」；三语文案完整无截断 | `docs/testing/asset-ledger/screenshots/wallet-repay-partial-{en,ar,tr}.png` |
| **E2E-USER-04** | `en`, `ar` (RTL), `tr` | 用户再次 Sandbox 充值 `50` 金币（抵清剩余 `30`，余 `20` 可用）→ 刷新钱包与流水历史 → 下单消费 `15` 金币 | ① 欠款提示消失，钱包恢复显示已购 `20` + 赠币 `30`；② 流水展示「充值 `+50`」与「自动抵扣欠额 `-30`（欠额已清零）」；③ 重新下单 `15` 成功（先花赠币，赠币剩 `15`） | `docs/testing/asset-ledger/screenshots/wallet-repay-cleared-{en,ar,tr}.png` |

| **E2E-USER-05** | `en`, `ar` (RTL), `tr` | 欠额用户进入「设置 → 注销账号」页面，查看欠额拒登提示并点击「联系客服」入口 | ① 明确提示未结清欠款并禁用提交注销按钮；② 点击客服入口直接跳转至 PR #49 客服工单/反馈提交页；③ 三语自然表达无英文/中文/错误码泄露，`ar` 保持 `dir="rtl"` | `docs/testing/asset-ledger/screenshots/deletion-blocked-debt-{en,ar,tr}.png` |

### 3.2 中文运营后台验收用例

| 用例 ID | 角色 | 页面与操作流程 | 核心 UI / 功能断言 | 验收截图输出 |
| --- | --- | --- | --- | --- |
| **E2E-ADMIN-01** | `FINANCE_ADMIN` / `SUPER_ADMIN` | 登录后台 → 财务/用户账本页 → 按 `userId` 搜索目标用户 | 展示 7 科目余额总览卡片、「账本核对一致」绿色状态徽章、按 `seq` 倒序的不可变流水表（含类型筛选、时间范围、批次关联标识）；全中文界面无英文 raw enum 裸露 | `docs/testing/asset-ledger/screenshots/admin-user-ledger-zh.png` |
| **E2E-ADMIN-02** | `FINANCE_ADMIN` / `SUPER_ADMIN` | 进入后台「待追偿欠额」列表页 → 按状态筛选 → 展开某用户欠额单 | 准确展示原充值单、原始欠额、已抵扣、待追偿余额、状态（待追偿 / 部分抵扣 / 已结清）及展开后的逐笔抵扣充值记录 | `docs/testing/asset-ledger/screenshots/admin-debt-list-zh.png` |
| **E2E-ADMIN-03** | `FINANCE_ADMIN` / `SUPER_ADMIN` | 进入后台「退款资金追溯」页 → 输入充值单号或渠道交易号点击查询 | 完整展示原充值信息、收回与欠额摘要、下游受影响订单（含陪玩与衍生钻石）、送礼、关联活动奖励、陪玩提现列表，以及底部「资金守恒核对通过（100 / 100 金币）」 | `docs/testing/asset-ledger/screenshots/admin-refund-trace-zh.png` |
| **E2E-ADMIN-04** | `SUPER_ADMIN` / `RISK_ADMIN` | 冷静期内新产生欠额且到期后，登录后台进入「风控事件 → 账号注销冲突审核队列」 | 队列中展示该用户，明确标注原因「存在未结清待追偿欠额」，账号未被匿名化注销，并提供跳转财务核对/账本排查操作 | `docs/testing/asset-ledger/screenshots/admin-deletion-debt-conflict-zh.png` |
| **E2E-ADMIN-05** | `CONTENT_ADMIN` | 以无 `FINANCE_RECON` 权限的管理员登录后台 | 侧边栏/菜单隐藏财务账本与退款追溯入口；直接调用接口返回 `403`，界面显示无权限提示 | 无额外截图（断言通过） |

---

### 受限会话与阿语金额复验

- I-AUTH：冻结与风控暂挂后，旧 JWT、旧版会话的业务访问与下单均为 401，刷新失败，资金及流水不变。解限后重新登录可下单。无欠额账号可凭独立凭证申请注销和撤销。
- E2E-RTL：阿语已购行显示 `-80`，还款后为 `-30`，逐字符检查负号和数字的横坐标，见[验证记录](reconciliation.md)。

## 4. 实施阶段标准验证与截图复现命令

账本单测集中在 `tests/unit/asset-ledger.spec.ts`，跨模块与 HTTP 测试在 `tests/integration/asset-ledger.spec.ts`。PG 集成另需全新隔离库，设置 `PG_IMPORT_TEST_URL` 和 `PG_READY_TEST_URL`，先在该库应用 Prisma 迁移。截图文件名中 `wallet-` 是钱包页，`history-` 是对应的流水页。三语浏览器用例在隔离快照中构造历史完单和冷静期冲突，调用真实拒付接口，再通过两次沙盒充值部分还款、结清。送礼只测领域记账，卡 E 的送礼接口和产品入口未开通。

在隔离副本上执行 `pnpm exec tsx scripts/ledger-migration.ts --file <副本路径>` 预演。加 `--apply` 生成同目录的 `.v14-manifest.json` 并原子替换副本。清单内含完整原数据，须按原数据级别保护，不上传。用 `--rollback --manifest <清单路径> --apply` 对原文件路径回滚，目标有后续变更时拒绝覆盖。

```sh
pnpm install --frozen-lockfile
pnpm exec prisma generate
pnpm validate
pnpm lint
pnpm test:unit --maxWorkers=2 --minWorkers=1
pnpm test:integration --maxWorkers=1 --minWorkers=1
pnpm build
pnpm test:e2e --workers=1
LEDGER_CAPTURE_EVIDENCE=1 pnpm exec playwright test tests/e2e/asset-ledger.spec.ts --workers=1
```
