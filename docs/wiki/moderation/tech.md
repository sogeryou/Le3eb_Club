# 内容审核、下架、申诉与举报 · 技术文档

> 状态：用户端与后台接口已上线代码；后台 UI 只覆盖举报处理 · 最后核对：v4 后端配合分支（2026-12-15，待审核）

## 概览

审核状态挂在社区帖子/评论自身的 `moderation` 字段上（`StoredContentModeration`，`status: ACTIVE | TAKEN_DOWN`），与作者删除（`deletedAt`）、注销（`accountDeletedAt`）三者互相独立。可见性统一由 `isContentVisibleToViewer` 判断：删除 → 对所有人不可见；下架 → 只有作者可见。作者视角的下架/申诉信息由 `buildAuthorModerationView` 生成，只返回给作者本人。举报（`ModerationReport`）和申诉（`ModerationAppeal`）是独立集合；申诉以「目标 + 下架时间 `takedownAt`」作为唯一键，实现「每次下架只能申诉一次」。

```mermaid
stateDiagram-v2
  [*] --> ACTIVE
  ACTIVE --> TAKEN_DOWN: 举报处理 action=TAKEDOWN / 直接下架
  TAKEN_DOWN --> ACTIVE: 直接恢复 / 举报处理 action=RESTORE / 申诉 APPROVE_RESTORE
  state TAKEN_DOWN {
    [*] --> 无申诉
    无申诉 --> PENDING: 作者 POST /api/community/appeals
    PENDING --> REJECTED: 运营驳回
    PENDING --> APPROVED: 运营通过（同时恢复）
  }
```

## 前端

| 内容 | 文件 |
| --- | --- |
| 帖子/评论举报弹窗（原因、说明、证据图） | `client/original/CommunityPostMenu.tsx` |
| 账号/陪玩举报弹窗 | `client/original/ReportModal.tsx`（入口 `client/original/pages/CompanionProfilePage.tsx`，提交逻辑 `client/original/useOriginalBridge.ts` 的 `handleReportSubmit`） |
| 下架提示、申诉弹窗、申诉状态 | `client/original/ModerationNotice.tsx`（`ModerationBanner`；`TAKEN_DOWN` 渲染成几行字，`RESTORED` 不渲染），在 `PostDetailPage.tsx`、`CommunityComments.tsx` 中使用；`CommunityPage.tsx` 不再渲染 |
| 下架 / 申诉结果通知 | 后端 `backend/domain/contentNotifications.ts:pushContentNotification`；前端 `client/original/pages/NotificationsPage.tsx`（SYSTEM 标签，点开 `communityApi.detail` 后进入 `POST_DETAIL`），标题在 `client/original/ticketCopy.ts:systemNotificationTitles` |
| 申诉提交 + 刷新详情 | `client/app/useAppState.ts`（`submitModerationAppeal`） |
| 我的举报 | `client/original/MyReportsDialog.tsx`，入口在设置页 `client/original/pages/SettingsPage.tsx`（通知页 `CommunityNotifications.tsx` 里的旧入口由改版第 1 批去掉） |
| 三语文案（6 类下架原因、申诉状态、举报原因、证据提示） | `client/original/moderationCopy.ts` |
| API 客户端 | `client/services/socialApi.ts`（`report`、`appeals`、`submitAppeal`）、`client/services/businessApi.ts`（`submitReport`、`uploadReportAttachment`、`listMyReports` → `GET /api/moderation/reports`，设置页「My reports」用它） |
| 后台举报审核页 | `admin/AdminWorkbench.tsx`（`activeNav === 'reports'`）、`admin/services/adminApi.ts`（`listModerationReports`、`resolveModerationReport`，只传 `status`/`note`） |

## 后端接口

### 写入前内容词表拦截（三语）

