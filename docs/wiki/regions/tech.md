# 落区与多区隔离 · 技术文档

> 最后核对：运营转区卡片文案分支（2026-12-15，待审核；叠在单余额与运营转区分支上）

## 概览

注册由 placeAtRegistration 落区。登录只观测，发现、社交、交易均在分页前按区过滤。转区使用单写者同步提交。

```mermaid
flowchart LR
  R[注册 welcome/complete 等] -->|classifyRegion| P[placeAtRegistration 锁定 region]
  P -->|默认区/冲突| Q[regionReviewRequired → 复核队列]
  L[登录] -->|observeAtLogin| S[regionStreak 30天 → 只打标记]
  U[运营选择用户与目标区] --> REQ[预览]
  REQ -->|REGION_REVIEW 二次确认| T[confirmTransfer]
  T --> W[更新账号和陪玩区、换算金币、清零钻石、写审计]
```

## 前端

| 文件 | 作用 |
| --- | --- |
| `client/components/RegionChangePanel.tsx` | 三语文案与接口工具，用户设置无转区入口 |
| `client/original/pages/MePage.tsx`、`client/original/WalletView.tsx` | 钱包余额 / 欠款展示，`REGION_CLEAR` 流水标签 |
| `client/services/businessApi.ts` | 所有 `/api/auth/*` 请求自动附带 `regionSignals`（`platform: web`、`navigator.language`、时区） |
| `admin/RegionManager.tsx` | 后台改区审核 + 落区 / 关闭异常 + 运营转区卡片（`/admin` 每页顶部，需 `REGION_REVIEW`） |
| `admin/regionTransferCopy.ts` | 该卡片的英 / 阿 / 土 / 中文案、汇率的可读写法（`describeRate`）、按接口错误码给出的失败原因（`transferErrorMessage`）、语言选择（`regionCardLanguage`） |
| `admin/CompanionRegionControl.tsx` | 后台陪玩列表行内「服务语言 / 区」设置 |
| `admin/AdminWorkbench.tsx` | 全局区筛选下拉（`region=ar/tr/en/unplaced`） |

## 后端接口

| 方法 | 路径 | 作用 | 鉴权 | 主要错误码 |
| --- | --- | --- | --- | --- |
| GET | `/api/regions/me` | 当前区和待落区状态 | 登录 | 404 |
| POST | `/api/regions/change-requests`、旧后台 decision | 已关闭，历史仅留存 | 登录 | 403 |
| GET | `/api/admin/regions/users?search=…` | 搜索已落区用户 | REGION_REVIEW | 403 |
| POST | `/api/admin/regions/users/:id/transfer/preview`、`confirm` | 目标区、理由，确认另传 token、expiresAt、confirmed=true | REGION_REVIEW | 403 / 409 / 422 |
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
- 资产读取统一余额。变动写 REGION_CLEAR 和批次分配记录，等价换算也写 REGION_TRANSFER 审计。
- 顶层集合 `regionRequests`；横幅 `homeBanners[].region`。
- JSON schema：v12→v13 引入区字段与 `regionRequests`、给 SUPER_ADMIN 补 `REGION_REVIEW`（`backend/state/jsonState.ts`），当前 `STORAGE_SCHEMA_VERSION = 16`。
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
| 浏览区 / 访客预览 | `backend/domain/regionScope.ts`:`browsingHint`、`viewerRegion`；未登录请求带 `lang=ar|tr|en`（界面语言）时只按它决定，其他值按 `en`；App 由 `mobile/src/lib/browse-language.ts` 在未登录读取时附加 |
| 陪玩归属区 | `regionScope.ts`:`companionRegion` |
| 私聊跨区判断 | `regionScope.ts`:`differentRegions`；`backend/routes/conversations.ts`（`CHAT_REGION_UNAVAILABLE`、`CHAT_REGION_READ_ONLY`） |
| 后台区筛选 | `regionScope.ts`:`adminRegionMatches`；用于 `adminOperations.ts`、`adminReview.ts`、`adminReports.ts`、`ops.ts`、`homeBanners.ts` |
| 陪玩池、下单按区 | `backend/routes/business.ts`:`visibleCompanions`、订单创建（跨区 404 `ORDER_COMPANION_NOT_FOUND`）、陪玩申请（`COMPANION_SERVICE_REGION_INVALID`） |
| 社区按区 | `backend/routes/community.ts`:`inViewerRegion` |
| 横幅按区 | `backend/routes/homeBanners.ts`:`inRegion` |
| 资产快照 / revision | `backend/domain/regionTransfer.ts` 的 inspect |
| 预览 / 确认 | `regionTransfer.ts` 的 previewTransfer / confirmTransfer |
| 定价 | `backend/policy/regionPrices.ts` 的 conversion |
| 预览有效期 | 五分钟。HMAC 绑定操作者、用户、区域修订、理由、资产、订单及价格。进程重启后作废。 |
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

