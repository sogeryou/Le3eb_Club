# 个人资料 · 技术文档

> 状态：已上线代码（相册未实现） · 最后核对：v4 后端配合分支（2026-12-15，待审核）

## 概览

本人资料读写走 `/api/profile/me`（GET / PATCH，Playlink 用 PUT / DELETE 子路径）；访客看主页走社区的 `/api/community/people/:id`，若对方是已审核陪玩，前端再拉 `/api/companions/:id` 合并服务和评价。头像走通用上传接口：先 `/api/uploads/signed` 拿预签名地址，PUT 到对象存储（S3 或本地 dev-put），再 `/api/uploads/commit` 校验并写入 `user.avatarUrl`。所有写操作改内存 state 后调用 `ctx.persistState()`，失败时回滚并返回 503。

```mermaid
flowchart LR
  Me[MePage 头像/昵称] -->|openMyProfile| People[/GET api/community/people/:id/]
  Other[社区/目录/搜索] --> People
  People -->|有 companionId| Comp[/GET api/companions/:id/]
  People --> Page[CompanionProfilePage]
  Settings[SettingsPage] --> Edit[PersonalProfileEditor]
  Edit -->|PATCH| PM[/api/profile/me/]
  Edit --> Avatar[OriginalAvatarUpload]
  Avatar --> Signed[/POST api/uploads/signed/] --> PUT[S3 或 dev-put] --> Commit[/POST api/uploads/commit/]
```

## 前端

前端是状态式导航（`navigateTo(View)`），没有 URL 路由；View 名定义在 `client/router/routes.ts`。设置子页面统一用 `presentationPrimitives.tsx:SettingsSubPage`，它的头部是 `client/components/PageHeader.tsx`（返回箭头 + 标题，阿语里箭头翻转）。`SETTINGS_EDIT_PROFILE`、`MANAGE_PLAYLINKS`、`ADD_PLAYLINK`、`SETTINGS` 在 `PROTECTED_VIEWS` 里（需登录），`PROFILE` 不在。

| View | 文件 | 说明 |
| --- | --- | --- |
| `PROFILE` | `client/original/pages/CompanionProfilePage.tsx` | 公开主页，分页 Playlink / Service / Post；不可见时 `OriginalPresentation.tsx` 显示 "This account is unavailable." |
| `SETTINGS_EDIT_PROFILE` | `client/original/PersonalProfileEditor.tsx` | 编辑昵称/地区/简介/生日，性别只读；生日用 `DatePickerModal`（`mode="BIRTHDAY"`），能不能改由后端判断，`PROFILE_BIRTHDATE_INVALID` 在生日下方显示三语提示（`usePersonalProfile.save` 返回 `{ ok, code }`）；未保存离开弹 `<dialog>` |
| `MANAGE_PLAYLINKS` | `client/original/pages/ManagePlaylinksPage.tsx` | 名片列表与删除 |
| `ADD_PLAYLINK` | `client/original/pages/AddPlaylinkPage.tsx` | 新增和编辑共用 GameDirectoryGrid，可直接点已有名片 |
| （弹窗） | `client/original/pages/PlaylinkModal.tsx` | 访客查看名片 |
| `SETTINGS` | `client/original/pages/SettingsPage.tsx` | 设置入口集合（编辑资料、密码、绑定、社区地区、语言、通知、我的举报 `MyReportsDialog`、缓存、隐私/条款、注销、退出）；顶部用 `client/components/PageHeader.tsx` |
| `SETTINGS_REGION` | `client/original/pages/RegionSettingsPage.tsx` | 社区地区子页面，包一层 `SettingsSubPage` 渲染 `RegionChangePanel` |
| `ME` | `client/original/pages/MePage.tsx` | 头像/昵称按钮调用 `openMyProfile`；Settings 行用标准齿轮 `client/components/GearIcon.tsx` |