在社区发帖、评论、昵称、简介、Playlink（`nickname`/`style`）陪玩申请与资料提交（`intro`/`introduction`/`coverIntro`/`style` 及随申请提交的服务 `name`/`description`）、服务新增与编辑（`name`/`description`）以及公会创建与资料修改（`name`/`intro`）的写入入口（`POST /api/community/posts`、`POST /api/community/posts/:id/comments`、`PATCH /api/profile/me`、`PUT /api/profile/me/playlinks/:gameId`、`POST /api/player/applications`、`POST /api/companions/apply`、`POST /api/auth/welcome/complete`、`POST /api/auth/register`、`POST /api/auth/email-code/login`），提交文本经三语词表（`en`/`ar`/`tr`）归一化匹配拦截：命中返回 HTTP `422`、固定错误码 `CONTENT_WORDLIST_BLOCKED` 与 `error.details.field`（`content` / `username` / `bio` / `nickname` / `style` / `intro` / `introduction` / `coverIntro` / `name` / `description`），响应中不回显命中词，且在写盘/扣票/发通知前原子拒绝。草稿保存（`PUT /api/player/drafts/:draftId`）、私信与存量内容不受影响；订单评价（`POST /api/reviews`，`content`）同样拦截，被拦时不产生评价记录；编辑时只检查本次改动的字段，原样送回的旧内容不再检查。配置格式与归一化规则见 [docs/content-wordlist.md](../../../docs/content-wordlist.md)。

