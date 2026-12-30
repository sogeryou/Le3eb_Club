# 数据存储 · 技术文档

> 最后核对：单余额与运营转区分支（2026-12-14，待审核）

## 概览

业务真相源是单个 JSON 文件 `storage.json`，由唯一 Express 进程在启动时 `loadState()` 读入内存、逐级 `migrateState()` 升级到 `STORAGE_SCHEMA_VERSION = 16`，之后每次变更调用 `saveState()` 原子整写（临时文件 + `rename`）。每小时检查一次，按 UTC 日写卷内快照；可选把完成快照以内容摘要为键上传到私有 R2/S3。Prisma/Postgres 是 v11→v16 的**关系型镜像**：有完整 schema 与迁移，可用 `pnpm db:import-json` 离线导入核对，运行时只做 `/ready` 的 `SELECT 1` 探针，**不承担业务读写**（`backend/repos/README.md`）。图片走 S3 兼容对象存储（预签名 PUT），未配置时开发环境落本地卷。

```mermaid
flowchart LR
  API[Express 单进程] -- loadState/migrateState --> J[(storage.json v16)]
  API -- saveState 原子写 --> J
  J -- 每小时/UTC 日 --> S[snapshots/storage-YYYY-MM-DD.json ×14]
  S -- STORAGE_BACKUP_ENABLED --> R2[(私有桶 backups/...)]
  J -. 离线 pnpm db:import-json .-> PG[(Postgres 镜像)]
  API -- /ready SELECT 1 --> PG
  Client -- 预签名 PUT --> R2b[(桶 uploads/<userId>/...)]
```

## 前端

无专属页面。相关调用：头像上传（注册页、设置页）、工单/举报/争议附件上传，均调用下表接口；前端调用封装在 `client/services/businessApi.ts`。

## 后端接口

| 方法 | 路径 | 作用 | 鉴权 | 主要错误码 |
| --- | --- | --- | --- | --- |
| POST | `/api/uploads/signed` | 按 `purpose`（`avatar` / `report_attachment` / `ticket_attachment`）签发预签名 PUT | 登录 | `UPLOAD_MIME_INVALID` 400、`AVATAR_STORAGE_UNAVAILABLE` 503、`REPORT_STORAGE_UNAVAILABLE` 503 |
| PUT | `/api/uploads/dev-put` | 无 S3 时的开发本地上传 | 登录 | 同上 |
| POST | `/api/uploads/commit` | 校验大小/MIME/文件头后写入资料头像 | 登录 | `UPLOAD_FORBIDDEN` 403、`AVATAR_UPLOAD_UNVERIFIED` 422、`AUTH_ACCOUNT_UNAVAILABLE` 403、`AVATAR_PROFILE_SAVE_FAILED` 503 |
| GET | `/api/uploads/avatar/uploads/:owner/avatars/:file` | 私有桶模式下同源读取头像（仅该用户当前头像） | 公开 | 404 |
| GET | `/ready` | 就绪：Redis、对象存储、Postgres 探针，返回 `storage: "json"` | 公开 | 503 |

所有路由在 `backend/routes/uploads.ts`；就绪在 `backend/observability/readiness.ts`。

## 数据结构

**JSON state**：类型 `PersistedState`（`backend/domain/types.ts:140`），默认值 `defaultState()`（`backend/state/jsonState.ts`）。顶层集合：`regionRequests, homeBanners, communityPosts, relationships, socialNotifications, systemNotifications, rechargeOrders, wallets, walletTransactions, diamondWallets, dailyRechargeLimits, users, sessions, companions, conversations, orders, reviews, riskEvents, auditLogs, withdrawalRequests, moderationReports, moderationAppeals, couponTemplates, couponGrants, deviceBans, exposureLogs, tickets`。v12 起必需：`wallets, orders, walletTransactions, users, rechargeOrders, diamondWallets`。