其他关键文件：
- `client/original/usePersonalProfile.ts`：本人资料 hook，只在上面三个本人 View 时读取；`lock` ref 防重复提交；`useActiveSessionGuard` 防止切号后写回旧数据；成功后同步 `authUser.username` 和 `selectedEPal`。
- `client/services/personalProfileApi.ts`：`read / save / savePlaylink / removePlaylink`。
- `client/services/businessApi.ts`：`uploadAvatar`（前端先校验类型和 5 MB，只允许 `https://` 或 `/api/uploads/dev-put?` 上传地址）、`getCompanion`。
- `client/original/SupportingPages.tsx`：`OriginalAvatarUpload`（无裁切）。
- `client/app/useAppState.ts`：`openCommunityProfile`，以及 `PROFILE` 视图下重新拉 person 与 `communityApi.list({author})` 的 effect；`RELATIONSHIP_UNAVAILABLE` 映射为 `unavailable` 状态。
- `client/original/presentationModel.tsx`：`openMyProfile`。
- 注册时的裁切：`client/components/auth/AvatarCropDialog.tsx`、`client/components/auth/avatarCrop.ts`（属 [账号与登录](../auth/tech.md) 板块）。

## 后端接口

| 方法 | 路径 | 作用 | 鉴权 | 主要错误码 |
| --- | --- | --- | --- | --- |
| GET | `/api/profile/me` | 读本人资料（含生日、性别、国家） | `authMiddleware` | 403 `PROFILE_UNAVAILABLE` |
| PATCH | `/api/profile/me` | 改 `username` / `bio` / `country` / `birthDate`（`YYYY-MM-DD`，不早于 `1900-01-01`，须满 18 岁；类型不对、超长、格式不对都返回 `PROFILE_BIRTHDATE_INVALID`；strict，多余字段拒绝） | 同上 | 422 `PROFILE_INVALID`，422 `PROFILE_BIRTHDATE_INVALID`，422 `CONTENT_WORDLIST_BLOCKED`（`details.field`: `username` 或 `bio`），503 `PROFILE_SAVE_FAILED` |
| PUT | `/api/profile/me/playlinks/:gameId` | 新建或覆盖某游戏名片，置顶；`style` 为自由文本 | 同上 | 422 `PLAYLINK_INVALID`，422 `PLAYLINK_STYLE_INVALID`（清理后超过 20 个字符），422 `CONTENT_WORDLIST_BLOCKED`（`details.field`: `nickname` 或 `style`），503 `PROFILE_SAVE_FAILED` |
| DELETE | `/api/profile/me/playlinks/:gameId` | 删除名片（不存在也返回 204） | 同上 | 503 `PROFILE_SAVE_FAILED` |
| GET | `/api/community/people/:id` | 公开主页数据：id、name、avatarUrl、companionId、bio、playlinks、粉丝/关注数 | `authMiddleware` | 404 `RELATIONSHIP_UNAVAILABLE` |
| GET | `/api/companions/:id` | 陪玩卡片 + services + 已审核评价 | `optionalAuth`，按区过滤 | 404 `COMPANION_NOT_FOUND` |
| POST | `/api/uploads/signed` | `purpose: 'avatar'` 时签发头像上传地址 | `authMiddleware` | 400 `UPLOAD_MIME_INVALID`，503 `AVATAR_STORAGE_UNAVAILABLE` |
| PUT | `/api/uploads/dev-put?key=` | 本地/staging 无 S3 时接收文件 | `authMiddleware` | 404（非本地）、403（key 非本人）、415（内容与类型不符）、409（已存在） |
| POST | `/api/uploads/commit` | `purpose: 'avatar'` 校验对象后写 `avatarUrl`，201 | `authMiddleware` | 403 `UPLOAD_FORBIDDEN`，422 `AVATAR_UPLOAD_UNVERIFIED`，403 `AUTH_ACCOUNT_UNAVAILABLE`，503 `AVATAR_PROFILE_SAVE_FAILED` |
| GET | `/api/uploads/avatar/uploads/:owner/avatars/:file` | 私有桶 / 本地模式下代理输出当前头像 | 无 | 404（已注销、非当前头像、公开桶模式） |

本人接口均设置 `Cache-Control: private, no-store`。

## 数据结构

