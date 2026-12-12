# 客服工单与站内通知 · 技术文档

> 状态：用户端 + 后台接口已上线代码；后台页面未做 · 最后核对：PR #54（基于 main a93b77e，2026-12-12）

## 概览

工单（`SupportTicket`）和系统通知（`StoredSystemNotification`）都存在 JSON 运行时状态（`ctx.tickets`、`ctx.systemNotifications`），路由全部在 `backend/routes/ops.ts`。附件走「先上传后引用」：前端先 `POST /api/uploads/signed`（`purpose: 'ticket_attachment'`）拿到上传地址与 `key`，上传文件，再在创建/回复工单时提交 `key`；服务端校验 key 归属本人、文件真实存在且类型匹配、未被其他工单使用。客服回复 / 解决时同步写一条系统通知给工单所有者，与工单写入同事务（持久化失败一起回滚）。

```mermaid
flowchart LR
  U[FeedbackView] -->|signed upload| UP[/api/uploads/signed + PUT/]
  U -->|POST /api/tickets| T[(tickets)]
  A[管理员 API] -->|reply / resolve| T
  A -->|pushSystemNotification| N[(systemNotifications)]
  B[NotificationsPage SYSTEM] -->|GET /api/notifications/system| N
  B -->|点开| U
```

## 前端

| 内容 | 文件 |
| --- | --- |
| 视图 | `client/router/routes.ts`：`FEEDBACK`、`NOTIFICATIONS`（均需登录）；入口 `client/original/pages/MePage.tsx` 的「Feedback」 |
| 反馈页外壳 | `client/original/pages/FeedbackPage.tsx` |
| 提交 / 我的反馈 / 详情 / 追加回复 | `client/original/FeedbackView.tsx`（`handleSubmit`，标签 `SUBMIT` / `MY_TICKETS`，`initialTarget.ticketId` 直达详情；列表是 `divide-y` 平铺行，详情是聊天气泡，状态用 `STATUS_TEXT_STYLES` 文字色，已解决时底部 `role="status"` 一行加「重新提交」） |
| 附件预览 | `client/original/TicketAttachmentImage.tsx` |
| 发生日期选择 | `client/original/DatePickerModal.tsx`（`feedbackTime` 在 `client/original/presentationModel.tsx`） |
| 三语文案、类型/状态/错误映射 | `client/original/ticketCopy.ts`（`formatTicketSubject`、`localizeTicketError`） |
| 通知页（ORDER / SOCIAL / SYSTEM） | `client/original/pages/NotificationsPage.tsx`、`client/original/modals/MarkAllReadModal.tsx` |
| 系统通知加载、已读 | `client/original/presentationModel.tsx`（`systemNotifications`，随 `currentView` 变化重新拉取；`markSystemNotificationsRead`） |
| 铃铛红点 | `client/original/OriginalPresentation.tsx`（仅看系统通知未读） |
| API 客户端 | `client/services/businessApi.ts`：`createTicket`、`listMyTickets`、`getMyTicket`、`replyToTicket`、`uploadTicketAttachment`、`listSystemNotifications`、`markSystemNotificationsRead` |

## 后端接口