**版本演进**（`migrateState`）：v1→v11 历史整理（时间戳、管理员模板、密码哈希、聊天封禁拆分、优惠券/设备封禁/工单集合）；v12 `BANNER_MANAGE`；v13 落区（`regionRequests`、SUPER_ADMIN 加 `REGION_REVIEW`，未知金币来源视为已购）；v14 注销（`users[].deletion / deletionReview / authVersion`、`accountDeletedAt` 等，可选字段，仅升版本号）。v13 用户字段：`region, nationality, regionDecision, regionStreak, regionReviewRequired, regionRevision, systemLanguage`；钱包 `giftedBalance`；订单 `coinSplit`。#51 增加 `passwordUpdatedAt, tokenEpoch`（未升版本）；#44 增加 `users[].appleSubject?`（可选，未升版本）。**v15 账本**：新增 assetLedgerEntries、assetLots、assetAllocationEdges、debtObligations，详见[账本](../asset-ledger/tech.md)。

**Prisma**（`prisma/schema.prisma`，33 个模型）：AssetLedgerEntry, AssetLot, AssetAllocationEdge, DebtObligation, RegionChangeRequest, CommunityPost, Relationship, SocialNotification, SystemNotification, Conversation, HomeBanner, RechargeOrder, Wallet, WalletTransaction, DiamondWallet, DailyRechargeLimit, User, Session, Companion, Order, Review, RiskEvent, AuditLog, WithdrawalRequest, ModerationReport, ModerationAppeal, CouponTemplate, CouponGrant, DeviceBan, CompanionExposureLog, SupportTicket, PaymentIdempotency, SettlementJob。时间为毫秒数值、金额 `Decimal(30,12)`、嵌套结构存 JSONB。

**迁移目录（按顺序）**：
1. `20261128101326_initial_v11` — v11 全部 20 集合 + PaymentIdempotency/SettlementJob、核心外键
2. `20261211002000_current_json_compatibility` — v12：HomeBanner、CommunityPost、Relationship、SocialNotification，订单冻结/超时字段
3. `20261212053000_regions_and_account_deletion` — v13/v14：RegionChangeRequest、region 枚举、`giftedBalance`、`coinSplit`、`storeRefundEvents`、`deletion*`、`ACCOUNT_FORFEIT/REGION_CLEAR/STORE_REFUND`
4. `20261212103000_support_tickets_and_notifications` — SystemNotification、工单附件
5. `20261212113000_moderation_appeals_and_report_attachments` — ModerationAppeal、举报处置字段
6. `20261212123000_password_auth_user_fields` — `passwordUpdatedAt`、`tokenEpoch`
7. `20261212133000_apple_subject` — `User.appleSubject` 可空唯一列（PR #44，已在 main a8062f7）。
8. `20261212150000_asset_ledger_card1` — 七科目账本、批次、分配边与欠额单。
9. `20261213010000_gift_receipt` — 礼物卡 E（PR #56）：`WalletTransaction.gift` 可空 JSONB 列。
10. `20261213020000_content_moderation_notifications` — PR #54：`SystemNotificationKind` 加 `CONTENT_REMOVED`、`APPEAL_APPROVED`、`APPEAL_REJECTED`；新枚举 `SystemNotificationTargetType`、`SystemNotificationReasonCode`；`SystemNotification.ticketId`、`ticketSubject` 改为可空，新增可空列 `targetType`、`targetId`、`postId`、`reasonCode`。只做加法，JSON 存储不升版本，旧工单通知不用迁移。时间戳排在账本卡 1（PR #53）和礼物卡 E（PR #56）的迁移之后。

**v4 后端配合（2026-12-15）**：`20261215090000_service_unit_and_service_end` 加 `Companion.serviceUnit`（TEXT）和 `Order.serviceEndedAt`（DOUBLE PRECISION）两个可空列，对应 JSON 里 `companions[].serviceUnit?`、`orders[].serviceEndedAt?`。只做加法，不回填，JSON 存储不升版本；旧行缺这两个字段时由应用按「小时」和已有时间推出。回滚：PG 删掉这两列即可；应用回退到旧版时 JSON 里这两个字段会原样留着但不被使用，已选「按局」的陪玩在旧版里会按「小时」显示，旧版的离线 PG 导入会因严格校验拒绝含新字段的快照。详见[订单技术文档](../orders/tech.md)。

