# 账号注销 · 技术文档

> 最后核对：到期清除（2026-12-30，待审核）

## 欠款与客服入口

欠款提示在 `client/components/AccountDeletion.tsx` 里渲染为一行 `<p role="alert">`，末尾「联系客服」为文字链接（普通会话 `navigateTo('FEEDBACK')`，受限会话 `mailto:`）。普通登录用户可从欠额提示打开站内工单。冻结或风控暂挂账号重新登录后只能申请注销，提示中的链接打开邮件客户端，收件人为 support@le3eb.club。冷静期内的拒付仍可产生欠款，到期转人工复核。

`FROZEN`、`RISK_HOLD` 重新登录签发 600 秒的 `request-deletion`，仅可预览、发码和申请。工单读写要求普通业务凭证。账号状态变更后，旧普通凭证失效，重新登录领取对应的专用凭证。冷静期仅可用独立凭证撤销。预览、发码及提交优先检查欠款，保留已有复核记录。后两者返回 409 `DELETION_BLOCKED_BY_DEBT`。

## 概览

注销是挂在现有用户记录上的生命周期（`user.deletion` / `user.deletionReview`），不另建任务表。所有变更走 `createAccountDeletion` 里的 `atomic()`：先 `structuredClone(state)`，同步执行，再一次 `persist()`；失败时原地 `restore()`（跳过 `Object.freeze` 的 `moneyPolicy` 快照）。后台定时器每分钟扫描到期申请并执行。

```mermaid
flowchart LR
  A[GET /api/account/deletion 预览+revision] --> B[POST /code 邮箱验证码]
  B --> C[POST /api/account/deletion]
  C -->|check+revision 一致| D[user.deletion 冷静期 7 天<br/>authVersion+1 清 sessions]
  C -->|DELETION_ASSETS_CHANGED| X[deletionReview REQUEST + 风险事件]
  D -->|登录| E[cancel-deletion token] --> F[POST /cancel]
  D -->|到期 timer executeDue| G{check + 快照一致?}
  G -->|否| Y[deletionReview EXECUTION 冲突队列]
  G -->|是| H[ACCOUNT_FORFEIT / 墓碑 / 清正文 / avatarCleanupPending]
  Y -->|RISK_REVIEW retry| G
```

## 前端

| 文件 | 作用 |
| --- | --- |
| `client/original/pages/SettingsPage.tsx` | 设置页「注销账号」按钮，`deleting` 时渲染 `AccountDeletion` |
| `client/components/AccountDeletion.tsx` | `AccountDeletion`（预览、勾选、发码、提交；头部 `PageHeader`，发码是验证码输入框旁的文字按钮，余额是三行 `dl`）、`DeletionCancellation`（冷静期登录后的撤销页） |
| `client/components/accountDeletionCopy.ts` | 英 / 阿 / 土文案，含 `deletedAccount`、`deletedMessage`、`deletedPost`、`deletedComment`、`deletedReview` |
| `client/components/auth/WelcomeAuth.tsx` | 登录返回 `kind: 'deletion'` → 撤销页；`kind: 'deletion-request'` → 受限账号注销页 |
| `client/services/businessApi.ts` | `deletionPreview`、`sendDeletionCode`、`requestDeletion`、`cancelDeletion`；类型 `DeletionLogin`、`DeletionRequestLogin`（a8062f7 起定义移到 `shared/contracts.ts`，此处重新导出，网页与 App 共用） |
| `admin/AdminWorkbench.tsx` | `activeNav === 'risks'` 下的「账号注销冲突审核队列」 |
| `admin/services/adminApi.ts` | `listDeletionConflicts`、`retryDeletionConflict` |

## 后端接口

