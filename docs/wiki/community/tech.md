# 社区与关系 · 技术文档

> 状态：已上线代码 · 最后核对：v4 后端配合分支（2026-12-15，待审核）

## 概览

社区帖子、评论、点赞、关系边（FOLLOW/BLOCK）、社区通知、首页 Banner 都存在 JSON 运行时状态 `PersistedState` 里，内存修改后 `persistState()` 落盘，失败时回滚内存。帖子图片和 Banner 图片存在服务器本地目录（不走 S3）。所有读写都经过三道可见性过滤：区（`viewerRegion` / `sameRegion`）、拉黑（`social.blocked`）、内容状态（删除 / 下架 / 注销，`isContentVisibleToViewer`）。

```mermaid
flowchart LR
  UI[CommunityPage / PostDetailPage] -->|communityApi| R[/api/community/posts*/]
  UI -->|socialApi| REL[/api/relationships/]
  R --> V{同区? 未拉黑? 未删除/下架?}
  V --> S[(PersistedState.communityPosts)]
  R -->|点赞/评论| N[social.addEvent → socialNotifications]
  REL --> E[(relationships 边)]
  HOME[HomeBanners.tsx] -->|30s 轮询| B[/api/home/banners/]
```

## 前端

| 内容 | 文件 |
| --- | --- |
| 视图路由（单页状态机，非 URL 路由） | `client/router/routes.ts`（`COMMUNITY`、`POST_DETAIL`、`PROFILE`、`CONTACTS`、`SETTINGS_BLACKLIST`、`GAME_DETAIL`、`HOME`），`client/router/guards.ts` |
| 社区首页 | `client/original/pages/CommunityPage.tsx`（标题栏搜索图标展开搜索框；帖子卡片和翻页哨兵在 `client/original/CommunityPostCard.tsx`） |
| 帖子详情 / 评论 | `client/original/pages/PostDetailPage.tsx`（操作行末尾的书签按钮切换收藏）、`client/original/CommunityComments.tsx`；「⋯」菜单的「分享」在 `client/original/CommunityPostMenu.tsx` |
| 我的收藏 | `client/original/pages/CommunityFavoritesPage.tsx`（视图 `COMMUNITY_FAVORITES`，入口是「我」页的「My Favourites」行；v4 原型没有这个页面，所以放在「我」页） |
| 分享链接打开帖子 | `client/app/sharedPostLink.ts`：`main.tsx` 启动时取走地址里的 `?postId=`，存进本标签页的 sessionStorage；登录后 `useAppState` 读帖子详情并进入 `POST_DETAIL`，读不到显示「帖子不可用」 |
| 发帖 / 选游戏 | `client/original/CommunityComposer.tsx`、`client/original/CommunityGamePicker.tsx`；入口是 `CommunityPage.tsx` 顶部的「+」图标按钮（`aria-label` 为「New post」三语） |
| 帖子菜单（删除、举报） | `client/original/CommunityPostMenu.tsx` |
| 点赞、图片 | `client/original/CommunityLike.tsx`、`client/original/PostImageGrid.tsx`、`client/original/CommunityImage.tsx` |
| 社区通知 | `client/original/CommunityNotifications.tsx`（挂在 `client/original/pages/NotificationsPage.tsx` 的 SOCIAL 标签） |
| 联系人 / 黑名单 | `client/original/pages/ContactsPage.tsx`、`client/original/pages/BlacklistPage.tsx`、`client/original/modals/BlockConfirmModal.tsx`、`UnblockConfirmModal.tsx`、`UnfollowModal.tsx` |
| 关系状态与文案 | `client/hooks/useRelationships.ts`、`client/lib/relationshipCopy.ts` |
| 首页 / Banner | `client/original/pages/HomeFeedPage.tsx`、`client/views/HomeBanners.tsx` |
| 游戏目录 / 详情 | `client/original/GameDirectoryGrid.tsx`、`client/app/state/useGameDirectory.ts`、`client/components/GameAlphabetIndex.tsx`、`client/original/pages/GameDetailPage.tsx` |
| 数据加载、排序 | `client/app/useAppState.ts`（社区列表按服务端分页读：`feed=hot|latest|following`、`gameId`、搜索词 `q`（停止输入 300 毫秒后发）、`limit=20`；滚到底部读下一页（`loadMoreCommunity`），`COMMUNITY_PAGE_INVALID` 时从第一页重读；排序与筛选全在服务端；详情 effect、`applyCommunityWrite`、`favoriteCommunityPost`、`shareCommunityPost`） |
| API 客户端 | `client/services/communityApi.ts`、`client/services/socialApi.ts` |
| 文案 | `client/original/communityCopy.ts` |
| 后台 Banner 管理 | `admin/HomeBannerManager.tsx`、`admin/services/adminApi.ts` |

