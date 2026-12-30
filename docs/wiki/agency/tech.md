# 公会中心 · 技术说明

> 最后核对：分支 feat/agency-center-ui（2026-12-18，前端；样式已改为原型 v4，接口对齐后端卡 1–7 的实现，未合入）

这里写的是网页前端。后端在 `backend/routes/agencies.ts`、`backend/routes/playerApplications.ts`（卡 1–7），前端这条分支没有改动 `backend/`、`prisma/`、钱包和订单。

## 文件

| 位置 | 内容 |
|---|---|
| `shared/agency.ts` | 后端定稿的接口约定（卡 0，PR #66）：路径表 `AGENCY_API_ROUTES`、每种数据的 zod 结构和类型、错误码、长度上限。前端只引用，不改 |
| `client/services/agencyApi.ts` | 全部公会请求的唯一封装。页面不直接 `fetch` |
| `client/i18n/agencyMessages.ts` | 英语、阿语、土耳其语文案，键都以 `agency.` 开头，展开进 `messages.ts` |
| `client/original/agency/agencyModel.ts` | 纯函数：未加入状态判断、剩余时间、失败分类 |
| `client/original/agency/agencyState.ts` | 入口数据的 store，列表读取和「提交一次」的 hook |
| `client/original/agency/AgencyParts.tsx` | 公会页面共用的小组件 |
| `client/original/agency/AgencyPlayerApplicationSheet.tsx` | 会长查看成员陪玩申请详情的底部弹层 |
| `client/components/PrivateImage.tsx` | 带登录态读取的图片：用令牌请求，读不到就显示占位图 |
| `client/original/agency/Agency*Page(s).tsx` | 各页面 |
| `tests/helpers/agencyMock.ts` | e2e 用的 `page.route` 替身后端（只在测试里），用来摆出各种状态。按约定的路径表匹配请求，并用约定的结构检查每个请求和每个回应 |

路由是 `client/router/routes.ts` 里新增的十个 `AGENCY_*` 视图，都在 `PROTECTED_VIEWS` 里（要登录）。入口在 `MePage.tsx`。通知中心对 `AGENCY_` 开头的系统通知类型统一处理：点开进公会中心。

## 样式

全部页面用原型 v4 的颜色变量（`bg-canvas`、`bg-surface-1`、`text-ink-2`、`bg-brand`、`border-line` 等，定义在 `client/index.css`），不写色值，也不用 Tailwind 的 purple / gray 色阶。

复用的公共部件：`PageHeader`（标准返回箭头）、`FlatRow` / `FlatRows` / `GroupLabel` / `SectionHeading`（平铺行）、`SheetAction`（整行按钮）、`BottomSheet`（拒绝原因、陪玩申请详情）、`ConfirmDialog`（二次确认和单按钮提示）、`EqualTabs`、`ResilientImage`、`formatOrderTime`、复制和 toast。行内的小按钮是 `AgencyParts.tsx` 里的 `RowButton`（34px 胶囊，点击区 44px）。页面上没有卡片和徽章，状态用文字颜色表示。

## 接口

路径、方法、字段都以 `shared/agency.ts` 为准。`agencyApi.ts` 里每个请求按名字从 `AGENCY_API_ROUTES` 取方法和路径，不自己写路径，所以不会和后端注册的路由走偏。下表只是方便查看。

