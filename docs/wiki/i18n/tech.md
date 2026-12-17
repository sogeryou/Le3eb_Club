# 多语言与 RTL · 技术文档
> 状态：网页端已上线代码；App 端第一阶段三语已合入（PR #44，main a8062f7） · 最后核对：PR #54（基于 main 724f773，2026-12-13）

## 概览
网页只有一个全局语言状态，由 `I18nProvider`（React Context）提供，支持 `en` / `ar` / `tr`，默认 `en`，仅 `ar` 为 RTL。语言选择存在浏览器 `localStorage` 的 `le3eb_locale`，不落库、不存账号。文案分三层并存：

1. **键值字典** `client/i18n/messages.ts`：`MessageKey` 共 283 个键；`en`、`tr` 各 283 条显式翻译；`ar` 以 `...en` 展开后覆盖 187 条，其余回落英语。用 `t(key, vars)` 取，`{name}` 占位符替换。
2. **原文对照（source copy）**：旧展示层（`client/original/`）直接写英文原文，由 `sourceCopy(locale, text, arabic?)` 翻译：阿语取调用方传的 `arabic` 或 `AR_SOURCE_LABELS`；土语取 `TR_SOURCE_LABELS`，再退到「英文值 → `messages.tr` 同键值」的反查表；都没有则显示英文原文。
3. **组件私有三语字典**：部分功能自带 `{ en, ar, tr }` 文案对象（法务、注销、改区、登录欢迎、密码、工单、审核）。

App 端（`mobile/`）另有一套：`shared/mobileMessages.ts` 的 `mobileMessages`（en/ar/tr 各 76 个键，其中 13 个沿用网页键名如 `auth.*`、`home.*`，其余为 `mobile.*`；`mobileDictionary` 用类型强制三语键齐全），**未修改网页翻译文件**。取词与格式化在 `mobile/src/lib/locale.ts`（`translate`、`formatNumber`、`formatDate`、`localeUpper/localeLower`，语言标签 en-US / ar-SA / tr-TR，其他语言回落 en）；`mobile/src/lib/locale-state.ts`（`restoreLocale`：先读已存选择，再用系统语言；`selectLocale` 存盘后 `forceRTL` + 重载）；`mobile/src/providers/app-provider.tsx`（SecureStore 键 `le3eb.mobile.locale.v1`）。App 界面语言不参与落区。

```mermaid
flowchart LR
  A[localStorage le3eb_locale] -->|有值优先| R[resolveInitialLocale]
  B[navigator.languages 0] -->|无存储时| R
  R --> N[normalizeLocale: 取主语言, 非 en/ar/tr → en]
  N --> P[I18nProvider state]
  P --> H[html lang / dir=rtl|ltr]
  P --> S[localStorage 回写]
  P --> T[t / sourceCopy / 组件字典]
  P -->|sendEmailCode locale| M[后端 verificationEmail]
  P -->|hl=| G[Google GSI 脚本]
```

