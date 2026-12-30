# 后台管理 · 技术文档

> 最后核对：运营转区卡片文案分支（2026-12-15，待审核；叠在单余额与运营转区分支上）

## 财务核对

`FINANCE_RECON` 接口见[账本技术文档](../asset-ledger/tech.md)。`adminAccess.ts` 的全平台对账和 `adminReports.ts` 共用 `reportTime`。订单优先按完成时间归属，旧单回退到更新时间或创建时间。保留字段 `totalIncomeCoins`（钻石）、`totalStoreRefundCoins`（金币）和风控枚举 `ACCOUNT_DELETION_CONFLICT`。

## 概览

后台与用户端同仓、同构建、同登录体系。`client/app/AppRoot.tsx` 判断路径以 `/admin` 开头时渲染 `AdminRoute` → `admin/AdminWorkbench.tsx`。后端所有后台接口在 `/api/admin/*`，统一经 `authMiddleware` + `requireAdmin(permission?)`（`backend/server.ts`）：非 `ADMIN` 角色 403 `AUTH_ADMIN_ONLY`，缺权限点 403 `AUTH_PERMISSION_DENIED`。权限来自 `user.permissions`，由角色模板 `ROLE_TEMPLATES` 赋值。

```mermaid
flowchart LR
  B[/admin 浏览器/] --> AR[AdminRoute] --> AW[AdminWorkbench]
  AW --> API[admin/services/adminApi.ts]
  AW --> RM[RegionManager] & HB[HomeBannerManager] & CRC[CompanionRegionControl]
  API -->|Bearer| MW[authMiddleware → requireAdmin(perm)]
  MW --> R1[adminAccess / adminOperations / adminReview / adminReports]
  MW --> R2[regions / homeBanners / accountDeletion / ops / finance]
```

## 前端

| 文件 | 作用 |
| --- | --- |
| `client/app/AppRoot.tsx` | `isAdminPath` 分流 |
| `client/app/AdminRoute.tsx` | 后台登录壳；非 ADMIN 提示 `admin.login.notAdmin` |
| `admin/AdminWorkbench.tsx` | 主界面。`NAV_ITEMS`：dashboard、users、withdrawals、reports、data、companions、orders、banners、reviews、risks、finance、audit；`MODULES`（companions/orders/reviews/risks 表格模块）；全局区筛选；用户详情弹窗；注销冲突队列 |
| `admin/services/adminApi.ts` | 后台 API 封装 |
| `admin/RegionManager.tsx` | 改区审核 / 落区（需 `REGION_REVIEW`） |
| `admin/HomeBannerManager.tsx` | Banner 管理（需 `BANNER_MANAGE`） |
| `admin/CompanionRegionControl.tsx` | 陪玩服务区 |
| `client/i18n/messages.ts` | `admin.*` 文案键（en/ar/tr） |

## 后端接口

