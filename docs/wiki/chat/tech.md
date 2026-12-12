# 聊天 · 技术文档

> 状态：已上线代码 · 最后核对：main a8062f7（2026-12-12）

## 概览

私信是一对一会话，存在 JSON 运行时状态 `PersistedState.conversations`（消息数组内嵌在会话里，`sequence` 从 1 递增）。没有 WebSocket，前端每 4 秒轮询：列表页轮询 `GET /api/conversations`，会话页用 `?after=<最后 sequence>` 增量拉取并顺带上报已读。会话页同时返回双方之间的订单与订单里程碑事件，供 `ChatOrderPanel` 和时间线系统行使用。

```mermaid
sequenceDiagram
  participant C as ImDetailView
  participant S as /api/conversations
  C->>S: POST (companionId | orderId | userId) 打开/创建会话
  loop 每 4 秒
    C->>S: GET /:id/messages?after=N
    S-->>C: conversation, messages, orderEvents, orders, serverTime
    C->>S: POST /:id/read {through}
  end
  C->>S: POST /:id/messages {content, clientId}
```

## 前端

| 内容 | 文件 |
| --- | --- |
| 视图 | `client/router/routes.ts` 的 `IM`、`IM_DETAIL`（均在 `PROTECTED_VIEWS`，需登录） |
| 会话列表（Message / Friends / Order 三标签） | `client/views/ImView.tsx` |
| 会话详情、发送、轮询、拉黑菜单 | `client/views/ImDetailView.tsx`（`mergeMessages`、`orderEventLabels`、`poll`） |
| 会话内订单面板 | `client/views/ChatOrderPanel.tsx`、`client/views/OrderCompletionActions.tsx` |
| 时间分隔格式 | `client/lib/chatTime.ts`、`client/original/presentationChatTime.ts` |
| 注销提示三语 | `client/components/accountDeletionCopy.ts`（`deletedAccount`、`deletedMessage`） |
| 拉黑文案 | `client/lib/relationshipCopy.ts`（`messagingUnavailable` 等） |
| API 客户端 | `client/services/businessApi.ts`：`openConversation`、`listConversations`、`conversationMessages`、`sendConversationMessage`、`markConversationRead` |
| 进入点 | `client/original/pages/CompanionProfilePage.tsx`（`companionId` / `userId`）、`client/original/OriginalOrders.tsx` 与 `client/views/OrderConfirmView.tsx`（`orderId`）、`ImView` 好友列表（`userId`） |

## 后端接口

全部在 `backend/routes/conversations.ts`，响应统一 `Cache-Control: private, no-store`。

| 方法 | 路径 | 作用 | 鉴权 | 主要错误码 |
| --- | --- | --- | --- | --- |
| POST | `/api/conversations` | 打开或创建会话，body 三选一：`{companionId}` / `{orderId}` / `{userId}`；已存在返回 200，新建 201 | 登录 | `CHAT_ACTION_BLOCKED` 403（封禁/拉黑）、`CHAT_TARGET_REQUIRED` 400、`ORDER_NOT_FOUND`、`ORDER_FORBIDDEN`、`COMPANION_NOT_FOUND`、`CHAT_PEER_NOT_FOUND` 404（含非互关、已注销）、`CHAT_SELF_NOT_ALLOWED`、`CHAT_REGION_UNAVAILABLE` 403、`CHAT_COMPANION_NOT_APPROVED` 409、`CHAT_SAVE_FAILED` 503 |
| GET | `/api/conversations` | 我的会话列表（按 `updatedAt` 倒序，含订单状态、未读数） | 登录 | — |
| GET | `/api/conversations/:id/messages` | 分页消息：`before` / `after`（二选一）、`limit` 1–100 默认 50；附 `orderEvents`、`orders`、`hasOlder`、`serverTime` | 登录且为参与者 | `CHAT_NOT_FOUND` 404、`CHAT_FORBIDDEN` 403、`CHAT_PAGE_INVALID` 400 |
| POST | `/api/conversations/:id/messages` | 发消息 `{content 1–2000, clientId?: uuid}` | 登录且为参与者 | `CHAT_ACTION_BLOCKED` 403（封禁/对方注销/拉黑）、`CHAT_REGION_READ_ONLY` 403、`CHAT_CONTENT_INVALID` 400、`CHAT_RETRY_CONFLICT` 409、`CHAT_SAVE_FAILED` 503 |
| POST | `/api/conversations/:id/read` | 上报已读位置 `{through}`（只前进不后退） | 登录且为参与者 | `CHAT_CURSOR_INVALID` 400、`CHAT_SAVE_FAILED` |

## 数据结构

