# 陪玩与订单 · 技术文档

> 最后核对：陪玩工作数据（PR #158，87e483d，2026-12-31）、按原型 v4 补改确认下单和钱包（分支 fix/proto-v4-wallet-confirm，2026-12-16）、单余额与运营转区（PR #57，2026-12-14）、PR #59（原基线 main f190b10，2026-12-15）、PR #61（原基线 main f190b10，2026-12-15）

## 陪玩工作数据（PR #158）

`GET /api/player/me/work-stats` 在 backend/routes/playerServices.ts 注册。只使用当前会话的账号，未登录返回 401，未通过陪玩审核或资格暂停返回 403。响应禁止缓存，只有聚合数据。

backend/domain/playerWork.ts 按利雅得时间返回最近 30 天的 days 和今日截至当前小时的 todayByHour。分别按 acceptedAt、completedAt 和钱包 timestamp 分桶。收入要求 INCOME 流水属于本人且 referenceId 对应本人的已完成订单，过滤礼物、金币和未入账的记录。接口只读，不修改订单或钱包。

shared/playerWork.ts 提供两端共用的汇总、趋势和三语文案。网页入口在 client/original/SupportingPages.tsx，App 入口在 mobile/src/screens/player.tsx。回归用例见 tests/unit/player-work.spec.ts、tests/integration/core-journey.spec.ts 和 tests/e2e/player-services-real-backend.spec.ts。

## 概览

下单时 `orderFunding.reserve` 冻结金币（`fundingStatus: 'HELD'`），状态机推进到完成时 `complete` 把冻结标为 `SPENT` 并给陪玩加 `settlementDiamonds` 钻石；取消/超时走 `cancel` 按原分配边解冻，优先还款（`RELEASED`）。所有状态变更经 `commit()`：一次 `persistState()`，失败时回滚订单、钱包、钻石钱包、优惠券、风控事件、流水和审计。超时不靠定时任务，而是在下单、列表、操作订单时调用 `expireDue()` 惰性处理。

```mermaid
stateDiagram-v2
  [*] --> CREATED: POST /api/orders (reserve, HELD)
  CREATED --> ACCEPTED: accept
  CREATED --> CANCELLED: cancel / reject / 15 分钟 ACCEPT_TIMEOUT
  ACCEPTED --> IN_SERVICE: 双方 start
  ACCEPTED --> CANCELLED: cancel / 15 分钟 START_TIMEOUT
  ACCEPTED --> DISPUTED: report-start-issue
  IN_SERVICE --> AWAITING_COMPLETION: submit-completion (截图)
  IN_SERVICE --> COMPLETED: 买家 complete
  IN_SERVICE --> CANCELLED: abort (COMPANION_STOPPED)
  AWAITING_COMPLETION --> COMPLETED: 买家 complete(proofId) 或到期自动确认
  AWAITING_COMPLETION --> DISPUTED: dispute (1-3 附件)
  DISPUTED --> CANCELLED: 后台 FORCE_CANCEL (ADMIN_CANCELLED)
  DISPUTED --> COMPLETED: 后台 SETTLE_DISPUTE
```

## 前端