| 方法 | 路径 | 作用 | 鉴权 | 主要错误码 |
| --- | --- | --- | --- | --- |
| POST | `/api/uploads/signed` | `{purpose:'ticket_attachment', mime}` 取上传地址与 key | 登录 | `UPLOAD_MIME_INVALID` 400、`TICKET_STORAGE_UNAVAILABLE` 503 |
| PUT | `/api/uploads/dev-put?key=` | 本地/预发直传（仅本地存储模式） | 登录 + key 归属本人 | 403 / 415 / 409 / 404 |
| POST | `/api/tickets` | 创建 `{subject ≤200, body ≤5000, attachments ≤3}` | 登录 | `INPUT_INVALID` 400（zValidate）、`TICKET_ATTACHMENT_ALREADY_USED` 409、`TICKET_ATTACHMENT_FORBIDDEN` 403、`TICKET_ATTACHMENT_UNVERIFIED` 422、`TICKET_STORAGE_UNAVAILABLE` 503 |
| GET | `/api/tickets` | 我的工单（按更新时间倒序） | 登录 | — |
| GET | `/api/tickets/:id` | 我的工单详情 | 登录 + 本人 | `TICKET_NOT_FOUND` 404、`TICKET_FORBIDDEN` 403 |
| POST | `/api/tickets/:id/replies` | 用户追加回复（文字或图片至少一项） | 登录 + 本人 | `INPUT_INVALID`、`TICKET_ALREADY_RESOLVED` 409 + 附件错误码 |
| GET | `/api/tickets/:id/attachments/:attachmentId` | 读附件（`private, no-store`、`nosniff`） | 登录 + 本人 | `TICKET_ATTACHMENT_NOT_FOUND` |
| GET | `/api/notifications/system` | 我的系统通知 | 登录 | — |
| PUT | `/api/notifications/system/read` | `{id?}` 单条或全部已读 | 登录 | `NOTIFICATION_INVALID` 400、`NOTIFICATION_NOT_FOUND` 404 |
| GET | `/api/admin/tickets?status=&region=` | 后台列表（`region` 可为 `ar/tr/en/unplaced`） | 管理员（`requireAdmin()` 不限具体权限） | `TICKET_STATUS_INVALID` |
| GET | `/api/admin/tickets/:id` | 后台详情 | 管理员 | `TICKET_NOT_FOUND` |
| POST | `/api/admin/tickets/:id/assign` | `{assignee?}` 分配（默认自己） | 管理员 | `TICKET_ALREADY_RESOLVED`、`VALIDATION_ERROR` |
| POST | `/api/admin/tickets/:id/reply` | 客服回复；OPEN 自动转 ASSIGNED；发 `TICKET_REPLY` 通知 | 管理员 | `TICKET_ALREADY_RESOLVED` + 附件错误码 |
| POST | `/api/admin/tickets/:id/resolve` | `{note?, attachments?}` 解决；发 `TICKET_RESOLVED` 通知 | 管理员 | `TICKET_ALREADY_RESOLVED` |
| GET | `/api/admin/tickets/:id/attachments/:attachmentId` | 后台读附件 | 管理员 | `TICKET_ATTACHMENT_NOT_FOUND` |

## 数据结构

- 后端类型（`backend/routes/ops.ts`）：`SupportTicket`（`id tk_*, userId, subject, body, status, assignee?, createdAt, updatedAt, resolvedAt?, attachments?, responses[]`）、`SupportTicketResponse`（`id tr_*, authorId, authorRole USER|ADMIN, body, createdAt, attachments?`）、`StoredTicketAttachment`（`id ta_*, key, mime, name?`）、`StoredSystemNotification`（`id sn_*, recipientId, kind, ticketId, ticketSubject, preview? ≤140, timestamp, readAt?`）。
- JSON state：`PersistedState.tickets`、`PersistedState.systemNotifications`（`backend/domain/types.ts`）。`StoredSystemNotification`（`backend/routes/ops.ts`）的 `ticketId`、`ticketSubject` 只有工单通知有；内容通知用可选的 `targetType`、`targetId`、`postId`、`reasonCode`。内容摘要不存进通知，`GET /api/notifications/system` 时从帖子实时读取前 80 字，只在内容仍属于收件人且未删除、未注销时返回。
- shared：`shared/tickets.ts`（限额常量、`TICKET_CATEGORIES`、`TicketStatus`、`SupportTicketView`、`TicketNotificationKind = TICKET_REPLY | TICKET_RESOLVED`、`ContentNotificationKind = CONTENT_REMOVED | APPEAL_APPROVED | APPEAL_REJECTED`、`SystemNotificationKind` 为两者之和、`SystemNotification`（`ticketId?`、`ticketSubject?`、`preview?`、`content?: { targetType, targetId, postId, reasonCode?, excerpt? }`））。
- `subject` 存的是类型代码（如 `RECHARGE`），前端 `formatTicketSubject` 翻译；旧数据若是自由文本则原样显示。发生日期由前端拼在 `body` 末尾，无独立字段。
- Prisma：`SupportTicket`（`attachments Json?`、`updatedAt`、`responses Json`）、`SystemNotification`。迁移 `20261212103000_support_tickets_and_notifications`（新增 `SystemNotificationKind` 枚举、`SystemNotification` 表、`SupportTicket.attachments/updatedAt`、审计目标类型 `ticket`）。
- 附件 key 格式：`uploads/<userId>/tickets/<32位hex>.(jpg|png|webp)`；本地文件目录 `<DATA_DIR>/ticket-attachments/`。