- JSON state：`PersistedState.conversations[]` = `{ id, participants: [a, b], messages: (DirectMessage & {clientId?})[], readThrough: Record<userId, sequence>, createdAt }`（`backend/domain/types.ts`）。
- shared 类型 `shared/directMessages.ts`：`DirectMessage`（`sequence, senderId, content, createdAt, deletedAt?`）、`ConversationSummary`（`readOnly`、`deletedSenderIds`、`peer.deleted`、`unreadCount`、`orderStatus`、`hasNewOrder`、`updatedAt`）、`ConversationOrderEvent`（`PLACED/ACCEPTED/STARTED/PROOF_SUBMITTED/DISPUTED/COMPLETED/CANCELLED/DECLINED/STOPPED`）、`MessagePage`。
- Prisma 模型 `Conversation`（`participants`、`messages`、`readThrough` 均为 JSON 列），Postgres 镜像见 [data-storage](../data-storage/tech.md)。初始迁移 `20261128101326_initial_v11`。

## 关键流程与规则在代码里的位置

| 规则 | 位置 |
| --- | --- |
| 同一对用户只建一个会话 | `conversations.ts` 的 `ensureDirectConversation`（也被下单流程复用） |
| 好友私聊需互关 | POST `/api/conversations` 中 `ctx.social.follows` 双向判断 |
| 拉黑：不能新建（订单入口除外）、不能发送 | POST 创建处 `social.blocked`（跳过 `orderId`）；发送处对所有参与者判断 |
| 跨区：不能新建；旧会话只读 | `crossRegionReadOnly` → `backend/domain/regionScope.ts` 的 `differentRegions`（任一方未落区也算跨区） |
| `readOnly` 标记（对方注销 / 拉黑 / 跨区） | `summary()` |
| 封禁 PRIVATE_CHAT、冻结、注销中 | `backend/server.ts` 的 `getBanError` |
| 发送幂等 | 发送处理器按 `senderId + clientId` 查重，内容不同返回 409 |
| 未读数 | `summary()`：`readThrough` 之后且非本人发送的条数 |
| 订单事件时间线 | GET messages 处理器的 `orderEvents`（由订单时间戳推导，不存库） |
| 订单超时处理 | 列表和消息接口调用 `expireOrders`（`backend/domain/orderFunding.ts`） |
| 注销清空消息正文 | `backend/domain/accountDeletion.ts`：执行匿名化时把该用户消息替换为 `{sequence, senderId, content:'', createdAt, deletedAt}`（去掉 `clientId`） |
| 前端清空已加载的注销用户消息 | `ImDetailView.tsx` 轮询里按 `deletedSenderIds` 覆盖本地消息 |
| 返回给客户端的消息形状 | `publicMessage()`（有 `deletedAt` 时 content 置空） |

## 配置与环境变量

无专用环境变量。轮询间隔 4000 ms 写死在 `ImView.tsx` / `ImDetailView.tsx`；消息长度和分页上限写死在 `conversations.ts` 的 zod schema。

## 测试

- e2e：`tests/e2e/direct-messages.spec.ts`（审批陪玩私聊、轮询、订单复用会话、重启持久化、非参与者 403）、`tests/e2e/account-deletion.spec.ts`
- 集成：`tests/integration/community-relationships.spec.ts`（拉黑对私聊的影响）、`tests/integration/regions.spec.ts`（跨区只读）、`tests/integration/core-journey.spec.ts`
- 单元：`tests/unit/chat-time.spec.ts`、`tests/unit/account-deletion.spec.ts`（注销清空消息）

## 相关 PR 与设计文档

- [注销设计（聊天处理策略）](../../superpowers/specs/2026-12-11-account-deletion-design.md)、[注销实施计划](../../superpowers/plans/2026-12-11-account-deletion.md)
- [分区设计](../../superpowers/specs/2026-12-11-user-regions-design.md)、[分区说明](../../user-regions.md)
- [社区关系计划](../../superpowers/plans/2026-12-06-community-relationships.md)
- PR 编号：待确认（快照无 git 历史）
- 相关板块：[账号注销](../account-deletion/tech.md) · [用户分区](../regions/tech.md) · [社区与关系](../community/tech.md) · [陪玩与订单](../orders/tech.md) · [审核与举报](../moderation/tech.md) · [数据存储](../data-storage/tech.md)

## 已知限制 / 待确认

- 轮询而非推送：每个打开的会话每 4 秒一个请求；规模上来后需要 WebSocket/推送（App 推送未做）。
- 会话和消息整体存在一份 JSON 状态里，`messages` 无上限增长；按 sequence 切片分页，但写入仍是全量落盘。
- 拉黑时 `orderId` 入口可打开会话但仍不能发消息；PRD 要求「已有订单正常履约」，目前靠订单面板操作，不能文字沟通 —— 待确认是否符合预期。
- 没有图片/语音消息、撤回、群聊（`GROUP_CHAT` 只是封禁项）。
- 注销设计提到「外部备份、Postgres 镜像里的聊天副本不自动清理」，由运维另行处理（`retentionReviewRequired`）。
