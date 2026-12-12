# 落区与多区隔离 · 技术文档

> 状态：已上线代码（App 第一阶段上报 platform / systemLanguage / timezone 已合入 main；第 2 阶段原生信号采集开发中） · 最后核对：PR #54（基于 main a93b77e，2026-12-12）

## 概览

区由服务端拥有：注册完成时 `placeAtRegistration` 用多信号打分决定 `user.region` 并锁定；登录只做观测（`observeAtLogin`），从不改区。所有发现 / 社交 / 交易入口在排序分页之前按区过滤（`regionScope.ts`）。改区走「用户申请 → `REGION_REVIEW` 运营审批」，审批在一个同步、无 await 的 JSON 提交边界内完成：改用户区 + 陪玩区、清赠送金币、清已放弃钻石、写 `REGION_CLEAR` 流水与审计，一次 `persistState()`，失败全部回滚。

```mermaid
flowchart LR
  R[注册 welcome/complete 等] -->|classifyRegion| P[placeAtRegistration 锁定 region]
  P -->|默认区/冲突| Q[regionReviewRequired → 复核队列]
  L[登录] -->|observeAtLogin| S[regionStreak 30天 → 只打标记]
  U[用户 POST change-requests] --> REQ[(regionRequests PENDING 7天)]
  REQ -->|REGION_REVIEW 审批| T[reviewRegionChange 同步提交]
  T --> W[region+companions 更新 / 清赠送 / 清放弃钻石 / REGION_CLEAR / 审计]
```

## 前端

| 文件 | 作用 |
| --- | --- |
| `client/components/RegionChangePanel.tsx` | 三语文案 `regionCopy`、`RegionChangePanel`（用户申请面板）；钱包用的 `walletSplit`、`debtLine` 文案也在 `regionCopy` 里、`RegionAssets`、`walletDisplayState`、`formatPurchasedDebtNotice`、`regionCall` |
| `client/original/pages/SettingsPage.tsx` | 设置页账户组里的「社区地区」行，进入视图 `SETTINGS_REGION` |
| `client/original/pages/RegionSettingsPage.tsx` | 视图 `SETTINGS_REGION`：`SettingsSubPage` + `RegionChangePanel`（面板本身不再带边框和标题） |
| `client/original/pages/MePage.tsx`、`client/original/WalletView.tsx` | 钱包分桶 / 欠款展示，`REGION_CLEAR` 流水标签 |
| `client/services/businessApi.ts` | 所有 `/api/auth/*` 请求自动附带 `regionSignals`（`platform: web`、`navigator.language`、时区） |
| `admin/RegionManager.tsx` | 后台改区审核 + 落区 / 关闭异常（`/admin` 每页顶部，需 `REGION_REVIEW`） |
| `admin/CompanionRegionControl.tsx` | 后台陪玩列表行内「服务语言 / 区」设置 |
| `admin/AdminWorkbench.tsx` | 全局区筛选下拉（`region=ar/tr/en/unplaced`） |

## 后端接口

| 方法 | 路径 | 作用 | 鉴权 | 主要错误码 |
| --- | --- | --- | --- | --- |
| GET | `/api/regions/me` | 当前区、是否未落区、实时资产快照（含 `revision`）、待审申请、最近 10 条历史 | 登录 | 404 `REGION_USER_NOT_FOUND` |
| POST | `/api/regions/change-requests` | 提交改区申请 `{target, reason, waiveDiamonds, acknowledgedAssetLoss:true, expectedRevision}` | 登录 | 422 `REGION_REQUEST_INVALID`/`REGION_TARGET_INVALID`/`REGION_CONSENT_REQUIRED`；409 `REGION_ASSETS_CHANGED`/`REGION_REQUEST_PENDING`/`REGION_DELETION_PENDING` |
| GET | `/api/admin/regions/change-requests` | 申请列表（`status`、`region`、分页游标），PENDING 附 `liveAssets` | `REGION_REVIEW` | 422 `REGION_FILTER_INVALID` |
| POST | `/api/admin/regions/change-requests/:id/decision` | `{decision: APPROVE/REJECT, reason, expectedRevision}` | `REGION_REVIEW` | 403 `REGION_REVIEW_FORBIDDEN`；409 `REGION_ASSETS_CHANGED`/`REGION_ASSETS_PENDING`/`REGION_DIAMONDS_REQUIRE_WAIVER`/`REGION_BALANCE_INVALID`/`REGION_REQUEST_STALE`/`REGION_REQUEST_EXPIRED`/`REGION_REQUEST_CLOSED`/`REGION_DELETION_PENDING` |
| GET | `/api/admin/regions/review-queue` | 未落区（UNPLACED）与长期不一致（MISMATCH）账号 | `REGION_REVIEW` | — |
| POST | `/api/admin/regions/users/:id/placement` | 给未落区账号落区 `{region, reason}` | `REGION_REVIEW` | 409 `REGION_ALREADY_PLACED`/`REGION_DELETION_PENDING` |
| POST | `/api/admin/regions/users/:id/dismiss` | 关闭异常标记（不换区）`{reason}` | `REGION_REVIEW` | 404/409 |
| GET | `/api/admin/regions/policy` | 当前生效的落区策略 | `REGION_REVIEW` | — |
| POST | `/api/admin/companions/:id/service-region` | 改陪玩服务区 `{serviceLanguage, reason, expectedUpdatedAt}` | `COMPANION_REVIEW` | 409 `COMPANION_OWNER_REGION_REQUIRED`/`COMPANION_SERVICE_REGION_BUSY` |