| 方法 | 路径 | 作用 | 鉴权 | 主要错误码 |
| --- | --- | --- | --- | --- |
| POST | `/api/uploads/signed` | `{purpose:'report_attachment', mime}` 取证据图上传地址 | 登录 | `UPLOAD_MIME_INVALID`、`REPORT_STORAGE_UNAVAILABLE` 503 |
| POST | `/api/community/posts/:id/report` | 举报帖子 `{reason: SPAM/HARASSMENT/INAPPROPRIATE/OTHER, details? ≤500, attachments? ≤3}` | 登录 | `COMMUNITY_NOT_FOUND`、`COMMUNITY_REPORT_INVALID`（含举报自己）、附件错误码 |
| POST | `/api/community/posts/:id/comments/:commentId/report` | 举报评论 | 登录 | `COMMUNITY_COMMENT_NOT_FOUND` 等 |
| POST | `/api/moderation/reports` | 举报 `USER` / `ORDER` / `COMPANION`（`backend/routes/finance.ts`） | 登录 | `REPORT_FIELDS_REQUIRED`、`REPORT_TARGET_TYPE_INVALID`、`REPORT_TARGET_UNAVAILABLE` 404、`REPORT_REASON_INVALID`、`REPORT_ATTACHMENTS_INVALID` |
| GET | `/api/moderation/reports` | Me 页「My reports」：本人全部举报（五种对象），新的在前。默认返回数组，传 `limit`（1–100，默认 20）或 `cursor` 返回 `{items,nextCursor}`，末页为 null，无效分页返回 400 `REPORT_PAGE_INVALID`。只读。每行 `id`、`targetType`、`targetId`、`targetPostId?`、`reason`、`status`、`createdAt`、`resolvedAt`（未处理为 `null`）、`attachments?`；不含处理人和内部备注（`serializeOwnReport`，类型 `shared/moderation.ts` 的 `MyReportView`） | 登录 | — |
| GET | `/api/moderation/reports/:reportId/attachments/:attachmentId` | 举报人看自己的证据图 | 登录 + 举报人本人 | `REPORT_NOT_FOUND`、`REPORT_ATTACHMENT_FORBIDDEN` 403、`REPORT_ATTACHMENT_NOT_FOUND` |
| POST | `/api/community/appeals` | 作者申诉 `{targetType, targetId, postId?, reason 1–1000}` | 登录 + 作者本人 | `APPEAL_REASON_INVALID` 400、`MODERATION_TARGET_NOT_FOUND` 404、`MODERATION_APPEAL_FORBIDDEN` 403、`CONTENT_NOT_TAKEN_DOWN` 409、`APPEAL_ALREADY_PENDING` 409、`APPEAL_ALREADY_DECIDED` 409 |
| GET | `/api/community/appeals` | 我的申诉 | 登录 | — |
| GET | `/api/admin/operations/reports?status=&region=` | 后台举报列表（附目标当前状态 `ACTIVE/TAKEN_DOWN/DELETED/MISSING`） | `REVIEW_MODERATE` | — |
| GET | `/api/admin/operations/reports/:reportId/attachments/:attachmentId` | 后台看证据图 | `REVIEW_MODERATE` | `REPORT_NOT_FOUND` |
| POST | `/api/admin/operations/reports/:id/resolve` | `{status: RESOLVED/DISMISSED, note?, action?: NONE/TAKEDOWN/RESTORE, reasonCode?, supportNote?}` | `REVIEW_MODERATE` | `REPORT_STATUS_INVALID`、`REPORT_ACTION_INVALID`（驳回+下架）、`REPORT_TARGET_NOT_MODERATION_CONTENT`、`MODERATION_TARGET_NOT_FOUND`、`CONTENT_NOT_TAKEN_DOWN` |
| POST | `/api/admin/moderation/posts/:id/takedown` | 直接下架帖子 `{reasonCode, supportNote?, reportId?}` | `REVIEW_MODERATE` | `MODERATION_REASON_INVALID`、`MODERATION_TARGET_NOT_FOUND` |
| POST | `/api/admin/moderation/posts/:id/restore` | 直接恢复帖子 `{note?}` | `REVIEW_MODERATE` | `MODERATION_NOTE_INVALID`、`CONTENT_NOT_TAKEN_DOWN` |
| POST | `/api/admin/moderation/posts/:postId/comments/:commentId/takedown` | 直接下架评论 | `REVIEW_MODERATE` | 同上 |
| POST | `/api/admin/moderation/posts/:postId/comments/:commentId/restore` | 直接恢复评论 | `REVIEW_MODERATE` | 同上 |
| GET | `/api/admin/moderation/appeals?status=&targetType=&region=&sortDir=` | 后台申诉列表（附下架原因、目标状态） | `REVIEW_MODERATE` | — |
| POST | `/api/admin/moderation/appeals/:id/decision` | `{decision: APPROVE_RESTORE/REJECT, note?}` | `REVIEW_MODERATE` | `APPEAL_NOT_FOUND`、`APPEAL_NOT_PENDING` 409、`APPEAL_DECISION_INVALID`、`MODERATION_TARGET_UNAVAILABLE` 409 |

后台路由在 `backend/routes/adminOperations.ts`，请求体 schema 在 `backend/routes/adminSchemas.ts`（`reportResolve`、`contentTakedown`、`contentRestore`、`appealDecision`）。注：`backend/routes/adminReports.ts` 是经营报表（充值/订单/提现），与内容举报无关；`backend/routes/adminReview.ts` 是陪玩/订单/评价/风控审核，评价审核走 `/api/admin/reviews/:id/moderate`，也不属于本板块的下架流程。

## 数据结构