## 后端接口

| 方法 | 路径 | 作用 | 鉴权 | 主要错误码 |
| --- | --- | --- | --- | --- |
| GET | `/api/community/posts` | 列表；`?feed=following` 关注流，`?author=<id>` 某人动态 | 登录 | — |
| GET | `/api/community/posts/:id` | 详情（含评论树） | 登录 | `COMMUNITY_NOT_FOUND` |
| GET | `/api/community/posts/:id/images/:index` | 帖子图片 | 登录 | `COMMUNITY_IMAGE_NOT_FOUND` |
| POST | `/api/community/posts` | 发帖（multipart：`metadata` JSON + `images`） | 登录 + 写权限 | `COMMUNITY_POST_INVALID` 400、`COMMUNITY_IMAGE_INVALID` 400/413、`CONTENT_WORDLIST_BLOCKED` 422（`details.field: "content"`）、`COMMUNITY_DELETED` 410、`COMMUNITY_RESTRICTED` 403 |
| PATCH | `/api/community/posts/:id` | 固定拒绝 | — | `COMMUNITY_POST_IMMUTABLE` 405 |
| DELETE | `/api/community/posts/:id` | 作者软删帖子 | 登录 | `COMMUNITY_NOT_FOUND`、`COMMUNITY_AUTHOR_ONLY` 403 |
| PUT | `/api/community/posts/:id/like` | `{liked}` 点赞/取消 | 登录 + 写权限 | `CONTENT_TAKEN_DOWN` 403、`COMMUNITY_LIKE_INVALID` |
| POST | `/api/community/posts/:id/comments` | 评论/回复 `{clientId, content, replyToId?}` | 登录 + 写权限 | `COMMUNITY_COMMENT_INVALID`、`CONTENT_WORDLIST_BLOCKED` 422（`details.field: "content"`）、`COMMUNITY_COMMENT_NOT_FOUND`、`CONTENT_TAKEN_DOWN` |
| PUT | `/api/community/posts/:id/comments/:commentId/like` | 评论点赞 | 登录 + 写权限 | 同上 |
| DELETE | `/api/community/posts/:id/comments/:commentId` | 作者软删评论 | 登录 | `COMMUNITY_AUTHOR_ONLY` |
| GET | `/api/community/people/:id` | 个人主页资料（粉丝/关注数、简介、playlinks） | 登录 | `RELATIONSHIP_UNAVAILABLE` 404 |
| GET | `/api/community/notifications` | 社区通知 | 登录 | — |
| PUT | `/api/community/notifications/read` | `{id?}` 单条或全部已读 | 登录 | `NOTIFICATION_INVALID`、`NOTIFICATION_NOT_FOUND` |
| GET | `/api/relationships` | 当前用户关系快照 | 登录 | — |
| PUT | `/api/relationships` | `{userId, action: follow/unfollow/block/unblock}` | 登录 | `RELATIONSHIP_INVALID` 400、`RELATIONSHIP_UNAVAILABLE` 404 |
| GET | `/api/home/banners` | 前台 Banner 列表 | 可选登录 | — |
| GET | `/api/home/banners/:id/image` | Banner 图片 | 可选登录 | `BANNER_IMAGE_NOT_FOUND` |
| GET | `/api/admin/home-banners`（`?region=`） | 后台列表 | 管理员 `BANNER_MANAGE` | — |
| POST / PATCH | `/api/admin/home-banners`、`/:id` | 新建/编辑（multipart：`metadata` + `image`，编辑需 `expectedRevision`） | `BANNER_MANAGE` | `BANNER_SETTINGS_INVALID`、`BANNER_IMAGE_INVALID`、`BANNER_CHANGED` 409、`BANNER_NOT_FOUND` |
| POST | `/api/admin/home-banners/:id/publication` | `{published}` 上下线 | `BANNER_MANAGE` | `BANNER_SETTINGS_INVALID` |
| GET | `/api/admin/home-banners/:id/image` | 后台看图 | `BANNER_MANAGE` | `BANNER_IMAGE_NOT_FOUND` |
| GET | `/api/games` | 游戏目录 + 在线陪玩数 | 可选登录 | — |

举报、申诉相关的 `/api/community/*/report`、`/api/community/appeals` 见 [moderation/tech.md](../moderation/tech.md)。

### 社区分页与收藏接口

全部接口需要登录。分页返回 `{items,nextCursor}`，末页为 null。`limit` 默认 20，范围 1–100。下一页保持原筛选并带回 `cursor`。参数无效、游标已失效或与用户、区域、帖子或筛选不匹配时返回 400 `COMMUNITY_PAGE_INVALID`，客户端刷新首屏。