## 前端
| 文件 | 作用 |
| --- | --- |
| `client/main.tsx` | 在根部包 `I18nProvider` |
| `client/i18n/locale.ts` | `SUPPORTED_LOCALES`、`DEFAULT_LOCALE='en'`、`RTL_LOCALES={'ar'}`、`normalizeLocale`、`resolveInitialLocale` |
| `client/i18n/I18nProvider.tsx` | Context：`locale`、`setLocale`、`isRtl`、`t`、`supportedLocales`、`getLocaleLabel`；写 `document.documentElement.lang/dir` |
| `client/i18n/messages.ts` | `MessageKey`、`en/ar/tr` 字典、`LOCALE_LABELS` |
| `client/i18n/sourceCopy.ts` | `sourceCopy`、`useSourceCopy` |
| `client/i18n/source-tr.ts` | `TR_SOURCE_LABELS`（英文原文 → 土语，仅静态文案） |
| `client/original/source-labels.ts` | `AR_SOURCE_LABELS`（英文原文 → 阿语） |
| `client/original/languages.ts` | 旧展示层 `LANGUAGES_DATA`（English/Arabic 两套），`presentationModel.tsx` 里的 `t` 经 `localizeStatic` 包一层 |
| `client/original/SourceLabel.tsx` | `<SourceLabel text>` 组件版 sourceCopy |
| `client/i18n/format.ts` | `intlLocale`（tr→`tr-TR`，en→`en-GB`，ar→`ar`）、`formatNumber`、`formatCurrency`、`displayLower/Upper`（区分土语 İ/ı） |
| `client/i18n/LocalizedNumber.tsx` | 按语言格式化数字组件 |
| `client/i18n/count.tsx` | `countNoun`、`CountLabel`：土语数量名词恒单数 |
| `client/i18n/serviceUnit.ts` | 计价单位（只有 hour、match，其他写法按 hour）：`localizeServiceUnit`、`serviceUnitSuffix`、`perServiceUnit`、`servicePricePlaceholder`、`serviceQuantity`（带数量，阿语按复数规则变形） |
| `client/components/IdLabel.tsx` | ID 前缀 + 空格 + `<bdi>` 包住号码，RTL 下不串位 |
| `client/components/auth/WelcomeAuth.tsx` | 未登录语言下拉（ar/en/tr），只在欢迎屏渲染；发码时带 `locale` |
| `client/components/auth/GoogleEntry.tsx` | 加载 `https://accounts.google.com/gsi/client?hl=<ar|tr|en>` |
| `client/original/pages/LanguageSettingsPage.tsx` | 设置 → 语言页（`SETTINGS_LANGUAGES`） |
| `client/original/modals/LanguageConfirmModal.tsx` | 切换确认弹窗，确认后 `setLocale` |
| `client/views/LegalPage.tsx`、`client/views/legalCopy.ts` | 法务页独立语言选择与三语正文，自行设置 `lang`/`dir` |
| 组件私有字典 | `client/components/accountDeletionCopy.ts`、`client/components/RegionChangePanel.tsx`、`client/components/auth/welcomeCopy.ts`、`client/components/auth/passwordCopy.ts`、`client/original/ticketCopy.ts`、`client/original/moderationCopy.ts`、`client/original/communityCopy.ts` |

RTL 实现：根节点 `dir` 切换 + Tailwind 逻辑属性（`ms-/ps-/start-` 等）+ `rtl:` 变体（主要是 `rtl:rotate-180` 翻转箭头图标）+ 数据片段 `dir="auto"` / `<bdi>`。用户数据、游戏名、ID 上加 `normal-case`，避免 CSS 大写改写土语字母。

路由：无单独语言路由，URL 不带语言前缀。

## 后端接口
后端没有专门的 i18n 接口，只在以下处消费语言：

| 方法 | 路径 | 作用 | 鉴权 | 主要错误码 |
| --- | --- | --- | --- | --- |
| POST | `/api/auth/email-code/send` | 请求体可选 `locale`（`shared/schemas.ts` 中 `z.string().max(20)`），传给 `deliverEmailCode` 选邮件语言 | 无 | 见 [账号与登录](../auth/tech.md) |
| GET | 各列表接口 | 未登录/未落区访客用 `browsingHint`：`?region=` 优先，否则按 `Accept-Language` 首项经 `languageRegion` 推测浏览区，默认 `en` | 可选 | — |

注意：`Accept-Language` 是浏览器自身语言，不是界面所选语言；注册/登录时的 `regionSignals.systemLanguage` 也取 `navigator.language`，刻意不取界面语言。

## 数据结构
- `Locale = 'en' | 'ar' | 'tr'`（`client/i18n/locale.ts`）；`MessageDict = Record<MessageKey, string>`。
- 浏览器存储：`localStorage['le3eb_locale']`。
- 用户/陪玩上与语言相关但**属于地区板块**的字段：`systemLanguage`（用户）、`serviceLanguage`（陪玩），见 [用户区域设计](../../user-regions.md) 与 [用户分区](../regions/tech.md)；JSON 存储 v13 引入。
- 无 Prisma 模型保存界面语言。