| 方法 | 路径 | 作用 | 鉴权 | 主要错误码 |
| --- | --- | --- | --- | --- |
| GET | `/api/account/deletion` | 返回 `balance`、`diamonds`、`frozenCoins`、`revision`、`blocker`、`reviewRequired`、`coolingDays: 7` | 普通登录或 `request-deletion` token | 409 `DELETION_ACCOUNT_RESTRICTED` |
| POST | `/api/account/deletion/code` | 向账号邮箱发注销验证码（purpose `delete:<userId>`） | 同上 | 429 `AUTH_EMAIL_CODE_COOLDOWN`；503 `AUTH_MAIL_UNAVAILABLE`；409 `DELETION_MANUAL_REVIEW_REQUIRED`/`DELETION_ACCOUNT_CHANGED` |
| POST | `/api/account/deletion` | `{code, confirmCoins:true, abandonDiamonds, diamondBalance, assetRevision?}`，成功 202 返回 `deletion` | 同上 | 422 `DELETION_CONFIRMATION_REQUIRED`；401 `AUTH_EMAIL_CODE_INVALID`；409 `DELETION_PENDING_ORDER`/`_WITHDRAWAL`/`_PAYMENT`/`_REGION_CHANGE`/`DELETION_HELD_FUNDS`/`DELETION_INVALID_FUNDS`/`DELETION_BLOCKED_BY_DEBT`/`DELETION_ASSETS_CHANGED`/`DELETION_BALANCE_CHANGED`/`DELETION_DIAMOND_CONFIRMATION`/`DELETION_ALREADY_REQUESTED`；503 `DELETION_SAVE_FAILED` |
| POST | `/api/account/deletion/cancel` | 撤销 | `cancel-deletion` token（Bearer） | 401 `AUTH_UNAUTHORIZED`；409 `DELETION_CANCELLATION_EXPIRED` |
| GET | `/api/admin/account-deletion/conflicts` | 冲突队列：确认快照 vs 实时快照、`blocker`、`reconciliationRequired`、`observedRevision` | `RISK_REVIEW` | — |
| POST | `/api/admin/account-deletion/conflicts/:userId/retry` | `{observedRevision}`，复核后重试；EXECUTION 阶段会立即 `executeDue()` | `RISK_REVIEW` | 422 `DELETION_REVIEW_INVALID`；409 `DELETION_REVIEW_NOT_FOUND`/`DELETION_REVIEW_STALE`/`DELETION_RECONCILIATION_REQUIRED` |

相关拦截：`/api/admin/risk-events/:id/resolve` 对 `ACCOUNT_DELETION_CONFLICT` 返回 409 `DELETION_CONFLICT_USE_REVIEW_QUEUE`（`backend/routes/adminReview.ts`）；钱包调整、发券（`adminOperations.ts`）、优惠券发放（`ops.ts`）、`/api/recharge/chargeback`（`finance.ts`）对注销中 / 已注销账号返回 409 `DELETION_FUNDS_FROZEN`；改账号状态、改资料返回 409 `DELETION_ACCOUNT_LOCKED`。

## 数据结构

- `user.deletion`（`backend/domain/types.ts`）：`requestId`、`requestedAt`、`executeAfter`、`confirmedDiamonds`、`assetSnapshot{coins, diamonds, revision}`、`communityMediaIds`、`anonymizedAt`、`retentionReviewRequired`、`avatarCleanupPending`、`forfeited`、`retention`（到期清除的记录，见「到期清除」）。
- `user.deletionReview`：`phase: REQUEST | EXECUTION`、`reason`、`expectedRevision`、`observedRevision`、`createdAt`、`riskEventId`、`requestId?`。
- 内容标记：消息 `deletedAt`（正文置空）；动态 / 评论 / 评价 `accountDeletedAt`。社区接口把带 `accountDeletedAt` 的帖子和评论直接过滤（列表不返回、详情 404、评论不计数、不留 tombstone），见 `backend/routes/community.ts` 的 `visiblePost` / `visibleComment` / `describe`。
- 流水类型 `ACCOUNT_FORFEIT`（每个非零币种一条，id `forfeit_<requestId>_<COIN|DIAMOND>`）；风险事件类型 `ACCOUNT_DELETION_CONFLICT`。
- 墓碑：`username: 'Deleted account'`、`email: deleted-<uuid>@deleted.invalid`、`passwordHash: ''`、`accountStatus: 'FROZEN'`，仅保留 `id`、`createdAt`、`authVersion`、`tokenEpoch`、`region`、`deletion`。
- JSON schema v15（`backend/state/jsonState.ts`，v12→v13→v14→v15 顺序升级）；Prisma `User.deletion`、`User.deletionReview`（Json）；迁移目录 `prisma/migrations/20261212053000_regions_and_account_deletion`。