| 文件 | 作用 |
| --- | --- |
| `client/views/OrderConfirmView.tsx` | 视图 `ORDER_CONFIRM`：选服务、确认框、`requestId` 防重、错误提示。排版按原型 v4：`PageHeader`、扁平分区（不用 `GlassCard`）、底部固定实底栏放确认按钮，页面留 `pb-32` 让 Final Price 滚到栏上方 |
| `client/views/ImDetailView.tsx` + `client/views/ChatOrderPanel.tsx` | 聊天页内订单卡片与操作 |
| `client/original/OriginalOrders.tsx` | 同一个订单列表：`MY_ORDERS` / `PURCHASE_HISTORY`（默认 My orders）、`PLAYER_ORDERS`（默认 Customer orders）、消息页 Orders 标签（`embedded`）；`ORDER_DETAIL`；评价表单。列表按当前子标签、状态标签、日期范围和搜索词（输入停 300 毫秒后发）调 `listOrderPage(token, { ...orderListFilter(owner, tab), from, to, q, limit: 20, cursor })`，全部由服务端筛选（All/Completed 用 `tab`，「争议被后台取消算已完成」也由服务端判断，前端只把这种单显示为已完成），新到旧分页；滚到列表底部自动读下一页，游标失效（`ORDER_FILTER_INVALID`）时从第一页重读。每 4 秒在后台重读已显示的行（一次最多 100 条）。详情调 `getOrder(token, id)`（每 4 秒重读；`ORDER_NOT_FOUND` / `ORDER_FORBIDDEN` 显示「订单不可用」）。操作接口返回同一查看者视图，直接替换该行，不再额外重读。买卖方判断只用响应里的 `viewerRole`（聊天页订单卡片也是）。服务结束时间直接用 `serviceEndedAt`。前进进入列表时重置到入口对应的子标签，返回时保留 |
| `client/lib/orderTime.ts` | 订单时间格式 `YYYY/MM/DD HH:mm`、日期范围（`startsAfterEnd`；`dayRangeBounds` 把所选日期换成发给服务端的 `from`/`to` 毫秒）、本地日期（`localDay`、`isFutureDay`：日期滚轮的默认值和「不能选未来」都用它，不用 `toISOString()` 的 UTC 日期） |
| `client/components/DateRangeSheet.tsx` + `client/original/DatePickerModal.tsx` | 订单日期范围弹层和日期滚轮；滚轮先改草稿，点 Confirm 才生效，起始晚于结束时不能确认（钱包流水共用同一个滚轮，判断在 `presentationModel.dateRangeInvalid`） |
| `client/views/OrderCompletionActions.tsx` | 提交截图、查看截图、确认完成、争议附件、停止服务 |
| `client/components/CancelOrderDialog.tsx`、`client/components/ConfirmDialog.tsx` | 取消确认框、通用二次确认框（拒单用） |
| `client/lib/orderList.ts` | 列表筛选参数：`orderListFilter`（子标签 + 状态标签 → `role` / `status` / `excludeStatus`）、`orderListQuery`（拼查询串）、`orderTabStatuses`（Ongoing = `ACCEPTED,IN_SERVICE,AWAITING_COMPLETION,DISPUTED`；Completed = `COMPLETED,CANCELLED`，其中被取消但不算完成的由前端去掉） |
| `client/i18n/serviceUnit.ts` | 计价单位三语文案：`localizeServiceUnit`、`serviceUnitSuffix`（/h、/match）、`perServiceUnit`（per hour）、`servicePricePlaceholder`、`serviceQuantity`（「3 matches」，阿语按单数/双数/复数变形）；未知单位一律按小时 |
| `client/lib/resolveOrderContext.ts` | 订单上下文解析 |
| `client/original/PlayerReviewPages.tsx` | 陪玩收入/评价页 |
| `client/original/pages/ApplyPlayerPage.tsx` + `ApplyPlatformSheet.tsx` + `PlayerServiceFormPage.tsx` | 视图 `APPLY_PLAYER`（四步申请）和 `APPLY_PLAYER_SERVICE_FORM`（服务表单）；新增文案在 `client/original/applyCopy.ts`；可选单位用 `shared/serviceUnits.ts` 的 `serviceUnits`（hour、match）；打法风格的 20 字截断在 `client/original/playStyleInput.ts`（`clampPlayStyle`，按码点计数、不切开组合表情）；提交调 `applyCompanion(gameName, intro, hourlyRate, serviceUnit)` |
| `client/services/businessApi.ts` | `listOrders(token, filter?)`、`getOrder`、`createOrder`、`updateOrder`、`confirmOrderCompletion`、争议/截图上传、`createReview` 等 |
| `client/original/pages/NotificationsPage.tsx` + `client/original/presentationModel.tsx` | 通知页「Order」标签：`listSystemNotifications` 带 `?includeOrders=true`，同一份收件箱里 `kind: ORDER_CHANGED` 的行放 Order 标签、其余放 System 标签；文案 `ticketCopy.orderNotificationTitles[orderEvent]`（`client/original/ticketCopy.ts`，en/ar/tr）。点一行 `PUT /api/notifications/system/read {id}` 后 `setSelectedOrder({id: orderId})` 进 `ORDER_DETAIL`。Order 标签「全部已读」用 `markOrderNotificationsRead`：System 没有未读时发一次带 `includeOrders=true` 的 `{}`，否则逐条按 id 标，避免把 System 标签一起标掉 |
| `admin/AdminWorkbench.tsx` | 后台「订单管理」：查看凭证、退款关闭/强制取消、判给陪玩 |