## 关键流程与规则在代码里的位置
| 规则 | 位置 |
| --- | --- |
| 已存优先、旧值迁移成 en、浏览器语言兜底 | `client/i18n/locale.ts:resolveInitialLocale` / `normalizeLocale` |
| 存储不可用时仍可切换 | `client/i18n/I18nProvider.tsx` 两处 try/catch |
| 缺键回落英语 | `I18nProvider.tsx` 中 `dict[key] ?? messages.en[key]` |
| 只翻静态文案，不翻用户内容 | `client/i18n/sourceCopy.ts:sourceCopy`（注释约定）、`source-tr.ts` 文件头 |
| 土语单数名词 | `client/i18n/count.tsx:countNoun` |
| 服务单位本地化 | `client/i18n/serviceUnit.ts:localizeServiceUnit` |
| 土语大小写 / 数字日期格式 | `client/i18n/format.ts` |
| 邮件三语 + 英语兜底（含 `tr-TR`） | `backend/auth/emailCopy.ts:verificationEmail` |
| 浏览区推测 | `backend/domain/regionScope.ts:browsingHint`，`backend/domain/regions.ts:languageRegion` |
| 土语金币一律 jeton | `client/i18n/source-tr.ts`、`messages.ts` 的 `tr`、`RegionChangePanel.tsx`、`accountDeletionCopy.ts` |

新增文案约定：优先加 `MessageKey` 并同时给 en/tr（单测强制 tr 与 en 键、占位符完全一致）；ar 尽量补齐。旧展示层可用 `useSourceCopy()(english, arabic)` 并在 `TR_SOURCE_LABELS` 加土语。

## 配置与环境变量
无 i18n 专属环境变量。地区策略 `REGION_POLICY_JSON` 含语言→区映射，属 [用户分区](../regions/tech.md) 板块。

## 测试
- 单元：`tests/unit/turkish.spec.ts`（tr 显式覆盖全部 en 键、无 `...en`、占位符一致）、`tests/unit/locale-preferences.spec.ts`（只支持三语、存储优先与迁移、土语单数名词）、`tests/unit/turkish-format-mail.spec.ts`（İ/ı、格式、服务单位、邮件语言与兜底，邮件服务商为 mock）、`tests/unit/legal-copy.spec.ts`、`tests/unit/coin-buckets.spec.ts`（含土语 jeton 文案）。
- e2e：`tests/e2e/turkish.spec.ts`（土语七页走查、切换阿语 RTL、Google 按钮 mock；`TURKISH_SCREENSHOTS=1` 时截图）、`tests/e2e/locale-preferences.spec.ts`（旧值迁移、三语 ID 标签分隔）、`tests/e2e/regions.spec.ts`（三语改区/钱包文案）、`tests/e2e/legal-pages.spec.ts`。
- App：`tests/unit/mobile-i18n.spec.ts`（三语限定、阿语 RTL、土语大小写与数字格式）、`tests/unit/mobile-locale-state.spec.ts`（存储优先、RTL 切换重载）。
- 截图证据：`docs/testing/turkish/screenshots/`。

## 相关 PR 与设计文档
- PR #45（网页土语、三语收敛）：[验收](../../testing/turkish/README.md)、[评审修复](../../testing/turkish/review-resolution.md)、[实施计划](../../superpowers/plans/2026-12-11-web-turkish.md)
- PR #40（法务页三语）：[上线说明](../../LAUNCH.md)
- 注销三语与土语 jeton 统一：[注销验证](../../testing/account-deletion/verification.md)
- [用户区域设计](../../user-regions.md)
- PR #44（App 第一阶段三语，已合入 main a8062f7）：[App 技术文档](../mobile-app/tech.md)、[第一阶段验收报告](../../testing/mobile-phase-1/REPORT.md)
- 相关板块：[账号与登录](../auth/tech.md) · [法务与政策页](../legal/tech.md) · [用户分区](../regions/tech.md) · [账号注销](../account-deletion/tech.md) · [后台管理](../admin/tech.md)

## 已知限制 / 待确认
- `ar` 仅 187/283 键显式翻译，其余回落英语；具体受影响页面待确认。
- 旧展示层 `LANGUAGES_DATA` 只有 English/Arabic，土语靠英文值反查 `messages.tr`，查不到时显示英文——覆盖率待确认。
- 聊天时间 `client/original/presentationChatTime.ts` 用 `toLocaleTimeString([])`，跟随浏览器语言而非界面语言（待确认是否需改）。
- 后台 `admin/` 未完整本地化（`HomeBannerManager.tsx` 仅 en/ar 两套标签）。
- 界面语言不随账号同步，换设备需重选；是否要存到账号待主人确认。
- App 文案与网页文案是两套字典，同名键（`auth.*`、`home.*`）的值可能不一致，是否合并待确认；阿语真机 RTL 重载未在设备上验证。
- `README.md` 仍写「6 语」，已过时。