- `backend/domain/types.ts`：`StoredContentModeration`（`status, reasonCode?, supportNote?, reason?（旧字段）, takenDownAt?, takenDownBy?, restoredAt?, restoredBy?, reportId?, latestAppealId?`）、`ModerationAppeal`（`id apl_*, targetType, targetId, postId, authorUserId, reason, status, createdAt, reviewedAt?, reviewedBy?, reviewNote?, takedownAt`）、`ModerationReport`（`targetType: USER/ORDER/COMPANION/COMMUNITY_POST/COMMUNITY_COMMENT, targetPostId?, reason, status: PENDING/RESOLVED/DISMISSED, resolutionNote?, actionTaken?, resolvedBy?, resolvedAt?, attachments?`）、`StoredReportAttachment`。
- JSON state：`PersistedState.moderationReports`、`PersistedState.moderationAppeals`；`moderation` 嵌在 `communityPosts[]` 及其 `comments[]` 上。
- shared：`shared/moderation.ts`（`REPORT_MAX_ATTACHMENTS = 3`、`REPORT_ATTACHMENT_MAX_BYTES = 5 MB`、`APPEAL_REASON_MAX_LENGTH = 1000`、`MODERATION_REASON_MAX_LENGTH = 500`、`moderationTakedownReasonCodes`、`ContentModerationView`、`ModerationAppealView`）；`shared/social.ts`（`communityReportReasons`、`CommunityReport`）。
- 前端看到的 `reason` 存法：社区举报为 `REASON` 或 `REASON: 补充说明`；账号举报为 `TYPE` 或 `TYPE: 说明`。
- Prisma：`ModerationReport`（新增 `actionTaken`、`attachments`、`resolvedAt`、`resolvedBy`、`targetPostId`）、`ModerationAppeal`、`CommunityPost.moderation`；审计目标类型新增 `community_post`、`community_comment`、`appeal`。迁移 `20261212113000_moderation_appeals_and_report_attachments`。
- 证据图 key：`uploads/<userId>/reports/<32位hex>.(jpg|png|webp)`（`backend/storage/reportAttachment.ts` 的 `reportAttachmentKey`）；本地目录 `<DATA_DIR>/report-attachments/`。

## 关键流程与规则在代码里的位置

| 规则 | 位置 |
| --- | --- |
| 下架只对作者可见 | `backend/domain/moderation.ts` 的 `isContentVisibleToViewer`；`backend/routes/community.ts` 的 `describe` / `visiblePost` / 图片路由 |
| 作者视角下架信息（注销优先） | `moderation.ts` 的 `buildAuthorModerationView` |
| 下架 / 恢复不动 `deletedAt`、`accountDeletedAt` | `moderation.ts` 的 `applyContentTakedown`、`applyContentRestore` |
| 举报原因 → 下架原因自动映射 | `moderation.ts` 的 `deriveTakedownReasonCode` |
| 每次下架只能申诉一次 | `community.ts` POST `/api/community/appeals`（按 `targetType + targetId + takedownAt` 查重） |
| 恢复时自动通过待审申诉 | `backend/routes/adminOperations.ts` 的 `approvePendingAppealForTarget` |
| 下架后禁止互动 | `community.ts` 点赞/评论/举报处理器中的 `isContentTakenDown` → `CONTENT_TAKEN_DOWN` |
| 举报去重 | 社区：`community.ts` 的 `report`（同人同目标任意状态）；账号：`finance.ts`（同人同 USER 且 PENDING） |
| 证据图校验 / 读取 | `moderation.ts` 的 `verifyReportAttachmentInputs`、`serveReportAttachment`（CSP `default-src 'none'`、`nosniff`）；`backend/storage/reportAttachment.ts` |
| 给作者发系统通知 | `adminOperations.ts` 的 `notifyAuthor`：举报处理 TAKEDOWN / 直接下架 → `CONTENT_REMOVED`；申诉通过、直接恢复且通过了待审申诉、带已通过申诉的 RESTORE → `APPEAL_APPROVED`；申诉驳回 → `APPEAL_REJECTED`；作者已注销时不发；出错时连同通知一起回滚 |
| 审计与回滚 | `adminOperations.ts`：`CONTENT_TAKEDOWN`、`CONTENT_RESTORE`、`REPORT_RESOLVE`、`APPEAL_APPROVE_RESTORE`、`APPEAL_REJECT`；`community.ts`：`APPEAL_SUBMIT`；均 try/catch 回滚内存 |
| 权限模板 | `backend/domain/types.ts`：`REVIEW_MODERATE` 属于 `SUPER_ADMIN`、`CONTENT_ADMIN` |
| 后台按区筛选 | `backend/domain/regionScope.ts` 的 `adminRegionMatches` |