- `GET /api/community/posts` 支持 `feed=latest|hot|following`、`author`、`gameId`、`q`（正文或当前作者昵称，不区分大小写，最多 128 字符）。只传旧参数 author、feed=following 或无参数仍返回原数组。首次请求建议显式传 limit=20。热门按当前可见赞数加可见评论数排序，同分按发帖时间和 ID 降序。
- `PUT /api/community/posts/:id/favorite` 接收 `{"favorited":true}` 或 false，重复设置幂等，返回 `{id,isFavorited}`。帖子视图仅包含自己的 isFavorited。仅存可选的 CommunityPost.favoritedBy 用户 ID 列表，旧记录缺省为空。执行账号注销时清除本人收藏及本人帖子上的收藏。
- `GET /api/community/favorites` 只查本人，筛选同帖子，默认按发帖时间倒序。
- `GET /api/community/posts/:id/share` 返回相对链接 `{"url":"/?postId=…"}`。客户端用可信站点域名拼接，接收方登录后按 ID 重新请求帖子详情。链接不含令牌、不授予读取权限。
- `GET /api/community/posts/:id/comments` 按时间和 ID 升序分页，回复单独计数，仅当对应评论可见时包含 threadId 和 replyToId。原详情 commentsList 保留评论树和作者审核提示。

服务端每个进程最多保留 128 份 ID 顺序快照，有效期 10 分钟，重启或淘汰后须刷新。每页重新检查可见性，跳过已失权的内容，新增内容或热度变化在下次刷新生效。

## 数据结构

- JSON state（`backend/domain/types.ts` 的 `PersistedState`）：`communityPosts: StoredCommunityPost[]`（评论嵌在 `comments` 里，含 `threadId`/`replyToId`/`replyToUserId`/`likedBy`/`deletedAt`/`accountDeletedAt`/`moderation`）、`relationships: RelationshipEdge[]`（`actorId, userId, type: FOLLOW|BLOCK, createdAt`）、`socialNotifications: StoredSocialNotification[]`、`homeBanners: StoredBanner[]`。
- shared 类型：`shared/community.ts`（限额常量）、`shared/social.ts`（`SocialPerson`、`ProfilePerson`、`RelationshipSnapshot`、`SocialNotificationKind`、`CommunityReport`）、`shared/homeBanners.ts`（`BannerTarget`、`BannerSettings`、`PublicBanner`、`AdminBanner`）、`shared/games.ts`（`GAME_CATALOG`）、`shared/types.ts`（`Post`、`PostComment`）。
- Prisma 模型（Postgres 镜像，见 [data-storage](../data-storage/tech.md)）：`CommunityPost`（评论、点赞为 JSON 列）、`Relationship`、`SocialNotification`、`HomeBanner`（`region HomeBannerRegion?`）。相关迁移：`20261128101326_initial_v11`、`20261211002000_current_json_compatibility`、`20261212053000_regions_and_account_deletion`、`20261212113000_moderation_appeals_and_report_attachments`（加 `CommunityPost.moderation`）。
- 文件：帖子图片 `<数据目录>/community/<postId>/<index>`，Banner 图片 `<数据目录>/home-banners/<imageKey>`（数据目录由 `STORAGE_DATA_DIR` 指定，未设置时为 `backend/data/`）。

## 关键流程与规则在代码里的位置