## 关键流程与规则在代码里的位置

| 规则 | 位置 |
| --- | --- |
| 冷静期常量 7 天 | `backend/domain/accountDeletion.ts`:`COOLING_MS` |
| 预览与 revision（钱包、订单、提现、PENDING/PAID 充值、待审改区） | `accountDeletion.ts`:`preview` |
| 阻塞条件（欠额 → `DELETION_BLOCKED_BY_DEBT`） | `accountDeletion.ts`:`check` |
| 申请、作废会话 | `accountDeletion.ts`:`request` |
| 撤销 | `accountDeletion.ts`:`cancel` |
| 到期执行、作废、墓碑、清正文 | `accountDeletion.ts`:`executeDue` |
| 冲突入队（去重） | `accountDeletion.ts`:`conflict` |
| 运营重试 | `accountDeletion.ts`:`review` |
| 头像 / 动态媒体清理（带重试） | `accountDeletion.ts`:`cleanupAvatars`；`backend/storage/accountAvatars.ts`:`purgeAccountAvatars` |
| 定时器（启动时 + 每 60 秒） | `backend/server.ts`:`executeAccountDeletions` |
| 登录时发受限 token | `backend/routes/auth.ts`:`issueSessionForUser`（`restricted()`） |
| token 签发 / 校验（10 分钟） | `backend/auth/tokens.ts`:`signCancellationToken`、`verifyCancellationToken`、`signDeletionRequestToken`、`verifyDeletionRequestToken` |
| 验证码 TTL 5 分钟、冷却 60 秒 | `backend/auth/emailCode.ts`:`EMAIL_CODE_TTL_SEC`、`EMAIL_CODE_COOLDOWN_SEC` |
| 生命周期审计 | `backend/domain/lifecycleAudit.ts`:`appendLifecycleAudit` |
| 业务不可用判断 | `accountDeletion.ts`:`unavailableForBusiness` |

## 到期清除

规则和对照表见[到期清除说明](../../account-deletion-retention.md)。