| 方法 | 路径 | 作用 | 鉴权 | 主要错误码 |
| --- | --- | --- | --- | --- |
| GET | `/api/admin/dashboard` | 指标 + 最近 30 条审计 | ADMIN | — |
| GET | `/api/admin/role-templates` | 角色模板 | ADMIN | — |
| POST | `/api/admin/users/admin-candidate` | 按完整邮箱查找可开通账号，仅返回 ID、昵称和邮箱 | SUPER_ADMIN | 邮箱未验证或未设密码时返回 409 |
| POST | `/api/admin/users/:id/grant-admin` | 按 ID、邮箱、角色首次开通 | SUPER_ADMIN | 参数无效 400，账号已开通或状态不符 409，保存失败 503 |
| POST | `/api/admin/users/:id/role-template` | 改管理员模板 | ADMIN（仅 SUPER_ADMIN 生效） | 403 `ADMIN_SUPER_ADMIN_ONLY`/`ADMIN_SELF_ROLE_CHANGE`；400 `ADMIN_ROLE_TEMPLATE_INVALID` |
| GET | `/api/admin/finance/reconciliation` | 对账汇总（含 `debtUsers`、`totalDebtCoins`） | `FINANCE_RECON` | — |
| GET | `/api/admin/audit-logs`、`/report`、`/export` | 审计查询 / 报表 / 导出 | ADMIN | — |
| GET | `/api/admin/operations/users`、`/:id` | 用户列表 / 详情 | ADMIN（无权限点） | 404 `ADMIN_USER_NOT_FOUND` |
| POST | `/api/admin/operations/users/:id/wallet-adjust` | 调金币 / 钻石，`coinBucket` 默认 GIFTED | `RECHARGE_MANUAL` | 400 `ADMIN_WALLET_DELTA_INVALID`；409 `DELETION_FUNDS_FROZEN` |
| POST | `/api/admin/operations/users/:id/voucher` | 发代金券 | `RECHARGE_MANUAL` | 409 `DELETION_FUNDS_FROZEN` |
| POST | `/api/admin/operations/users/:id/account-status` | 状态 + `banModules`。状态变更时递增 `authVersion`，清除该用户旧版会话 | `RISK_REVIEW` | 409 `DELETION_ACCOUNT_LOCKED` |
| POST | `/api/admin/operations/users/:id/profile` | 改昵称等 | `RISK_REVIEW` | 409 `ADMIN_USERNAME_TAKEN`/`DELETION_ACCOUNT_LOCKED` |
| GET/POST | `/api/admin/operations/withdrawals`、`/:id/review` | 提现列表 / 审核 | `FINANCE_RECON` | 400 `WITHDRAWAL_NOT_PENDING` |
| GET/POST | `/api/admin/operations/reports`、`/:id/resolve`、`/:reportId/attachments/:attachmentId` | 举报列表 / 处理（可带 TAKEDOWN/RESTORE）/ 附件 | `REVIEW_MODERATE` | 404 `REPORT_NOT_FOUND`；400 `REPORT_ACTION_INVALID` |
| POST | `/api/admin/moderation/posts/:id/takedown`、`/restore`，评论同理 | 内容下架 / 恢复 | `REVIEW_MODERATE` | 404 `MODERATION_TARGET_NOT_FOUND` |
| GET/POST | `/api/admin/moderation/appeals`、`/:id/decision` | 申诉 | `REVIEW_MODERATE` | 409 `APPEAL_NOT_PENDING` |
| GET | `/api/admin/reports/overview`、`recharges`、`orders`、`withdrawals`、`companions` | 数据报表 | ADMIN | — |
| GET | `/api/admin/reports/recharge-risk` | 充值风险 | `RISK_REVIEW` | — |
| GET/POST/PATCH | `/api/admin/companions`、`/:id/review`、`/:id/game`、`/:id/operator`、`/:id/service-region` | 陪玩审核 / 游戏 / 定价 / 区 | `COMPANION_REVIEW` | 403 `COMPANION_SELF_REVIEW`；409 `COMPANION_REVIEW_STALE`/`COMPANION_OWNER_REGION_REQUIRED` |
| GET/POST | `/api/admin/orders`、`/:id/action` | 订单列表 / FORCE_CANCEL、SETTLE_DISPUTE、RESOLVE_DISPUTE | `ORDER_OPERATE` | 409 `ORDER_ALREADY_SETTLED`/`ORDER_DISPUTE_NOT_SETTLEABLE` |
| GET | `/api/admin/orders/:id/completion-proof`、`/dispute-attachments/:attachmentId` | 订单凭证（`business.ts`） | `ORDER_OPERATE` | — |
| GET/POST | `/api/admin/reviews`、`/:id/moderate` | 评价审核 | `REVIEW_MODERATE` | 404 `REVIEW_NOT_FOUND` |
| GET/POST | `/api/admin/risk-events`、`/:id/resolve` | 风控事件 | `RISK_REVIEW` | 409 `DELETION_CONFLICT_USE_REVIEW_QUEUE` |
| GET/POST/PATCH | `/api/admin/home-banners`、`/:id`、`/:id/image`、`/:id/publication` | Banner | `BANNER_MANAGE` | 400 `BANNER_SETTINGS_INVALID`/`BANNER_IMAGE_INVALID`；409 `BANNER_CHANGED` |
| * | `/api/admin/regions/*` | 改区 / 落区（见 [regions](../regions/tech.md)） | `REGION_REVIEW` | — |
| GET/POST | `/api/admin/account-deletion/conflicts`、`/:userId/retry` | 注销冲突（见 [account-deletion](../account-deletion/tech.md)） | `RISK_REVIEW` | — |
| POST | `/api/admin/recharge/manual` | 手动充值 | `RECHARGE_MANUAL` | — |
| POST | `/api/admin/finance/store-refunds` | [商店全额退款追偿](../../refund-recovery.md)（须 fullRefund=true） | `FINANCE_RECON` | — |
| POST | `/api/recharge/chargeback` | 退款扣回，产生退款欠款 | `RECHARGE_MANUAL` | 409 `DELETION_FUNDS_FROZEN` |
| GET/POST | `/api/admin/coupon-templates`、`/api/admin/coupon-grants` | 优惠券（卡 C 暂停） | `RECHARGE_MANUAL` | — |
| GET/POST | `/api/admin/device-bans` | 设备封禁（卡 C 暂停） | `RISK_REVIEW` | — |
| GET/POST | `/api/admin/tickets`、`/:id`、`/:id/assign`、`/:id/reply`、`/:id/resolve`、附件 | 客服工单（`ops.ts`） | ADMIN | — |