## 关键流程与规则在代码里的位置

| 规则 | 位置 |
| --- | --- |
| 附件校验（重复、归属、真实存在、类型） | `backend/routes/ops.ts` 的 `verifyAttachments`、`attachmentKeyInUse`；`backend/storage/ticketAttachment.ts` 的 `verifyStoredTicketAttachment` |
| 文件名清洗（去控制符、双向覆盖字符） | `ticketAttachment.ts` 的 `sanitizeAttachmentName` |
| 存储可用性（本地仅非生产或预发；生产需私有 S3） | `ticketAttachment.ts` 的 `ticketLocalEnabled`、`ticketPrivateS3Enabled`、`isTicketStorageAvailable` |
| 状态流转、已解决不可再写 | `ops.ts` 各 `/api/admin/tickets/*` 处理器 |
| 写通知 + 失败回滚 | `ops.ts` 的 `pushSystemNotification`（返回撤销函数）+ 各处理器 try/catch |
| 审计日志 | `appendAuditLog`：`TICKET_ASSIGN`、`TICKET_REPLY`、`TICKET_RESOLVE` |
| 后台按区筛选 | `backend/domain/regionScope.ts` 的 `adminRegionMatches`（按工单所有者当前区） |
| 前端错误映射 | `client/original/ticketCopy.ts` 的 `localizeTicketError` |

## 配置与环境变量

- `S3_ENDPOINT`、`S3_REGION`、`S3_BUCKET`、`S3_ACCESS_KEY_ID`、`S3_SECRET_ACCESS_KEY`、`S3_FORCE_PATH_STYLE`：对象存储连接。
- `S3_BUCKET_VISIBILITY`：工单附件要求为 `private`；`S3_PUBLIC_BASE_URL` 必须**不设置**，否则工单附件存储视为不可用。
- `NODE_ENV`、`STAGING_MODE`：决定是否允许本地磁盘存储（非生产或预发）。
- `STORAGE_DATA_DIR`：本地附件目录的上级数据目录。

## 测试

- 集成：`tests/integration/tickets.spec.ts`（API、附件、隔离、通知）、`tests/integration/s3-tickets.spec.ts`
- 单元：`tests/unit/ticket-attachments.spec.ts`
- e2e：`tests/e2e/tickets.spec.ts`
- 验收截图：`docs/testing/tickets/screenshots/`（三语：submit、my-feedback、detail-reply、detail-resolved、notifications）

## 相关 PR 与设计文档

- 未找到独立的工单设计/计划文档（`docs/superpowers` 下无 ticket 专题）—— 待确认是否有外部 PRD。
- 区筛选规则：[分区说明](../../user-regions.md)
- Postgres 字段：[postgres-field-inventory](../../postgres-field-inventory.md)
- PR 编号：待确认（快照无 git 历史）
- 相关板块：[用户分区](../regions/tech.md) · [数据存储](../data-storage/tech.md) · [后台管理](../admin/tech.md) · [审核与举报](../moderation/tech.md) · [社区与关系](../community/tech.md)

## 已知限制 / 待确认

- 后台没有工单 UI（`admin/` 下无 tickets 页面，`admin/services/adminApi.ts` 也没有工单方法）。
- 后台工单接口只要求「是管理员」，不区分具体权限（`requireAdmin()` 无参数）—— 待确认是否需要专门的客服权限。
- 用户追加回复不通知客服；客服侧没有未读/待办提醒。
- 系统通知无轮询：仅在切换页面时重新拉取。
- `subject` 字段名义上允许 200 字自由文本，前端只提交类型代码；后端未校验必须是 `TICKET_CATEGORIES` 之一。
- 注销中/已注销用户是否还能提交工单、注销后工单如何保留 —— 代码未做限制，待确认（见[账号注销](../account-deletion/product.md)）。