| 规则 | 位置 |
| --- | --- |
| 同区可见 | `backend/routes/community.ts` 的 `inViewerRegion`；`backend/domain/social.ts` 的 `visible`（`sameRegion`）；`backend/domain/regionScope.ts` 的 `viewerRegion` / `browsingHint` |
| 拉黑双向、拉黑清关注、解黑不恢复 | `backend/domain/social.ts`：`blocked`、`change` |
| 好友 = 互关 | `backend/domain/social.ts`：`snapshot` 里的 `friends` |
| 写权限（冻结/封 POST/注销中） | `backend/routes/community.ts` 的 `writeAccess` → `backend/server.ts` 的 `getBanError` |
| 发帖幂等（同用户同 `clientId` 返回原帖） | `community.ts` POST `path` 处理器 |
| 图片真实类型校验 | `backend/storage/avatarUpload.ts` 的 `imageMime` |
| 评论树、下架显示 | `community.ts` 的 `describe` / `describeComment`；看不到的评论（作者删除、被下架且非作者、拉黑、`accountDeletedAt`）整条不返回、不计数、不留占位，`commentsList` 不再出现 `deleted: true` 的行；父评论不可见时，它下面仍可见的回复列为顶层项，所以 `commentsList`（含 `replies`）的条数始终等于 `comments` |
| 动态流过滤 | `community.ts` GET `/api/community/posts`：过滤 `accountDeletedAt` 和已下架（`isContentTakenDown`，作者本人也过滤）；详情接口仍对作者返回已下架帖子 |
| 通知去重（24h 合并 FOLLOW/POST_LIKE/COMMENT_LIKE，不通知自己） | `backend/domain/social.ts` 的 `addEvent` |
| Banner 区过滤（无区隐藏、陪玩目标同区） | `backend/routes/homeBanners.ts` 的 `inRegion`、`targetAvailable`、`visible` |
| Banner 乐观锁、审计 | `homeBanners.ts` 的 `save`（`expectedRevision`）、`commit`（`BANNER_CREATE/EDIT/PUBLISH/UNPUBLISH`） |
| 游戏目录在线数 | `backend/domain/gameDirectory.ts` 的 `gameDirectory`，`GET /api/games` 返回每款游戏的 imageUrl、options 和在线数。已有七款沿用基线文件，新增游戏默认取 /games/{id}.svg，别名由 resolveStoredGame 解析到同一资源 |
| 陪玩筛选 | `backend/domain/publicCompanion.ts` 从当前游戏名片投影 `gamePreferences`，仅含配置内选项。筛选、申请与名片共用 `client/original/GameFields.tsx`。切换游戏清空专属条件 |
| 社区筛选 | `CommunityGamePicker` 接收同一 GAMES，按游戏 ID 筛选。发布时由 `backend/routes/community.ts` 核验目录 |
| 热门/最新/关注排序 | 服务端（`GET /api/community/posts?feed=`），前端按返回顺序显示 |
| 注销后内容清空 | `backend/domain/accountDeletion.ts`（帖子/评论置 `accountDeletedAt`） |
| 拉黑影响陪玩/下单 | `backend/routes/business.ts`（`social.blocked`） |

## 配置与环境变量

- `STORAGE_DATA_DIR`：JSON 数据目录（注意：社区图片和 Banner 图片目录**不跟随**这个变量）。
- `STORAGE_BACKEND`：存储后端选择（json/postgres/auto）。
- 限额全部是代码常量：`shared/community.ts`、`shared/homeBanners.ts`（`bannerMaxBytes`）。

## 测试

- 集成：`tests/integration/community.spec.ts`、`tests/integration/community-relationships.spec.ts`、`tests/integration/home-banners.spec.ts`、`tests/integration/regions.spec.ts`
- 单元：`tests/unit/game-directory.spec.ts`、`tests/unit/regions.spec.ts`
- e2e：`tests/e2e/community-feed-position.spec.ts`、`tests/e2e/game-directory.spec.ts`、`tests/e2e/smoke-home.spec.ts`、`tests/e2e/regions.spec.ts`
- 截图/验收：`docs/product/community-audit/`、`docs/testing/card8-acceptance-matrix.md`

## 相关 PR 与设计文档

- [社区 PRD](../../product/PRD-Community.md)、[社区现状评估](../../product/社区现状评估.md)、[触控热区检查](../../product/触控热区检查.md)
- [2026-12-06 社区关系计划](../../superpowers/plans/2026-12-06-community-relationships.md)
- [分区设计](../../superpowers/specs/2026-12-11-user-regions-design.md)、[分区说明](../../user-regions.md)
- [Postgres 字段清单](../../postgres-field-inventory.md)
- PR 编号：待确认（快照无 git 历史）
- 相关板块：[用户分区](../regions/tech.md) · [数据存储](../data-storage/tech.md) · [聊天](../chat/tech.md) · [审核与举报](../moderation/tech.md) · [账号注销](../account-deletion/tech.md) · [个人资料](../profile/tech.md) · [后台管理](../admin/tech.md)

## 已知限制 / 待确认

- 「热门」前后端均按 `likes + comments` 排序，未实现 PRD 的时间加权热度。
- 社区接口全部要求登录，访客不可读（与 PRD 不同）。
- 新图片写在数据目录下；改过数据目录之前留在 `backend/data/community/`、`backend/data/home-banners/` 的文件仍会被读到，不会被移动或删除（见 `backend/storage/localFiles.ts`）。
- `client/views/HomeBanners.tsx` 请求 `/api/home/banners` 不带 `Authorization`，服务端按 `Accept-Language` / `?region=` 判区，已登录用户可能看到与账号区不一致的 Banner —— 待确认是否为预期。
- `COMMUNITY_RESTRICTED` 的 message 直接用 `getBanError` 的中文文案（如「账号已冻结」）；前端未针对此 code 做专门文案（client 内 grep 无命中），被限制用户只看到通用的发布/评论失败提示 —— 待确认是否需要专门提示。
- 计划文档写「作者可编辑文本/分类」，代码为 PATCH 405 不可编辑；以代码为准。

[事项 45 三语前后实拍、配置依据与旧值示例](../../testing/playlink/README.md)