- 领域：`backend/domain/accountRetention.ts`。`RETENTION_CATEGORIES` 是登记表，每类数据一项：`id`、`tier`（`PROFILE_30D` / `SECURITY_1Y` / `FINANCIAL_5Y` / `RETAINED` / `UNASSIGNED`）、`action`（`DELETE` / `DEIDENTIFY` / `SEAL` / `KEEP` / `TBD`）、`status`（`ACTIVE` / `RETAINED` / `PENDING_INTEGRATION`）、`anchor`、`plan()`。`plan()` 返回到期条数、等别人的条数、需人工处理的条数、可选的删文件步骤和同步的状态修改步骤。
- 文件：`backend/storage/retentionFiles.ts`（本地目录和对象存储的计数、删除；运行汇总文件 `retention-runs.json`；最旧快照天数）。
- 路由：`backend/routes/accountRetention.ts`。定时器在 `backend/server.ts`（启动时一次，之后每 24 小时）。
- 账号上的记录：`user.deletion.retention`（`hold`、`retain`、`profileFilesPurgedAt`、`uploadLeftoversPurgedAt`、`deviceBanKeys`、`sealedAuditIds`）。存在已有的 `deletion` JSON 字段里，不升数据版本号。优惠券去标识把 `CouponGrant.userId` 改为可空，迁移 `prisma/migrations/20261230090000_coupon_grant_optional_user`；`scripts/pg-snapshot-schema.ts` 已重新生成。
- 设备封禁：注销生效时如果该设备有封禁，`executeDue` 在 `deletion.retention.deviceBanKeys` 里留一个单向哈希，用来在到期后找到并删除它。到期日是注销生效日和封禁创建日里较晚的一天加 1 年；多个已注销账号留有同一个哈希时按最晚的生效日算，一轮里只计一次。封禁删除时所有账号上的哈希一并去掉，封禁的审计日志同时封存。
- 审计封存：封存的日志编号记在 `deletion.retention.sealedAuditIds`，日志行本身不改。`backend/routes/adminAccess.ts` 的审计列表、报表、导出和后台首页对非超级管理员（`adminRoleTemplate !== 'SUPER_ADMIN'`）过滤这些编号。
- 审计动作：`ACCOUNT_RETENTION_PURGED`、`ACCOUNT_RETENTION_HELD`、`ACCOUNT_RETENTION_RETAIN_SET`、`ACCOUNT_RETENTION_RETAIN_CLEARED`。

| 方法 | 路径 | 作用 | 鉴权 | 主要错误码 |
| --- | --- | --- | --- | --- |
| GET | `/api/admin/account-deletion/retention` | 返回 `enabled`、`categories[]`（`id`、`tier`、`action`、`status`、`anchor`）、`holds[]`（`userId`、`reasons[]`、`since`、`retain`）、`runs[]`（最近 20 条汇总） | `RISK_REVIEW` | — |
| POST | `/api/admin/account-deletion/retention/preview` | 立即预演一轮，只统计不清除，返回汇总并记入 `runs` | `RISK_REVIEW` | 409 `RETENTION_RUN_IN_PROGRESS` |
| PUT | `/api/admin/account-deletion/retention/holds/:userId` | `{retain:true, reasonCode, note?}` 标保留；`{retain:false}` 取消。`reasonCode` 为 `LEGAL` / `DISPUTE` / `INVESTIGATION` / `OTHER`，`note` 最长 200 字 | `RISK_REVIEW` | 422 `RETENTION_HOLD_INVALID`；404 `RETENTION_ACCOUNT_NOT_FOUND`；503 `RETENTION_SAVE_FAILED` |

没有「立即清除」的接口：清除只在定时运行里发生，而且只在开关打开时。

汇总字段：`id`、`mode`（`DRY_RUN` / `PURGE`）、`trigger`（`TIMER` / `ADMIN`）、`startedAt`、`finishedAt`、`accountsScanned`、`accountsHeld`、`accountsPurged`、`accountsFailed`、`accountsInvalidDates`、`clockGuard`（`null` / `BACKWARD` / `JUMP`）、`holds{原因: 数量}`、`oldestSnapshotDays`、`categories{编号: {tier, action, status, dueAccounts, dueItems, heldItems, deferredItems, reviewItems, purgedItems, failedAccounts}}`。`dueItems` 不含被暂缓的账号，它们的条数在 `heldItems`；`deferredItems` 是等另一个仍有效账号的条数；`reviewItems` 是需人工处理的条数（满 1 年仍未结的工单、举报、申诉，日期不可用的记录，附件地址不属于本人的记录）。

暂缓原因：`OPEN_DISPUTE`、`UNSETTLED_ORDER`、`OUTSTANDING_DEBT`、`UNPAID_WITHDRAWAL`、`PENDING_PAYMENT`、`HELD_FUNDS`、`OPEN_RISK_EVENT`、`OPEN_REPORT`、`ADMIN_RETAIN`、`INVALID_DATES`。