- 单元：`tests/unit/regions.spec.ts`、`tests/unit/region-transfer.spec.ts`、`tests/unit/region-transfer-card.spec.ts`、`tests/unit/region-migration.spec.ts`、`tests/unit/coin-buckets.spec.ts`、`tests/unit/welcome-google-regions.spec.ts`
- 集成：`tests/integration/regions.spec.ts`、`tests/integration/region-migration-cli.spec.ts`、`tests/integration/home-banners.spec.ts`
- E2E：`tests/e2e/regions.spec.ts`（`REGION_CAPTURE_EVIDENCE=1` 时重拍 [单余额和转区截图](../../testing/unified-coins/README.md) 截图）、`tests/e2e/region-transfer-card.spec.ts`（同一开关重拍 [转区卡片四语截图](../../testing/region-transfer-card/README.md)）

## 相关 PR 与设计文档

- PR #47（`sogeryou/user-region-isolation`，schema v13），已合入 main。
- [运营合同](../../user-regions.md)
- [设计](../../superpowers/specs/2026-12-11-user-regions-design.md)、[实施计划](../../superpowers/plans/2026-12-11-user-regions.md)
- [验收证据](../../testing/regions/README.md)、[注册与退款预检记录](../../testing/regions/registration-refund-preflight.md)
- [注销运营文档（互斥与 v12→v13→v14）](../../account-deletion-operations.md)
- 相关板块：[账号注销](../account-deletion/tech.md) · [钱包](../wallet/tech.md) · [后台管理](../admin/tech.md) · [多语言与 RTL](../i18n/tech.md) · [账号与登录](../auth/tech.md) · [App](../mobile-app/tech.md)

## 已知限制 / 待确认

- 单写进程 JSON：确认依赖同步提交，禁止多实例写入。
- 审计保留操作者、时间、用户、转区前后区域与资产、精确比值和两份价格依据。
- `RegionManager` 在 `AdminWorkbench` 中对所有页面渲染，无独立导航项。
- 转区卡片的语言：界面语言为阿语 / 土语时跟随界面语言；否则浏览器首选语言是中文就显示中文，其余显示英文。应用本身没有中文界面语言，所以中文只能靠浏览器语言判断：待确认是否改成后台统一的语言开关。
- 卡片上方的全局区筛选和陪玩行内的区设置仍只有英 / 阿 / 土三语。
- 接口用同一个码 `REGION_ASSETS_PENDING` 表示未完成订单、冻结资产、待审核提现、未到账充值，用 `REGION_BALANCE_INVALID` 表示退款欠款或钱包与账本不一致；卡片只能把同一个码下的几种原因一起列出，分不出具体是哪一种。
- `CompanionRegionControl` 选项直接显示区代码 `ar/tr/en`，未用本地化区名。
- `REGION_POLICY_JSON` 中 `territories`、`timezoneRegions` 默认为空；生产是否配置：待确认。
- 可信 IP 代理是否在生产配置：待确认。
- 生产 JSON 是否已跑过 `scripts/region-migration.ts` 离线回填：待确认。
- App 第一阶段（PR #44，已在 main）：`mobile/src/lib/region-signals.ts:buildMobileRegionSignals` 只上报 `platform`（ios / android）、系统 `systemLanguage`（`expo-localization` 的 languageTag，非 App 内语言选择）、`timezone`，不合法字段丢弃；由 `mobile/src/app/login.tsx` 随 `/api/auth/welcome/email` 发送。浏览器 OAuth 的 `/api/auth/welcome/browser/result` schema 也接受 `regionSignals`。SIM / 商店国家 / `originTerritory` 采集：App 第 2 阶段，未实现。
- 未来异步钻石出款需新增跨操作锁后才能启用。

## 定价算例

`MONEY_POLICY_JSON` 为全局价目表。`REGION_PRICES_JSON` 可按 ar、tr、en 覆盖 rechargeAmountsUsd、coinsPerUsd 和 sandboxChannelFeeUsd，缺项继承全局。最低面额套餐由 quoteRecharge 计算实际到账量，单价为 USD 元数除以到账金币。只支持 USD，非法或跨币种配置拒绝加载。登录后查询套餐和创建充值单使用账号所在区。

目标金币 = floor(原金币 × 原区美元数 × 目标区到账金币 ÷ 原区到账金币 ÷ 目标区美元数)。BigInt 合并分母后只除一次。全局默认 1 美元到账 100 金币，三区相同。测试例中目标区 2 美元扣费 0.1 美元，按 67 金币/美元到账 127，原 100 金币换成 63。测试例不代表生效区价。