另：`backend/routes/regions.ts` 在 `/api/admin` 前挂中间件校验 `region` 查询参数；`/api/regions*` 一律 `Cache-Control: private, no-store`。注册 / 登录接口（`auth.ts`、`welcomeAuth.ts`）接收可选 `regionSignals`，非法时 422 `REGION_SIGNALS_INVALID`。

## 数据结构

- `shared/regions.ts`：`regions = ['ar','tr','en']`、`RegionSignalsSchema`（strict；SIM 仅 android，商店/SIM 不允许 web）、`RegionDecision`、`RegionStreak`、`RegionAssetSnapshot`、`RegionChangeRequest`、`RegistrationCountrySchema`（ISO 或 `ZZ`）。
- 用户（`backend/domain/types.ts` `PersistedState.users`）：`nationality`、`country`（居住地，不参与落区）、`region`、`regionDecision`（含得分、原因、策略版本、衍生信号、`source`）、`regionStreak`、`regionReviewRequired`、`regionRevision`、`systemLanguage`。
- 陪玩：`region`、`serviceLanguage`。
- 钱包：`balance`（总数）+ `giftedBalance`（赠送子集），已购 = `balance - giftedBalance`；订单 `coinSplit`；流水 `currency`、`giftedAmount`、`giftedBalanceAfter`、类型 `REGION_CLEAR`。
- 顶层集合 `regionRequests`；横幅 `homeBanners[].region`。
- JSON schema：v12→v13 引入区字段与 `regionRequests`、给 SUPER_ADMIN 补 `REGION_REVIEW`（`backend/state/jsonState.ts`），当前 `STORAGE_SCHEMA_VERSION = 14`。
- Prisma 镜像：`RegionChangeRequest` 模型及 `UserRegion`/`CompanionRegion`/`HomeBannerRegion` 等枚举（`prisma/schema.prisma`）；迁移目录 `prisma/migrations/20261212053000_regions_and_account_deletion`。

## 关键流程与规则在代码里的位置

| 规则 | 位置 |
| --- | --- |
| 默认策略（阿盟 22 国→ar、TR→tr、其余 en；权重 国籍30/语言25/号码20/SIM10/商店10/IP5；复核 30 天、间隔 36 小时） | `backend/domain/regions.ts`:`defaultRegionPolicy`、`loadRegionPolicy` |
| 打分与国籍硬优先 | `regions.ts`:`classifyRegion` |
| 注册落区，平局/无信号→默认区 + 复核 | `regions.ts`:`placeAtRegistration`、`registrationOriginCountry` |
| 登录观测（IP 与语言同指外区才累计） | `regions.ts`:`observeRegion`、`observeAtLogin` |
| 可信 IP 读取 | `regions.ts`:`ipSignal` |
| 手机号→国家（只保留国家） | `regions.ts`:`phoneCountry` |
| 浏览区 / 访客预览 | `backend/domain/regionScope.ts`:`browsingHint`、`viewerRegion` |
| 陪玩归属区 | `regionScope.ts`:`companionRegion` |
| 私聊跨区判断 | `regionScope.ts`:`differentRegions`；`backend/routes/conversations.ts`（`CHAT_REGION_UNAVAILABLE`、`CHAT_REGION_READ_ONLY`） |
| 后台区筛选 | `regionScope.ts`:`adminRegionMatches`；用于 `adminOperations.ts`、`adminReview.ts`、`adminReports.ts`、`ops.ts`、`homeBanners.ts` |
| 陪玩池、下单按区 | `backend/routes/business.ts`:`visibleCompanions`、订单创建（跨区 404 `ORDER_COMPANION_NOT_FOUND`）、陪玩申请（`COMPANION_SERVICE_REGION_INVALID`） |
| 社区按区 | `backend/routes/community.ts`:`inViewerRegion` |
| 横幅按区 | `backend/routes/homeBanners.ts`:`inRegion` |
| 资产快照 / revision | `backend/domain/regionTransfer.ts`:`regionAssets` |
| 提交 / 审批 | `regionTransfer.ts`:`submitRegionChange`、`reviewRegionChange` |
| 先扣赠送、欠款拦截 | `backend/domain/coinBuckets.ts`:`debitSplit`、`hasPurchasedDebt`；`backend/domain/orderFunding.ts`（`WALLET_PURCHASED_DEBT_BLOCKED`） |
| 申请过期 | `backend/routes/regions.ts`:`expire`（读接口时惰性过期） |
| 离线迁移 / 回滚 | `backend/domain/regionMigration.ts`:`migrateRegions`、`rollbackRegions`；`regionMigrationValidation.ts`；CLI `scripts/region-migration.ts`（默认 dry-run，需 `--confirm-isolated`） |
| 与注销互斥 | `regionTransfer.ts`（`REGION_DELETION_PENDING`）；`backend/domain/accountDeletion.ts`（`DELETION_PENDING_REGION_CHANGE`） |