## 后端接口

| 方法 | 路径 | 作用 | 鉴权 | 主要错误码 |
| --- | --- | --- | --- | --- |
| POST | `/api/orders` | 下单并冻结（优惠券使用受 `COUPONS_ENABLED` 控制，默认关闭；仅支持 `couponGrantId`，已存在的历史幂等重试照常返回原单） | 登录 | 403 `ORDER_ACTION_BLOCKED`、409 `ORDER_REQUEST_MISMATCH`、503 `COUPON_FEATURE_UNAVAILABLE`、400 `COUPON_PARAMETER_UNSUPPORTED`、404 `ORDER_COMPANION_NOT_FOUND`（含跨区）、409 `ORDER_COMPANION_UNAVAILABLE`、409 `ORDER_RELATION_UNAVAILABLE`、409 `ORDER_SELF_BOOKING`、409 `ORDER_COMPANION_NOT_APPROVED`、409 `ORDER_GAME_REQUIRES_REVIEW`、409 `ORDER_SERVICE_UNAVAILABLE`、422 `PRICE_OUT_OF_LEVEL_BAND`、409 `WALLET_DEBT_BLOCKED`、409 `WALLET_INSUFFICIENT_BALANCE` |
| GET | `/api/orders` | 本人买/卖的订单（先 `expireDue`） | 登录 | — |
| POST | `/api/orders/:id/accept` | 陪玩接单 | 登录（陪玩） | 403 `ORDER_FORBIDDEN`、409 `ORDER_INVALID_TRANSITION`、403 `ORDER_ACTION_BLOCKED` |
| POST | `/api/orders/:id/start` | 确认开始 | 登录（双方） | 409 `ORDER_INVALID_TRANSITION` |
| POST | `/api/orders/:id/report-start-issue` | 开始异常转审核 | 登录（双方） | 400 `VALIDATION_ERROR`、409 `ORDER_INVALID_TRANSITION` |
| POST | `/api/orders/:id/submit-completion` | 上传完成截图（raw 图片体） | 登录（陪玩） | 400 `ORDER_PROOF_INVALID` |
| GET | `/api/orders/:id/completion-proof`、`/api/orders/:id/dispute-attachments/:attachmentId` | 读凭证 | 登录（双方） | 404 `ORDER_PROOF_NOT_FOUND` |
| POST | `/api/orders/:id/complete` | 买家确认完成并结算 | 登录（买家） | 409 `ORDER_PROOF_REVIEW_REQUIRED`、409 `ORDER_SETTLEMENT_CLOSED`、409 `ORDER_COMPANION_UNAVAILABLE` |
| POST | `/api/orders/:id/cancel` | 取消（CREATED 仅买家） | 登录 | 403 `ORDER_FORBIDDEN` |
| POST | `/api/orders/:id/reject` | 陪玩拒单 | 登录（陪玩） | 409 `ORDER_INVALID_TRANSITION` |
| POST | `/api/orders/:id/abort` | 陪玩中止服务 | 登录（陪玩） | 409 `ORDER_INVALID_TRANSITION` |
| POST | `/api/orders/:id/dispute` | 买家争议（multipart：`reason` + `attachments`） | 登录（买家） | 400/413 `ORDER_DISPUTE_ATTACHMENTS_INVALID`、400 `VALIDATION_ERROR` |
| GET | `/api/orders?role=&status=&excludeStatus=` | 列表筛选：`role` = `buyer` / `companion`；`status`、`excludeStatus` 为逗号分隔的订单状态（待接单 = `CREATED`）。不带参数时行为不变。买家视角不含待接单：`?role=buyer&excludeStatus=CREATED`；陪玩视角：`?role=companion` | 登录 | 400 `ORDER_FILTER_INVALID` |
| GET | `/api/orders/:id` | 订单详情（先 `expireDue`），字段同列表行 | 登录（买家或该单陪玩） | 404 `ORDER_NOT_FOUND`、403 `ORDER_FORBIDDEN` |
| POST | `/api/companions/apply` | 陪玩申请 / 修改服务；`serviceUnit`（`hour` / `match`，可省略）是 `hourlyRate` 的计价单位，省略时保留已存的单位，首次申请默认 `hour`；单位变了和改价一样回到 `PENDING_REVIEW` | 登录 | 400 `INPUT_INVALID`、422 `PRICE_OUT_OF_LEVEL_BAND`、422 `COMPANION_GAME_INVALID` |
| GET | `/api/companions/me`、`/api/companions`、`/api/companions/:id`、`/api/companions/rankings` | 都带 `serviceUnit`；前三个还带 `services[]`（每项 `unit` 为 `hour` / `match`） | 见各接口 | — |
| POST | `/api/reviews` | 写评价 | 登录（买家） | 403 `REVIEW_BUYER_ONLY`、409 `REVIEW_ORDER_NOT_COMPLETED`、409 `REVIEW_ALREADY_EXISTS`、400 `REVIEW_FEEDBACK_INVALID`、422 `CONTENT_WORDLIST_BLOCKED`（`details.field: "content"`，不产生评价记录，可改后重交） |
| GET | `/api/reviews` | 本人写的 / 收到的评价 | 登录 | — |
| GET | `/api/dashboard/business` | 订单与评价汇总 | 登录 | — |
| GET | `/api/admin/orders` | 后台订单列表（按区） | `ORDER_OPERATE` | — |
| POST | `/api/admin/orders/:id/action` | `FORCE_CANCEL` / `SETTLE_DISPUTE` / `RESOLVE_DISPUTE` | `ORDER_OPERATE` | 409 `ORDER_ALREADY_SETTLED`、409 `ORDER_DISPUTE_NOT_SETTLEABLE`、409 `ORDER_FUNDING_REQUIRES_RESOLUTION` |
| GET | `/api/admin/orders/:id/completion-proof` 等 | 后台读凭证 | `ORDER_OPERATE` | 404 `ORDER_PROOF_NOT_FOUND` |