- 运行时 state：`backend/domain/types.ts` 的 user 实体字段 `username`、`avatarUrl`、`profileBio?`、`country?`（居住地，注释写明不作国籍用）、`birthDate?`、`gender?: 'M'|'F'|'U'`、`playlinks?: Playlink[]`。
- `shared/personalProfile.ts`：`profileBioLimit = 160`、`playlinkNicknameLimit = 48`、`profileCountries`（= `shared/regions.ts` 的 `countryCodes`）、类型 `PersonalProfile`、`ProfileChanges`（含 `birthDate?`）、`PlaylinkFields`；并转出 `shared/gameOptions.ts` 的 `playStyleLimit = 20`、`cleanPlayStyle`、`playStyleLength`，前后端共用。
- `shared/types.ts`：`Playlink { id, gameName, posterUrl, nickname?, platform?, server?, rank?, role?, style? }`，`id` 即游戏目录 id。
- 游戏目录由 `shared/games.ts` 的 `GAME_CATALOG` 定义，`shared/gameOptions.ts` 维护字段顺序和三语文案。英文键为稳定值，译文只用于显示。新增游戏在配置中指定 id、名称、类别和 options，并在 `client/public/games` 放同名原创 SVG。竞技类继承四种打法。
- PUT 使用严格对象校验，路径必须是目录 ID，昵称必填。`rank` / `server` / `role` / `platform` 逐项与 `options` 精确比对；不支持、越界、多余键均返回 422，整笔不写入。`style` 是自由文本，任何游戏都可以带：先 `cleanPlayStyle`（NFC、去控制字符和不可见字符、合并空白、去首尾空格；保留有作用对象的 ZWNJ U+200C、ZWJ U+200D 和变体选择符 U+FE00–FE0F，所以组合表情、键帽和波斯语不被拆坏；标签字符 U+E0020–E007F 仍去掉，英格兰这类分区旗会变成黑旗），清理后为空视为没填，超过 20 个字符（按码点计，保留下来的连接符和变体选择符也计数）返回 422 `PLAYLINK_STYLE_INVALID`。值按纯文本保存，不转义，前端只能当文本渲染。目录里的 `options.style` 保留为建议值，旧值照常可读，无需迁移。本人读取保留原记录。公开主页通过 `publicPlaylinks` 重新取目录名称和图标，过滤旧选项。编辑时 `validOptions` 只预填有效选择，存在旧值时给出提示。
- 存储改动仅涉及既有 JSON 的可选值和新增游戏的封面路径。原七款沿用 a93b77e 路径，不读取历史 posterUrl 作为公开图片。无表结构变化、回填或迁移。回滚时恢复上一版应用并保留新增 SVG，保留用户 JSON，旧版本无法编辑新增游戏。恢复新版即可重新读取，回滚期间不要覆盖新增名片。
- Prisma：`prisma/schema.prisma` 的 `User.avatarUrl`、`User.profileBio`、`User.playlinks (Json)`。迁移：`20261128101326_initial_v11`（avatarUrl）、`20261211002000_current_json_compatibility`（playlinks、profileBio）。
- 头像对象 key：`uploads/<userId>/avatars/<32位hex>.<jpg|png|webp>`。

## 关键流程与规则在代码里的位置

- 资料校验与保存：`backend/routes/personalProfile.ts`：`profileChanges`、`playlinkFields`（zod）、`owner()`（用 `ctx.social.visible(id, id)` 判本人账号可用）、`save()`（persist 失败回滚）。
- 简介回退到陪玩介绍：`backend/domain/personalProfile.ts:profileBio`。
- 昵称规则：`shared/registration.ts:isValidNickname`、`normalizeNickname`。生日规则：同文件的 `isAdultBirthDate`（与注册共用，18 岁按 UTC 日期算）；改资料时另加下限 `1900-01-01`（`backend/routes/personalProfile.ts`，注册没有这个下限）。
- Play style 清理与长度：`shared/gameOptions.ts:cleanPlayStyle`、`playStyleLength`；读写两侧都经过 `shared/games.ts:validOptions`。前端 `client/original/playStyleInput.ts`：Playlink 编辑页（`PlaylinkViews.tsx`）和申请页的输入框都用 `clampPlayStyle` 截到 20 个码点（取原文和 NFC 后两者中较长的长度，不切开组合表情）；`playStyleLabel` 只翻译旧的四个固定选项，自己写的文字原样显示；`PLAYLINK_STYLE_INVALID` 显示三语提示。
- 主页可见性（拉黑、同区、账号可见）：`backend/domain/social.ts:visible`、`person`；主页接口在 `backend/routes/community.ts` 的 `/api/community/people/:id`。
- 陪玩公开卡片：`backend/domain/publicCompanion.ts:publicCompanion`（仅 APPROVED、未注销、游戏可解析；评分为已审核评价均值）；列表/详情区过滤在 `backend/routes/business.ts:visibleCompanions`。
- 头像校验：`backend/storage/avatarUpload.ts`：`AVATAR_MAX_BYTES`（5 MB）、`avatarKey`、`isOwnedAvatarKey`、`imageMime`（按文件头识别）、`matchesAvatarMime`。
- 头像存储与上传路由：`backend/routes/uploads.ts:registerUploadRoutes`、`storeRegistrationAvatar`；对象存储实现在 `backend/storage/objectStore.ts`（`resolveObjectStore`、`S3ObjectStore.presignPut / verifiedAvatarUrl / readAvatar`）。
- 注销后头像清理：`backend/domain/accountDeletion.ts`（`avatarCleanupPending`）。
- 路由注册：`backend/server.ts`。