| 方法和路径 | 用途 |
|---|---|
| `GET /api/agencies/me` | 入口查询：身份、允许的操作、冷却到期时间、公会、最近申请、待处理邀请、退出申请、会长概览 |
| `GET /api/agencies/search?q=&cursor=` | 按公会 ID、名称、会长公开 ID 搜索（`q` 最长 64） |
| `GET /api/agencies/me/applications`、`GET /api/agencies/me/invitations` | 我的申请记录、我收到的邀请（邀请列表包含已答复和已过期的） |
| `GET /api/agencies/covers/:key` | 封面图片，见下面「封面」 |
| `POST /api/agencies/applications`、`PUT …/:id`、`POST …/:id/withdraw` | 创建公会申请：提交、被拒后重提、撤回。名称与简介经内容词表检查，命中返回 422 `CONTENT_WORDLIST_BLOCKED`（`details.field`: `name` 或 `intro`） |
| `POST /api/agencies/:id/join-requests`、`POST /api/agencies/join-requests/:id/withdraw` | 申请加入、撤回 |
| `POST /api/agencies/invitations/:id/respond` | 接受或拒绝邀请 |
| `GET /api/agencies/:id/members?q&filter&cursor`、`DELETE …/members/:membershipId` | 成员列表、移除成员 |
| `POST /api/agencies/:id/leave-requests`、`POST /api/agencies/leave-requests/:id/withdraw`、`…/appeal` | 退出申请：提交、撤回、向平台申诉 |
| `GET /api/agencies/:id/join-requests`、`…/player-applications`、`…/leave-requests` | 会长的三个审核队列 |
| `GET /api/player/applications/:id`、`…/evidence/:n`、`GET /api/player/covers/:key` | 会长看一条陪玩申请的详情、截图、封面（截图和封面要带登录态） |
| `POST /api/agencies/join-requests/:id/decision`、`POST /api/player/applications/:id/decision`、`POST /api/agencies/leave-requests/:id/decision` | 会长通过或拒绝（拒绝带原因） |
| `GET/POST /api/agencies/:id/invitations`、`GET /api/agencies/:id/invitees/:userId` | 已发邀请、发邀请、发之前按公开用户 ID 查人 |
| `POST /api/agencies/invitations/:id/revoke` | 会长撤销还没答复的邀请 |
| `POST /api/agencies/:id/profile-changes` | 编辑公会资料，提交审核。只检查本次改动的名称或简介，命中返回 422 `CONTENT_WORDLIST_BLOCKED`（`details.field`: `name` 或 `intro`） |

写请求都带 `Idempotency-Key`；带版本的对象提交时带 `expectedVersion`。会长审核陪玩申请用的是和运营后台共用的那个接口，回应是 `PlayerApplicationDecisionResponse`。移除成员的回应是这条成员关系（200），前端不依赖它的内容。

## 按钮由谁决定

按钮显示不显示，看后端在每个对象上给的 `allowedActions`，前端不根据状态自己推断：

| 按钮 | 依据 |
|---|---|
| 创建公会、去申请、接受邀请的总开关 | 入口查询的 `allowedActions`（`CREATE_AGENCY` / `APPLY_JOIN` / `ACCEPT_INVITATION`） |
| 搜索结果里的「申请加入」 | 该结果的 `allowedActions` 含 `APPLY_JOIN`，并且入口查询也允许 |
| 邀请的「接受」「拒绝」 | 该邀请的 `allowedActions`（接受还要入口查询允许） |
| 已发邀请的「撤销」 | 该邀请的 `allowedActions` 含 `REVOKE` |
| 申请的「撤回」「重新提交」，退出申请的「撤回」「申诉」，审核队列的「通过」「拒绝」 | 各对象自己的 `allowedActions` |

不允许的操作不显示（不是置灰）。唯一的本地判断是冷却时间：`cooldownUntil` 没到时，创建、申请、接受一律关闭，它只会关、不会开。

成员行没有 `allowedActions`（约定里成员行只有身份字段），所以会长页的「移除」是：不是会长本人那一行就显示。

## 错误处理（联调说明 5.2）

| 状态码 | 前端做法 |
|---|---|
| 网络失败、超时 | 提示重试。请求没有得到任何回应时，同样内容再提交会沿用同一个 `Idempotency-Key` |
| 401、403 | 丢掉已缓存的数据，关闭操作入口 |
| 404 | 读取：显示「加载失败」和重试（后端没上线时就是这个情况） |
| 409 | 提示一行，重新读最新状态；不自动重做操作 |
| 422（旧接口的 400）并带 `error.details.field` | 错误显示在对应输入项，保留已填内容 |

提交按钮用一个同步锁防连点：第一次请求返回前，第二次点击不会发请求。

## 封面

上传沿用现有的签名上传流程：`POST /api/uploads/signed`（`purpose: agency_cover`）拿到地址，再 `PUT` 文件。没有新建任何存储。

读取分两种，地址都是 `/api/agencies/covers/:key`：

| 封面 | 谁能读 | 前端怎么读 |
|---|---|---|
| 已通过审核、公会正在用的封面 | 任何人，不用登录 | 普通 `<img>`（`ResilientImage`） |
| 创建申请里待审或被拒的封面、资料修改里待审的封面 | 提交人和平台 | `PrivateImage`：带令牌请求，转成本地图片再显示 |

`PrivateImage` 读不到时（没权限、已删除、断网）显示占位图，页面不报错。它只请求本站 `/api/` 开头的地址，令牌不会发到别处。用哪一种由页面决定：公会资料（`AgencySummary`）里的封面按公开读，申请和资料修改（`profile`）里的封面按带登录态读。