路由文件：`backend/routes/business.ts`、`backend/routes/adminReview.ts`。

### 本人订单查询

- `from` 和 `to` 是下单时间的毫秒时间戳，均含边界，可只传一端。`q` 最多 128 字符，忽略大小写匹配服务名或订单 ID。
- `tab=ALL` 排除普通取消，`tab=COMPLETED` 包含已完成及管理员取消的争议单。争议依据为 `serviceDisputedAt`、`startException` 或 `disputeReason`。原始状态和账务不变。`status` 和 `excludeStatus` 仍按原始状态取交集。
- 未传 `limit` 和 `cursor` 时保留原数组和顺序。传任一项时按创建时间、ID 降序返回 `{items,nextCursor}`，末页为 null。每页 1–100 条，默认 20。下一页沿用原筛选，传回上页 nextCursor。游标不在本人筛选结果中时返回 400，刷新首屏。

## 数据结构

- `PersistedState.orders`（`backend/domain/types.ts`，`OrderEntity`）：`status`、`totalPrice`、`moneyPolicy` 快照、`settlementDiamonds`、`fundingStatus`（`HELD`/`SPENT`/`RELEASED`）、`acceptBy`、`startBy`、`buyerStartConfirmedAt`/`companionStartConfirmedAt`、`startTimedOutFor`、`startException`、`completionProof`、`disputeReason`、`disputeAttachments`、`serviceDisputedAt`、`cancellationReason`、`settlementDone`、`createRequestId`/`createRequestSignature`。
- `PersistedState.reviews`：`rating`、`content`、`status`（`PENDING`/`APPROVED`/`REJECTED`）、`moderationReason`、`accountDeletedAt`。
- 计价单位（`shared/serviceUnits.ts`）：`ServiceUnit = 'hour' | 'match'`。存储上是三个字符串字段：`companions[].serviceUnit?`（`hourlyRate` 的单位，新增）、`companions[].services[].unit`、`orders[].serviceUnit?`（下单时的快照）。读取一律经 `normalizeServiceUnit`：`hour` / `小时` 等读作 `hour`，`match` / `game` / `局` 等读作 `match`，缺失或认不出的读作 `hour`；旧数据不改写。写入只接受这两种（后台服务 JSON 里的旧写法会被存成规范值，认不出的 400）。
- 订单时间：`createdAt`（下单）、`startedAt`（服务开始）、`serviceEndedAt?`（服务结束，新增）。所有用户订单响应行（列表、详情、下单、操作、聊天）带 `serviceStartedAt`、`serviceEndedAt`（没有为 `null`）、`serviceUnit`、`viewerRole`（`buyer` / `companion`）。`serviceEndedAt` 由 `orderFunding.commit()` 在订单离开 `IN_SERVICE` 时写入一次；没有该字段的旧订单读取时按 `completionProof.submittedAt` → `completedAt` → `cancelledAt` 推出（`backend/domain/orderView.ts`）。
- 以上两个新字段都是可选字段，JSON 存储不升版本；Prisma 迁移 `20261215090000_service_unit_and_service_end` 只加 `Companion.serviceUnit`、`Order.serviceEndedAt` 两个可空列。
- `shared/schemas.ts`：`CreateOrderSchema`（`quantity` 1–100、`requestId` 8–80 位）、`ReportStartIssueSchema`（reason ≤500）。
- `shared/reviews.ts`：`reviewFeedbackLimit = 500`。`shared/disputeAttachments.ts`：最多 3 个，图片 5MB，视频 200MB。
- 凭证文件存数据目录下的 `order-proofs/`（数据目录由 `STORAGE_DATA_DIR` 指定，未设置时为 `backend/data/`；权限 0600），不在对象存储。
- Prisma：`Order`、`Review`、`RiskEvent`；枚举 `OrderStatus`、`OrderFundingStatus`、`OrderCancellationReason`、`OrderStartTimedOutFor`、`ReviewStatus`。迁移：`prisma/migrations/20261128101326_initial_v11`、`20261211002000_current_json_compatibility`。