## 配置与环境变量

| 变量 | 用途 |
| --- | --- |
| `REGION_POLICY_JSON` | 覆盖落区策略（版本、默认区、国家映射、原籍细分 `territories`、权重、复核天数、最大观测间隔、时区平局表）；非法时启动报错 |
| `REGION_IP_COUNTRY_HEADER` | 可信代理写入的 IP 国家头名 |
| `REGION_TRUSTED_PROXY_IPS` | 允许读取上述头的直连代理 IP 白名单（逗号分隔） |
| `REGION_IP_ANONYMIZED_HEADER` | 代理标记 VPN/匿名的头名，值为 `true` 时 IP 权重为 0 |

以上在 `backend/config/env.ts` 中声明。值只放 Railway 环境变量。

## 测试

- 单元：`tests/unit/regions.spec.ts`、`tests/unit/region-transfer.spec.ts`、`tests/unit/region-migration.spec.ts`、`tests/unit/coin-buckets.spec.ts`、`tests/unit/welcome-google-regions.spec.ts`
- 集成：`tests/integration/regions.spec.ts`、`tests/integration/region-migration-cli.spec.ts`、`tests/integration/home-banners.spec.ts`
- E2E：`tests/e2e/regions.spec.ts`（`REGION_CAPTURE_EVIDENCE=1` 时重拍 `docs/testing/regions/` 截图）

## 相关 PR 与设计文档

- PR #47（`sogeryou/user-region-isolation`，schema v13），已合入 main。
- [运营合同](../../user-regions.md)
- [设计](../../superpowers/specs/2026-12-11-user-regions-design.md)、[实施计划](../../superpowers/plans/2026-12-11-user-regions.md)
- [验收证据](../../testing/regions/README.md)、[注册与退款预检记录](../../testing/regions/registration-refund-preflight.md)
- [注销运营文档（互斥与 v12→v13→v14）](../../account-deletion-operations.md)
- 相关板块：[账号注销](../account-deletion/tech.md) · [钱包](../wallet/tech.md) · [后台管理](../admin/tech.md) · [多语言与 RTL](../i18n/tech.md) · [账号与登录](../auth/tech.md) · [App](../mobile-app/tech.md)

## 已知限制 / 待确认

- 单写进程 JSON：审批依赖同步提交，禁止多实例写入。
- 申请过期是惰性的（只在调用相关接口时把超期 PENDING 置为 EXPIRED）。
- `RegionManager` 在 `AdminWorkbench` 中对所有页面渲染，无独立导航项。
- `CompanionRegionControl` 选项直接显示区代码 `ar/tr/en`，未用本地化区名。
- `REGION_POLICY_JSON` 中 `territories`、`timezoneRegions` 默认为空；生产是否配置：待确认。
- 可信 IP 代理是否在生产配置：待确认。
- 生产 JSON 是否已跑过 `scripts/region-migration.ts` 离线回填：待确认。
- App 第一阶段（PR #44，已在 main）：`mobile/src/lib/region-signals.ts:buildMobileRegionSignals` 只上报 `platform`（ios / android）、系统 `systemLanguage`（`expo-localization` 的 languageTag，非 App 内语言选择）、`timezone`，不合法字段丢弃；由 `mobile/src/app/login.tsx` 随 `/api/auth/welcome/email` 发送。浏览器 OAuth 的 `/api/auth/welcome/browser/result` schema 也接受 `regionSignals`。SIM / 商店国家 / `originTerritory` 采集：App 第 2 阶段，未实现。
- 未来异步钻石出款需新增跨操作锁后才能启用。