**对象键**：`uploads/<userId>/avatars|tickets|reports/<32hex>.<jpg|png|webp>`；备份键 `<STORAGE_BACKUP_PREFIX>/storage-YYYY-MM-DD/<sha256>.json`。本地回退目录：`<DATA_DIR>/avatars`、`ticket-attachments`、`report-attachments`、`community/<postId>`、`home-banners`、`order-proofs`。其中 `avatars`、`community`、`home-banners`、`order-proofs` 四个目录以前固定在 `backend/data/` 下，现在跟随数据目录；留在旧位置的文件仍可读取，不移动、不删除（`backend/storage/localFiles.ts`）。

## 关键流程与规则在代码里的位置

- 数据目录：`backend/state/jsonState.ts` `DATA_DIR`（默认 `backend/data`，编译后 `dist-server/backend/data`，可被 `STORAGE_DATA_DIR` 覆盖）。
- 启动校验/拒绝损坏文件：`jsonState.ts:validateStoredCollections`、`loadState`。
- 原子写：`jsonState.ts:saveState`（文件权限 0600）。
- 每日快照与轮转：`backend/state/snapshots.ts:snapshotStorage`；调度在 `backend/server.ts` `takeSnapshot`（启动 + `setInterval` 1 小时）。
- 卷外备份：`backend/storage/snapshotBackup.ts:validateBackupConfig / createSnapshotBackup`（`IfNoneMatch: '*'` 幂等、失败下小时重试；非 private 或有 `S3_PUBLIC_BASE_URL` 时启动失败）。
- 对象存储：`backend/storage/objectStore.ts`（`S3ObjectStore` 预签名 15 分钟、`verifiedAvatarUrl`、`deleteAccountAvatars`；`DevObjectStore`；`resolveObjectStore` 需 `S3_BUCKET` + `S3_ACCESS_KEY_ID`）。CSP 来源：`backend/config/storageCsp.ts`。
- 文件头识别：`backend/storage/avatarUpload.ts:imageMime`、`disputeAttachment.ts`（MP4/QuickTime）。
- 注销后清理：`backend/storage/accountAvatars.ts:purgeAccountAvatars`，由 `server.ts` 每 60 秒任务调用。
- PG 探针：`backend/storage/postgres.ts:createPgProbe`（2 秒超时）。
- PG 导入：`scripts/migrate-json-to-pg.ts`（入口）、`scripts/pg-import.ts`（严格校验 + Serializable 事务 + advisory lock）、`scripts/pg-snapshot-schema.ts`、`scripts/generate-pg-models.mjs`。
- 离线落区回填：`scripts/region-migration.ts` + `backend/domain/regionMigration.ts`（只允许临时副本，需 `--confirm-isolated`）。

## 配置与环境变量