## 陪玩申请详情

会长在「陪玩申请」队列里点「查看详情」，底部弹层每次打开都重新请求 `GET /api/player/applications/:id`，显示游戏资料、自我介绍、截图、封面和报价。截图和封面用 `PrivateImage` 读。请求返回 401 / 403 / 404 时，弹层只显示「无权限」，不显示任何申请内容；关闭后重新读队列。

## 多语言和排版

- 三种语言文案齐全，单元测试检查键和占位符一致。
- 用户填写的文字（公会名、简介、原因）用 `dir="auto"`；句子里插入的时间用方向隔离符包住，避免阿语里日期和时间顺序颠倒。
- 剩余时间用 `Intl.NumberFormat` 的单位格式，各语言单复数由浏览器处理。
- 时间按设备时区显示。
- 会长审核页的三个标签用短名（Join / Player / Leave），完整队列名写在标签下面：三个完整名字在手机宽度下放不下。

## 测试

- 单元：`tests/unit/agency-model.spec.ts`（状态判断、名称规则、剩余时间、失败分类、三语文案一致）；`tests/unit/agency-api-contract.spec.ts`（约定里的每条路由，前端发出的方法、路径、`Idempotency-Key`、请求体都符合约定；断网重试沿用同一个键；测试数据符合约定的结构）。
- e2e（替身后端）：`tests/e2e/agency-center.spec.ts`，用 `page.route` 摆出每一种状态。覆盖五种未加入状态、成员页、退出各阶段（含 72 小时转平台）、会长三类审核、陪玩申请详情和失权、邀请和撤销邀请、邀请记录、移除确认、封面的公开读取 / 带登录态读取 / 占位、注销页的会长提示（三语）、接口缺失时的加载失败、断网重试、409、403、422、连点只提交一次；并在英语、阿语、土耳其语下逐页检查 360×800 不横向溢出、可点区域不小于 44×44。每个测试结束时还检查：没有任何请求或回应落在约定之外。
- e2e（真实后端）：`tests/e2e/agency-real-backend.spec.ts`，不做任何替身，在一次性的本地服务上走一遍：创建并上传封面 → 平台通过 → 改资料待审 → 发邀请并撤销 → 另一个用户搜索并申请 → 会长通过 → 成员申请退出 → 会长同意 → 平台终审 → 冷却提示 → 会长打开注销页。平台的三次决定直接调后台接口。
- 截图：`AGENCY_SCREENSHOTS=<目录> pnpm exec playwright test tests/e2e/agency-center.spec.ts tests/e2e/agency-real-backend.spec.ts`（设了这个变量时按 390×844 运行）。

## 已知限制和待确认

- 后端问题（2026-12-18 发现，待后端修）：`GET /api/agencies/me/invitations` 永远返回 403。原因是 `backend/routes/agencies.ts` 里 `/api/agencies/:agencyId/invitations` 注册在它前面，`me` 被当成了公会 ID。修好之前被邀请的用户看不到也接受不了邀请；页面此时显示「没有权限」。真实后端的走查因此改用「申请加入」进公会，邀请列表页只在替身后端下验证过。
- 422 的 `error.details.field` 在约定里是任意字符串。页面上没有对应输入项的字段（比如 `leaveCooldownDays`、`commissionRate`）按普通失败提示。
- 申诉只发 `expectedVersion`，没有填写申诉说明的界面（约定里 `note` 是可选的）。
- 约定里有但页面没显示的字段：`region`、`appealNote`、`previousProfile`。
- 账号没有地区（`region` 为空）时只显示一行说明；「加入公会」的搜索入口还在，搜索会由后端拒绝（409 `REGION_UNPLACED`）。
- 公会通知按 `AGENCY_` 前缀统一处理，没有逐类文案（逐类标题和跳转在后续的通知中心改动里做）。
- 注销页从设置页进入时沿用设置页的滚动位置，这是原有行为，没有改。

[产品说明](product.md)

## 平台建会

默认使用平台建会模式。POST /api/admin/agencies 要求超级管理员及 Idempotency-Key，参数为 ownerId、name、intro。使用原公会成员约束、分区、冷却期和审计事务。后台记录 AGENCY_PROVISIONED 及会长 ID。账号的 agencyAccess 用于端内入口，后端每次请求独立检查身份。迁移中的旧安装可显式设置 AGENCY_CREATION_POLICY=self-service 保留原申请流程。旧版回归测试显式使用该配置。默认规则由 platform-agencies 和 platform-guilds 测试覆盖。