## 关键流程与规则在代码里的位置

| 规则 | 位置 |
| --- | --- |
| 冻结 / 退回 / 结算 / 超时 | `backend/domain/orderFunding.ts`：`reserve`、`cancel`、`complete`、`expireDue`、`commit`；`ACCEPT_ORDER_WINDOW_MS`、`START_CONFIRMATION_WINDOW_MS`（各 15 分钟） |
| 欠款禁下单 | `backend/routes/business.ts` `POST /api/orders` + `orderFunding.reserve` 抛 `WALLET_DEBT_BLOCKED` |
| 同区限制 | `backend/domain/regionScope.ts`：`companionRegion`、`viewerRegion` |
| 价格范围 | `backend/domain/companionProfile.ts`：按游戏、按计价单位的范围（默认 5–60 金币）。等级不限制价格；`backend/policy/leveling.ts` 的 `rankingGroupFromPrice` 只用于推荐排行分组 |
| 结算钻石 | `business.ts`：`settlementDiamonds = floor(totalPrice × orderDiamondsPerCoin)` |
| 状态与权限校验 | `business.ts`：`actionOrder()` |
| 计价单位 | `shared/serviceUnits.ts`；`backend/domain/publicCompanion.ts`：`companionServiceUnit`、`bookableServices`；下单快照在 `business.ts` `POST /api/orders`。陪玩修改服务时，已配置的第一个服务（基础价）的单价和单位随之同步 |
| 订单视图、时间、列表筛选 | `business.ts`：`orderView()`、`OrderListQuery`；`backend/domain/orderView.ts`：`orderServiceFields`、`serviceEndedAt` |
| 争议附件嗅探 | `backend/storage/disputeAttachment.ts`：`disputeAttachmentMime` |
| 评价敏感词 | `business.ts`：`MODERATION_BLOCKLIST` |
| 争议开风控事件 | `orderFunding.moveToReview` → `createRiskEvent('ORDER_DISPUTE')` |
| 陪玩排序 / 等级周结算 | `backend/algo/m6Exposure.ts`、`backend/algo/m5LevelEngine.ts`、`backend/jobs/settlementCron.ts` |

## 语音问候