| 名称 | 用途 |
| --- | --- |
| `STORAGE_DATA_DIR` | JSON 数据目录，须与持久卷一致 |
| `STORAGE_SNAPSHOT_KEEP` | 卷内快照保留份数（默认 14） |
| `ACCOUNT_RETENTION_PURGE_ENABLED` | 注销数据到期清除的开关（默认 `false`，只预演）。见[账号注销技术文档](../account-deletion/tech.md#到期清除) |
| `STORAGE_BACKEND` | 存储选择；当前只有 JSON 生效，staging 强制 `json` |
| `STORAGE_BACKUP_ENABLED` / `STORAGE_BACKUP_PREFIX` | 卷外备份开关 / 前缀（须在 `backups/` 下） |
| `DATABASE_URL` | Postgres 连接：就绪探针与离线导入 |
| `S3_ENDPOINT` `S3_REGION` `S3_BUCKET` `S3_ACCESS_KEY_ID` `S3_SECRET_ACCESS_KEY` `S3_FORCE_PATH_STYLE` | S3 兼容存储连接（R2：region auto、path style true） |
| `S3_PUBLIC_BASE_URL` | 可选头像公开基址；与备份互斥 |
| `S3_BUCKET_VISIBILITY` | `unknown/private/public`；私有头像代理与备份要求 `private` |
| `PG_IMPORT_TEST_URL` / `PG_READY_TEST_URL` | 仅测试：真实 PG 集成测试库 |

## 测试

- 单元：`tests/unit/json-storage-startup.spec.ts`、`storage-snapshots.spec.ts`、`snapshot-backup.spec.ts`、`storage-env.spec.ts`、`storage-csp.spec.ts`、`pg-import.spec.ts`、`pg-readiness.spec.ts`、`avatar-upload.spec.ts`、`account-avatar-cleanup.spec.ts`
- 集成：`tests/integration/storage-restore.spec.ts`（恢复演练）、`storage-data-dir.spec.ts`、`s3-avatars.spec.ts`、`pg-import.spec.ts`、`pg-ready.spec.ts`（无 PG 变量时跳过；CI `postgres` 作业实跑）
- e2e：`tests/e2e/avatar-resilience.spec.ts`

## 相关 PR 与设计文档

- [后端接手指南](../../backend-maintenance.md)、[运行手册·数据文件恢复](../../../RUNBOOK.md)
- Postgres：[计划](../../postgres-phase-1-plan.md)、[第一阶段报告](../../postgres-phase-1-report.md)、[main 同步与真实快照验收](../../postgres-phase-1-followup.md)、[字段清单](../../postgres-field-inventory.md)（PR #38）
- [用户系统库表设计](../../user-system-table-design.md)（规划稿，未落地）
- [上线清单·R2 与私有备份](../../LAUNCH.md)、[测试站与数据备份](../../STAGING.md)
- [注销运行边界](../../account-deletion-operations.md)（#46）、[用户分区](../../user-regions.md)（#47）
- PR #44（App 第一阶段 + Apple 迁移，已合入 main a8062f7）：见 [App 技术文档](../mobile-app/tech.md)、[账号与登录](../auth/tech.md)
- 相关板块：[部署](../deployment/tech.md) · [资产账本](../asset-ledger/tech.md) · [用户分区](../regions/tech.md) · [账号注销](../account-deletion/tech.md) · [个人资料](../profile/tech.md)

## 已知限制 / 待确认

- 单写者：多实例会数据分叉；`numReplicas = 1` 必须保持，直到事务型数据库运行时经审核替换。
- `STORAGE_BACKEND=postgres/auto` 在代码中未接任何分支（仅 staging 校验要求 `json`），实际含义待确认。
- `backend/repos/README.md` 仍写「schema v12」，已过时（实际 v16）。
- 嵌套/多态引用未全部建外键；PG 导入未做压力/并发验证。
- 备份不含图片与 Redis；远端保留/删除策略待主人定；正式环境卷挂载与恢复时效未验证。
- 非注销流程写盘失败时内存是否全部回滚，待确认。

## v16 单余额迁移和回滚

JSON 是单写者的业务源。停写后对独立副本预演，核对版本、源和目标 SHA-256、钱包数及新增分录、批次、边和欠款单数量。只接受 v14、v15、v16。每个钱包逐一验证净额和冻结额，账本再验证订单占款、批次流向、对应欠款和余额。旧分录不改，欠款抵扣追加 DEBT_REPAY 分录和边。旧 balance 已含欠款，不能再减一次。60 奖励和 40 欠款原净额为 20，升级后可用 20，欠款 0。在途充值和原订单状态不变。

以下命令仅面向离线副本。manifest 含完整原始快照，权限 0600，须私密保管，禁止提交。省略 --apply 仅预演。已升级快照重复执行不会再入账。回滚检查前后哈希，若已有新交易则拒绝覆盖，须先独立对账。旧应用恢复前需先恢复原快照。

```sh
pnpm exec tsx scripts/ledger-migration.ts --file ./copy.json
pnpm exec tsx scripts/ledger-migration.ts --file ./copy.json --manifest ./v16.backup.json --apply
pnpm exec tsx scripts/ledger-migration.ts --file ./copy.json --manifest ./v16.backup.json --rollback
pnpm exec tsx scripts/ledger-migration.ts --file ./copy.json --manifest ./v16.backup.json --rollback --apply
```

PG 仅供离线镜像。20261214150000_unified_coins 追加可空 Wallet.availableCoins、COIN 批次和 ADMIN_COIN / REGION_TRANSFER 来源，保留原枚举和列。在空白隔离镜像应用 Prisma 迁移后导入同一 v16 副本，严格核对并重复导入验证。不要覆盖有冲突的行。回滚使用原镜像或从原始 JSON 重建空白镜像，新增结构可以保留。服务启动也会在内存升级旧状态，下次持久化即写 v16，因此升级前必须保留原始副本。