## 配置与环境变量

| 变量 | 用途 |
| --- | --- |
| `S3_ENDPOINT`、`S3_REGION`、`S3_BUCKET`、`S3_ACCESS_KEY_ID`、`S3_SECRET_ACCESS_KEY`、`S3_FORCE_PATH_STYLE` | 头像对象存储 |
| `S3_PUBLIC_BASE_URL` | 公开桶时头像直链前缀 |
| `S3_BUCKET_VISIBILITY` | `private` 时头像经 `/api/uploads/avatar/...` 代理输出；既无公开前缀又非 private 时头像上传返回 503 |
| `NODE_ENV`、`STAGING_MODE` | 非生产或 staging 且无 S3 时启用本地 dev-put 存储 |
| `STORAGE_BACKEND` | state 持久化后端（json / postgres / auto） |

密钥只在 Railway 环境变量里配置，不进仓库。

## 测试

- 集成：`tests/integration/personal-profile.spec.ts`（本人保存、名片、私密字段不泄露、拉黑可见性）、`tests/integration/s3-avatars.spec.ts`（私有桶、外部 key 拒绝、公开前缀）、`tests/integration/community-relationships.spec.ts`、`tests/integration/regions.spec.ts`。
- 单元：`tests/unit/avatar-upload.spec.ts`、`tests/unit/avatar-crop.spec.ts`、`tests/unit/account-avatar-cleanup.spec.ts`、`tests/unit/public-companions.spec.ts`。
- e2e：`tests/e2e/personal-profile.spec.ts`（编辑主页、管理 Playlink、相册隐藏）、`tests/e2e/avatar-resilience.spec.ts`（上传与加载失败兜底）。

## 相关 PR 与设计文档

- [个人主页 PRD](../../product/PRD-Personal-Profile.md)
- [社区 PRD](../../product/PRD-Community.md)
- [社区关系计划](../../superpowers/plans/2026-12-06-community-relationships.md)
- [用户分区设计](../../superpowers/specs/2026-12-11-user-regions-design.md)
- [注销设计](../../superpowers/specs/2026-12-11-account-deletion-design.md)
- [Postgres 字段清单](../../postgres-field-inventory.md)
- 相关 PR 编号：待确认
- 相关板块：[社区与关系](../community/tech.md) · [用户分区](../regions/tech.md) · [账号注销](../account-deletion/tech.md) · [数据存储](../data-storage/tech.md) · [账号与登录](../auth/tech.md)

## 已知限制 / 待确认

- 相册未实现（`shared/types.ts` 里有 `album?` 字段但无接口）。

- 设置页换头像（`OriginalAvatarUpload`）没有裁切，注册时有。
- 资料写入没有限流或审核；改昵称是否需要冷却期待确认。
- `uploadAvatar` 抛出的英文错误经 `notify` 显示，阿语/土耳其语下是否翻译待确认。
- 未登录访客打开普通玩家主页的行为（`/api/community/people/:id` 需登录）待确认。
- `/api/uploads/commit` 非 avatar 分支返回的是占位资产（`status: 'PENDING'`），与资料无关但同一接口。

阿语和土语段位、位置、打法与区服名仍需母语 QA 对照当地客户端，范围见[事项 45 三语实拍、封面对照和母语复核清单](../../testing/playlink/README.md)