## 配置与环境变量

- `CONTENT_WORDLIST_PATH`：外部三语内容词表 JSON 文件路径（不提交到仓库）。配置后即启用过滤：生产环境下文件不存在或语法/结构错误时启动失败并说明原因，本地和测试环境只打警告并放行；未配置或词表为空时打警告并放行。上线前用 `pnpm run wordlist:check <文件>` 检查词表。详见 [docs/content-wordlist.md](../../../docs/content-wordlist.md)。
- `S3_ENDPOINT`、`S3_REGION`、`S3_BUCKET`、`S3_ACCESS_KEY_ID`、`S3_SECRET_ACCESS_KEY`、`S3_FORCE_PATH_STYLE`：对象存储连接。
- `S3_BUCKET_VISIBILITY` 需为 `private` 且不设 `S3_PUBLIC_BASE_URL`，证据图存储才可用（`reportPrivateS3Enabled`）。
- `NODE_ENV`、`STAGING_MODE`：非生产或预发时允许本地磁盘存储（`reportLocalEnabled`）。
- `STORAGE_DATA_DIR`：本地证据图上级目录。

## 测试

- 单元：`tests/unit/moderation.spec.ts`（附件 key、文件名清洗、下架状态与注销兼容）、`tests/unit/content-wordlist.spec.ts`（三语归一化、防绕过、误杀反例与配置校验）
- 集成：`tests/integration/moderation-appeals.spec.ts`、`tests/integration/content-wordlist.spec.ts`、`tests/integration/s3-report-attachments.spec.ts`、`tests/integration/admin-operations.spec.ts`
- e2e：`tests/e2e/moderation-appeals.spec.ts`（作者从通知中心进入被下架帖子、申诉，驳回和通过的结果通知，三语）
- 集成：`tests/integration/moderation-appeals.spec.ts` 也断言三种通知各发一条、摘要实时读取、已注销账号不收通知
- 界面简化截图：`docs/testing/ui-simplify/`（第 13、14 条）
- 验收截图：`docs/testing/moderation/screenshots/`（三语：report-with-image、author-takedown-appeal、other-user-hidden、author-rejected、restored-visible）

## 相关 PR 与设计文档

- [社区 PRD 7.3 内容治理](../../product/PRD-Community.md)
- 代码注释提到 PR #46（`accountDeletedAt` 注销墓碑，下架逻辑与其正交）；其余 PR 编号待确认（快照无 git 历史）。
- [注销设计](../../superpowers/specs/2026-12-11-account-deletion-design.md)、[分区说明](../../user-regions.md)
- 相关板块：[账号注销](../account-deletion/tech.md) · [用户分区](../regions/tech.md) · [社区与关系](../community/tech.md) · [后台管理](../admin/tech.md) · [数据存储](../data-storage/tech.md)

## 已知限制 / 待确认

- 后台 UI 只实现举报「已处理 / 驳回」，`adminApi.resolveModerationReport` 不传 `action`；下架、恢复、申诉审核无 UI，只能调接口。
- 下架、申诉结果已进系统通知（站内），没有手机推送。
- 帖子下架后作者本人在详情里也看不到评论（`describe` 中 `postTakenDown` 时 `comments = []`）—— 待确认是否预期。
- `/api/moderation/reports` 对 `ORDER` / `COMPANION` 目标不校验存在性和可见性，也不去重；`reason` 长度只对 `USER` 校验 —— 待确认。
- 账号举报 id 用 `Math.random`（`rep_*`），社区举报用 `randomUUID`，两套生成方式不一致。
- 「6 类固定下架原因、三语文案」是否为主人拍板的决策及日期 —— 待确认。
- 没有申诉时限、没有举报聚合成案件、没有自动审核/限流（PRD 中的建议项均未实现）。