- 合同：`shared/voiceGreeting.ts`（格式、时长、大小、路径、`inspectVoice` 真实内容检查、`encodeVoiceWav`）。表单字段 `presentation.voiceGreeting = { audioKey, durationSec }`，可为 `null`。
- 格式：WAV，PCM 16 位单声道，8–48 kHz（网页端固定转成 16 kHz，30 秒不到 1 MB，上限 3 MB）。选它的理由：所有浏览器包括 iPhone Safari 都能播；浏览器录出来的格式不通用（Chrome/Firefox 是 WebM/Opus，Safari 是 MP4/AAC）；服务端能直接从字节算出真实时长，不需要转码，也不用信客户端。
- 上传：`POST /api/uploads/signed`，`purpose: "player_voice"`，`mime: "audio/wav"`；本地走 `/api/uploads/dev-put`（写入前就做同样的内容检查）。
- 存储位置：对象存储 `uploads/<userId>/player_voice/<32 位十六进制>.wav`（私有桶）；开发存储 `<DATA_DIR>/player-images/uploads/<userId>/player_voice/`。代码在 `backend/storage/playerVoice.ts`。
- 提交时（`POST /api/player/applications`）服务端读回文件，检查真实格式、大小、时长，并用算出来的时长覆盖客户端报的；不是本人的 key 或检查不过返回 422 `PLAYER_ATTACHMENT_INVALID`，`field: voiceGreeting`。
- 读取：
  - `GET /api/player/voice/:key`：已通过的录音，不需要登录。条件在 `voiceIsPublic`（陪玩已通过且未暂停、账号未注销未冻结、该游戏为 APPROVED 且当前就是这条）。
  - `GET /api/player/applications/:applicationId/voice`：申请里的录音。本人随时；审核人只在待审期间；平台审核人（内容管理员、超级管理员）在这条录音正是该游戏公开的那条时也能听，便于下架前核对。
  - `GET /api/player/me/voice/:key`：本人自己的（草稿、待审、已通过）。
  - 三个接口都支持 `Range`（Safari 播放前会先发范围请求），都是 `Cache-Control: private, no-store`，下架后立即失效。
- 对外数据：`GET /api/companions`、`/api/companions/:id` 的 `voice`（整个陪玩用）和 `games[].voice`（每个游戏），值为 `{ url, durationSec }` 或 `null`。
- 删除规则在 `backend/domain/voiceGreeting.ts`：文件一旦没有草稿、待审申请、已通过游戏引用就删；从没提交过的上传在该账号下次申请上传地址时清掉（存满一天后）。
- 平台下架：`POST /api/admin/player/applications/:applicationId/voice/removal`，请求体 `{ reason }`（必填，去空格后 1–80 字），要带 `Idempotency-Key`。权限：`COMPANION_REVIEW` 且角色为内容管理员或超级管理员（和审核申请同一条判断 `reviewSource`）；其他人 403。只对已通过、带录音的申请有效，否则 404；缺原因 422 `PLAYER_REASON_REQUIRED`。这条录音正是该游戏公开的那条时，从游戏上摘掉并返回 `removed: true`，写操作日志 `PLAYER_VOICE_REMOVED`（目标是申请编号，附 `userId`、`gameId`、`audioKey`、`durationSec`、`reason`），发通知，再按上面的删除规则删文件；已经不在游戏上（下架过或被换掉）返回 200 `removed: false`，什么都不做。申请详情里 `presentation.voiceGreeting.removable: true` 表示当前查看者可以下架，后台按钮只看这个字段。
- 下架通知：系统通知类型 `PLAYER_VOICE_REMOVED`，`preview` 是「游戏名 · 原因」，编号由收件人和录音 key 算出，同一条录音只发一次。标题在 `shared/ticketCopy.ts` 的 `systemNotificationTitles`（网页和 App 共用）。不在 `shared/notificationPreferences.ts` 的可静音清单里，所以总会提醒。数据库枚举 `SystemNotificationKind` 多一个值，迁移 `20261230190000_player_voice_removed_notification`（只有一行 `ALTER TYPE ... ADD VALUE`）；`storage.json` 的 schema 版本不变。回滚时只回退代码、保留这个枚举值：旧版网页会把已有的这类通知显示成没有标题、只有原因的一行，旧版 App 不显示它，接口不报错。
- 前端：`client/voice/`（`voicePlayer.ts` 全页唯一播放器，`useVoiceKey` 给页面原有的播放键接上试听，`VoiceKey.tsx` 是表单和审核页的试听条，`VoiceGreetingField.tsx` 录音，`voiceAudio.ts` 解码转 WAV）。
- 数据：`storage.json` 的 schema 版本没变（仍是 17），`voiceGreeting` 多了可选的 `audioKey`；Prisma 里该列本来就是 Json，没有新迁移。`scripts/pg-snapshot-schema.ts` 已重新生成。
- 测试：`tests/unit/voice-greeting.spec.ts`、`tests/integration/voice-greeting.spec.ts`、`tests/e2e/voice-greeting.spec.ts`（真实点击；用 Chromium 的假麦克风设备录音）；下架是 `tests/integration/voice-takedown.spec.ts`、`tests/e2e/voice-takedown.spec.ts`。