推送：`backend/domain/devicePush.ts` 的 `save()` 以最新一条系统通知为标记判断有没有新通知。标记被删除（例如清除收件箱）时改按时间判断，不再把旧通知重发一遍。

测试：`tests/unit/account-retention.spec.ts`（各期限边界前后、暂缓、重跑、中断、金额和账本不变、单账号出错不中断、日期不可用、时钟保护、设备封禁起算、审计封存范围）、`tests/unit/account-retention-copy.spec.ts`（三语期限一致）、`tests/integration/account-retention.spec.ts`（开关默认关、接口、权限、封存日志可见范围、文件清除）。全部使用模拟数据。

## 配置与环境变量

`ACCOUNT_RETENTION_PURGE_ENABLED`（默认 `false`）：到期清除的开关。关着时每天只做预演。

其余依赖：`JWT_SECRET`（签受限 token）、`RESEND_API_KEY`、`AUTH_EMAIL_FROM`（发验证码邮件，`backend/auth/emailCode.ts`）、`S3_*`（头像 / 媒体清理）、`STORAGE_DATA_DIR`、`STORAGE_SNAPSHOT_KEEP`（快照保留份数，快照里可能含注销前原文）。

## 测试

- 单元：`tests/unit/account-deletion.spec.ts`、`tests/unit/account-deletion-tokens.spec.ts`、`tests/unit/account-avatar-cleanup.spec.ts`、`tests/unit/store-refund.spec.ts`
- 集成：`tests/integration/account-deletion.spec.ts`
- E2E：`tests/e2e/account-deletion.spec.ts`
- 截图：`docs/testing/account-deletion/screenshots/`

## 相关 PR 与设计文档

- PR #46（`sogeryou/account-deletion`，schema v14），依赖 PR #47（区 / 钱包分桶）。
- [运营与保留清单](../../account-deletion-operations.md)
- [设计](../../superpowers/specs/2026-12-11-account-deletion-design.md)
- [实施计划](../../superpowers/plans/2026-12-11-account-deletion.md)、[维护计划](../../superpowers/plans/2026-12-11-account-deletion-maintenance.md)
- [验收](../../testing/account-deletion/verification.md)
- PR #44（App 第一阶段登录对注销状态的处理，已合入 main a8062f7）：[App 技术文档](../mobile-app/tech.md)
- 相关板块：[账号与登录](../auth/tech.md) · [钱包](../wallet/tech.md) · [资产账本](../asset-ledger/tech.md) · [用户分区](../regions/tech.md) · [后台管理](../admin/tech.md) · [法务](../legal/tech.md) · [数据存储](../data-storage/tech.md)

## 已知限制 / 待确认

- 单写进程 JSON；`atomic` 对整个 state 做 `structuredClone`，数据量大时的性能：待确认。
- `retentionReviewRequired` 永远为 true，系统不宣称「已完全删除」。工单、举报、订单争议文字、审计日志现在由到期清除按期限处理（见上）；JSON 快照、S3 历史版本 / CDN、PG 镜像、外部备份仍不在自动清理范围。
- 发码限流器与验证码存储是进程内（`localAuthRateLimiter`、`localVerificationCodeStore`），重启后清空。
- App 端注销界面未实现。App 第一阶段（PR #44，已在 main）对 `kind: 'deletion'` 只展示 `executeAfter` 并用 `mobile/src/lib/web-links.ts:openWebPath('/')` 打开网站首页（`mobile/src/lib/login-result.ts:loginDestination` → `'web'`），`deletion-request` → `'blocked'`；不保存 `cancellationToken` / `deletionToken`，不调用 `/api/account/deletion/*`。`/api/auth/welcome/email` 对注销中 / 冻结账号会先删除随请求带来的 `googleTicket` / `appleTicket` 再返回受限结果，不绑定新身份。到期执行的 tombstone 会清掉 `googleSubject` 与 `appleSubject`（`backend/domain/accountDeletion.ts` 重建用户对象）。