所有列表支持 `region=ar|tr|en|unplaced`（非法值 422 `REGION_FILTER_INVALID`，中间件在 `backend/routes/regions.ts`）。写接口入参由 `backend/routes/adminSchemas.ts`:`adminBodies` + `parseAdminBody` 校验。

## 数据结构

- `backend/domain/types.ts`：`AdminPermission`（`REGION_REVIEW`、`BANNER_MANAGE`、`COMPANION_REVIEW`、`ORDER_OPERATE`、`REVIEW_MODERATE`、`RISK_REVIEW`、`FINANCE_RECON`、`RECHARGE_MANUAL`）、`AdminRoleTemplate`、`ROLE_TEMPLATES`、`AccountStatus`、`BanModuleKey`、`WithdrawalRequest`。
- 用户字段 `role: 'ADMIN'`、`adminRoleTemplate`、`permissions`。
- 首次开通只接受普通账号。确认时重查邮箱、ID 和状态，服务器根据四种业务模板生成权限，提升 `authVersion`，清除旧会话并记录 `ADMIN_ACCOUNT_GRANTED`。保存失败时回滚本次变更。回归测试见 `tests/integration/admin-grant.spec.ts` 和 `tests/e2e/admin-grant.spec.ts`。
- 审计：`auditLogs`（哈希链，`appendAuditLog`）；风控 `riskEvents`。
- 迁移：JSON v12 给 SUPER_ADMIN/CONTENT_ADMIN 补 `BANNER_MANAGE`，v13 给 SUPER_ADMIN 补 `REGION_REVIEW`（`backend/state/jsonState.ts`）。
- Prisma 镜像模型：`AuditLog`、`RiskEvent`、`WithdrawalRequest`、`ModerationReport`、`ModerationAppeal`、`CouponTemplate`、`CouponGrant`、`DeviceBan`、`SupportTicket`、`HomeBanner`。

## 关键流程与规则在代码里的位置