## 配置与环境变量

| 变量 | 用途 |
| --- | --- |
| `MONEY_POLICY_JSON` | 改 `orderDiamondsPerCoin` 等，只影响新订单 |
| `SETTLEMENT_CRON_DISABLED`、`SETTLEMENT_TZ` | 陪玩等级周结算任务开关和时区 |
| `STORAGE_DATA_DIR` | JSON 数据目录（凭证目录不跟随，见下） |

## 测试

- 单元：`tests/unit/order-funding.spec.ts`、`tests/unit/public-companions.spec.ts`、`tests/unit/order-time.spec.ts`、`tests/unit/service-units.spec.ts`
- 集成：`tests/integration/core-journey.spec.ts`、`tests/integration/admin-operations.spec.ts`、`tests/integration/v4-orders-reports.spec.ts`
- 回归：`tests/regression/companion-pricing-band.spec.ts`
- E2E：`tests/e2e/order-funding.spec.ts`、`tests/e2e/orders-redesign.spec.ts`（订单列表、详情、接单/拒单、日期范围，英语和阿语）、`tests/e2e/companion-review.spec.ts`、`tests/e2e/live-companions.spec.ts`、`tests/e2e/apply-service-form.spec.ts`（申请四步和服务表单，英语 + 阿语 RTL + 土语 360px）、`tests/e2e/order-notifications.spec.ts`（Order 标签、红点、点开详情、全部已读不动 System，英语和阿语）
- 算法金标：`tests/golden/m5`、`tests/golden/m6`

## 相关 PR 与设计文档

- [卡 1：陪玩发现与下单](../../card-1-plan.md)
- [卡 2：图片与陪玩详情](../../card-2-verification.md)
- [卡 3：私信](../../card-3-verification.md)
- [卡 4：陪玩人工审核](../../card-4-verification.md)
- [卡 5：金额配置](../../card-5-verification.md)
- [卡 8 验收](../../testing/card8/verification.md)
- 相关板块：[聊天](../chat/tech.md) · [钱包](../wallet/tech.md) · [资产账本](../asset-ledger/tech.md) · [用户分区](../regions/tech.md) · [后台管理](../admin/tech.md) · [数据存储](../data-storage/tech.md)

## 已知限制 / 待确认

- `AWAITING_COMPLETION` 按[完成确认期限](auto-confirm.md)处理。
- `POST /api/reviews` 未校验 `rating` 在 1–5（`Number(rating || 5)`）。
- `ORDER_HOLD` + `ORDER_PAY` 双记负数导致流水求和双扣；账本卡 1 修。
- 新凭证写在数据目录下；改过数据目录之前留在 `backend/data/order-proofs/` 的文件仍会被读到，不会被移动或删除（见 `backend/storage/localFiles.ts`）。
- `RESOLVE_DISPUTE` 只处理无冻结的历史争议单。
- 优惠券逻辑仍在下单接口里，但功能已暂停（主人定）；前端不传 `couponGrantId`。
- 按局收费的价格范围按游戏和计价单位配置（字段名仍叫 `hourlyRate`），数量上限 100。
- `settlementCron` 调用时传空统计，周结算实际未生效。
- 语音问候：iPhone Safari 真机没验证；注销后的对象存储文件由注销清除任务删（见「语音问候」）。