| 规则 | 位置 |
| --- | --- |
| 管理员 / 权限点校验 | `backend/server.ts`:`requireAdmin` |
| 角色模板只能超级管理员改、不能改自己 | `backend/routes/adminAccess.ts`（`/api/admin/users/:id/role-template`） |
| 首次开通业务角色 | `admin/GrantAdmin.tsx`、`shared/adminAccounts.ts`、`backend/routes/adminAccess.ts` |
| 列表按区筛选 | `backend/domain/regionScope.ts`:`adminRegionMatches` |
| 注销账号禁止加钱 / 改资料 | `backend/routes/adminOperations.ts`（wallet-adjust、voucher、account-status、profile） |
| 注销冲突不能直接结案 | `backend/routes/adminReview.ts`（risk-events resolve） |
| 陪玩服务区须等于账号区 | `adminReview.ts`（service-region） |
| 对账与欠款统计 | `adminAccess.ts` 读取 recoverableDebt |
| 金额 / 汇率配置 | `backend/policy/moneyConfig.ts`:`makeMoneyConfig`；结算时间 `backend/policy/settlement.ts` |

## 配置与环境变量

| 变量 | 用途 |
| --- | --- |
| `ADMIN_EMAIL`、`ADMIN_PASSWORD` | 生产首次启动无管理员时一次性创建超级管理员（生产必填） |
| `JWT_SECRET` | 后台与用户端共用登录 token 签名 |
| `MONEY_POLICY_JSON` | 金额 / 汇率配置（`coinsPerUsd`、`diamondsPerUsd`、`orderDiamondsPerCoin` 等） |
| `SETTLEMENT_TZ`、`SETTLEMENT_WEEKDAY`、`SETTLEMENT_HOUR`、`SETTLEMENT_MINUTE`、`SETTLEMENT_CRON_DISABLED` | 周结算时间 |
| `REGION_*` | 见 [regions 技术文档](../regions/tech.md) |

## 测试

- 集成：`tests/integration/admin-authorization.spec.ts`、`admin-input-validation.spec.ts`、`admin-operations.spec.ts`、`home-banners.spec.ts`、`home-exposure.spec.ts`、`moderation-appeals.spec.ts`、`tickets.spec.ts`、`regions.spec.ts`、`account-deletion.spec.ts`
- 单元：`tests/unit/moderation.spec.ts`、`tests/unit/ticket-attachments.spec.ts`
- E2E：`tests/e2e/companion-review.spec.ts`、`moderation-appeals.spec.ts`、`tickets.spec.ts`、`regions.spec.ts`、`account-deletion.spec.ts`
- 测试管理员夹具：`tests/helpers/adminFixture.ts`

## 相关 PR 与设计文档

- [项目 README（后台完成度）](../../../README.md)、[RUNBOOK](../../../RUNBOOK.md)
- [上线计划](../../plans/2026-12-11-launch.md)
- [用户落区](../../user-regions.md)、[注销运营](../../account-deletion-operations.md)
- 截图：`docs/testing/regions/admin-debt-zh.png`、`docs/testing/account-deletion/screenshots/admin-conflict-queue.png`
- 相关板块：[用户分区](../regions/tech.md) · [账号注销](../account-deletion/tech.md) · [钱包](../wallet/tech.md) · [陪玩与订单](../orders/tech.md) · [资产账本](../asset-ledger/tech.md) · [审核与举报](../moderation/tech.md) · [客服工单](../support-tickets/tech.md) · [社区与关系](../community/tech.md) · [部署与运维](../deployment/tech.md)

## 已知限制 / 待确认

- 「完整后台以后统一做」（主人定）：现工作台为拼装式单文件（约 1800 行）。
- 工单由 `TICKET_MANAGE` 权限控制。客服只能处理工单，不能浏览用户列表、审计日志和财务页面。
- 大部分后台正文中文硬编码，仅 `admin.*` 键与区相关组件三语；`RegionManager` 卡片四语（多一份中文，见 `admin/regionTransferCopy.ts`）。
- 举报界面只传 `status`/`note`，未用 `action: TAKEDOWN`。
- 内容管理员在用户列表和详情中只能看到昵称和 ID。
