# 法务与政策页 · 技术文档

> 状态：已上线代码（正文待主人法律审阅）· 最后核对：main a8062f7（2026-12-12）

## 概览

`/privacy` 和 `/terms` 是纯前端静态页面，不依赖登录、不调用任何后端接口。`client/main.tsx` 在挂载 React 时按 `window.location.pathname` 分流：命中这两个路径时直接渲染 `LegalPage`，不进入 `App`（因此绕过业务鉴权）。正文是 en/ar/tr 三份结构化文案，存放在 `client/views/legalCopy.ts`；生效日期在构建时由 `VITE_LEGAL_EFFECTIVE_DATE` 注入。生产环境下 Express 的 SPA 兜底（`app.get('*')` 返回 `index.html`）保证直达和刷新可用。

```mermaid
flowchart LR
  U[浏览器 /privacy 或 /terms] --> S[Express static + '*' 兜底 index.html]
  S --> M[client/main.tsx 按 pathname 分流]
  M --> L[LegalPage kind=privacy/terms]
  L --> C[legalCopy en/ar/tr]
  L --> D[legalEffectiveDate: VITE_LEGAL_EFFECTIVE_DATE]
  W[WelcomeAuth 欢迎/登录页] --> LL[LegalLinks]
  ST[SettingsPage 关于] -->|window.location.href| U
```

## 前端

| 文件 | 作用 |
|---|---|
| `client/main.tsx` | 路径分流：`/privacy` → `<LegalPage kind="privacy" />`，`/terms` → `<LegalPage kind="terms" />`，外层包 `I18nProvider` |
| `client/views/LegalPage.tsx` | `LegalPage`（页面主体，含语言下拉、运营方 / 联系邮箱 / 生效日期、章节渲染、底部链接）和 `LegalLinks`（两个 `<a href>` 链接） |
| `client/views/legalCopy.ts` | 三语正文 `legalCopy`、常量 `LEGAL_OPERATOR`、`LEGAL_CONTACT_EMAIL`，类型 `LegalSection` / `LegalLanguage` |
| `client/views/legalEffectiveDate.ts` | `configuredEffectiveDate`（读构建变量）、`formatEffectiveDate`（校验 `YYYY-MM-DD` 并按语言 `Intl.DateTimeFormat` 格式化，UTC 防时区漂移） |
| `client/views/legalPage.css` | 页面样式（深色背景 `#11101a`、最大宽 780px、`overflow-wrap: anywhere` 防溢出、`.legal-notice` 草稿提示样式） |
| `client/components/auth/WelcomeAuth.tsx` | 欢迎页和邮箱 / Google 登录入口底部渲染 `<LegalLinks />` |
| `client/original/pages/SettingsPage.tsx` | 「About」分组两个按钮，`window.location.href = '/privacy'` / `'/terms'`（整页跳转，不走内部 view） |
| `client/original/pages/PrivacyPage.tsx`、`TermsPage.tsx` | 旧版设置子页（view `SETTINGS_PRIVACY` / `SETTINGS_TERMS`，在 `OriginalPresentation.tsx` 渲染），只显示「尚未发布正式内容」占位；当前设置按钮不再导向它们 |

路由：`/privacy`、`/terms`（非 hash、非 React Router，直接由 pathname 判断）。

语言：`LegalPage` 用 `useI18n()` 的 `locale` / `setLocale`；`legalLanguage()` 把 `ar`、`tr` 以外的任何 locale 映射到 `en`。下拉选择调用 `setLocale`，持久化到 localStorage `le3eb_locale`（见 `client/i18n/I18nProvider.tsx`），并由 provider 设置 `<html lang dir>`；`<main>` 自身也带 `lang` 和 `dir`（ar 为 `rtl`）。

草稿提示：`showPreviewNotice = import.meta.env.DEV === true`，仅开发模式显示 `.legal-notice`，生产构建不渲染。

## 后端接口

无专用接口。法律页不发任何请求。

| 方法 | 路径 | 作用 | 鉴权 | 主要错误码 |
|---|---|---|---|---|
| GET | `*`（生产） | `backend/server.ts` 中 `express.static(distPath)` + `app.get('*')` 返回 `index.html`，使 `/privacy`、`/terms` 可直达 / 刷新 | 无 | 无 |

开发模式由 Vite middleware（`appType: 'spa'`）提供同样的兜底。

## 数据结构

- 无 Prisma 模型、无 JSON state 字段、无迁移。
- `LegalSection = { heading: string; body: Array<string | string[]> }`：`body` 中字符串渲染为 `<p>`，嵌套数组渲染为 `<ul>`。
- `LegalCopy`（文件内类型）字段：`privacy`、`terms`、`home`、`language`、`notice`、`operatorLabel`、`contactLabel`、`effectiveLabel`、`effectivePending`、`privacySections`、`termsSections`。
- 章节数：隐私政策 11 节，服务条款 12 节（e2e 断言）。

## 关键流程与规则在代码里的位置

| 规则 | 位置 |
|---|---|
| 路径分流、绕过业务 App | `client/main.tsx`（render 内三元判断） |
| 三语映射与回退 en | `client/views/LegalPage.tsx:legalLanguage` |
| 运营方 / 联系邮箱常量 | `client/views/legalCopy.ts:LEGAL_OPERATOR`、`LEGAL_CONTACT_EMAIL`（文件注释说明运营方只是可替换显示名，不代表新加坡注册） |
| 新加坡法律与法院、责任上限（一个月消费与 US$100 取高）、人伤 / 欺诈例外 | `legalCopy.ts` 各语言 `termsSections` 的 “Disclaimers…” 与 “Governing law…” 节 |
| 30 天 / 1 年 / 5 年留存 | `legalCopy.ts` `privacySections` “How long we keep information” 节 |
| 注销 7 天冷静期、阻断条件、受限账号、资产作废、正文移除提示 | `privacySections` “Your rights and choices”、`termsSections` “Account closure, region changes and withdrawals” |
| 改区资产（赠送金币与未提现钻石清零、已购保留）、USDT 不可用 | `termsSections` 同上节 |
| 生效日期校验 / 格式化 | `client/views/legalEffectiveDate.ts:formatEffectiveDate` |
| 草稿横幅只在开发显示 | `client/views/LegalPage.tsx:showPreviewNotice` |
| 设置页跳转 | `client/original/pages/SettingsPage.tsx`（About 分组按钮 onClick） |

注销功能本身的业务实现（`/api/account/deletion*`、`backend/routes/accountDeletion.ts`、`client/components/AccountDeletion.tsx`）不属于本板块；注销页内的留存说明文案在 `client/components/accountDeletionCopy.ts`，与法律页需保持一致。

## 配置与环境变量

| 变量 | 用途 |
|---|---|
| `VITE_LEGAL_EFFECTIVE_DATE` | 构建期变量，格式 `YYYY-MM-DD`，设为正式上线当天；为空或非法时显示「自正式上线之日起生效」。`Dockerfile` 以 `ARG` / `ENV` 传入，Railway 必须在构建阶段可见 |

`Dockerfile.staging` 未声明该变量（staging 显示上线日措辞）。

## 测试

- 单元：`tests/unit/legal-copy.spec.ts`——运营方 / 邮箱常量、无占位符与中文、不出现技术组件名（Redis/S3/Sentry 等）、三语章节结构一致、新加坡法律 / 责任上限 / 留存 / 注销措辞、土语标题 `Hizmet Şartları`、只有 en/ar/tr、`formatEffectiveDate` 校验。
- e2e（开发构建）：`tests/e2e/legal-pages.spec.ts`——375px 直达 / 刷新、三语切换、RTL/LTR、章节数、无横向溢出、欢迎页与登录入口的链接、设置页跳转到公开 URL。
- e2e（生产构建）：`tests/e2e/legal-production.spec.ts`——基于 `pnpm build` 产物的 vite preview，确认无草稿横幅、三语与 RTL，并生成截图 `docs/acceptance/{privacy,terms}-{en,ar,tr}.png`。
- 运行方式见 `docs/acceptance/launch.md`：先 `pnpm build`，再跑上述两个 Playwright 文件（`--workers=1`）。

## 相关 PR 与设计文档

- PR #40（上线法律页）——文档中多处引用，已合入 main（见 `docs/account-deletion-operations.md`）。
- [上线配置与待审清单](../../LAUNCH.md)
- [上线计划](../../plans/2026-12-11-launch.md)
- [法律页验收步骤与法规依据](../../acceptance/launch.md)、[验收结果](../../acceptance/launch-results.md)
- [注销设计](../../superpowers/specs/2026-12-11-account-deletion-design.md)、[注销运维](../../account-deletion-operations.md)
- 土语导航标题统一说明：[../../testing/turkish/README.md](../../testing/turkish/README.md)
- 相关板块：[账号注销](../account-deletion/tech.md) · [部署与运维](../deployment/tech.md) · [多语言与 RTL](../i18n/tech.md) · [账号与登录](../auth/tech.md) · [个人资料](../profile/tech.md) · [钱包](../wallet/tech.md) · [用户分区](../regions/tech.md) · [App](../mobile-app/tech.md)

## 已知限制 / 待确认

1. 待确认：正文（三语）写「本版本设置中不提供注销，请用注册邮箱申请」，但 `SettingsPage.tsx` 已有「删除账号」按钮进入 `AccountDeletion`；正文需随功能更新，测试 `legal-copy.spec.ts` 目前断言的正是 “not available in this version”。
2. 待确认：主人决策「有退款欠款不允许注销（409 `DELETION_BLOCKED_BY_DEBT`）」未写入正文；且该错误码在 a8062f7 的 `backend/`、`shared/` 中未找到。
3. 待确认：条款写改区清零「赠送金币和未提现钻石」，主人决策只写「清空赠送金币」，钻石处理需对齐。
4. 待确认：首期收真钱、App 内购抽成等收费规则正文只作概括（“does not mean that this website currently offers app-store payment”），是否需补充。
5. 主人人工法律审阅、Google 品牌验证与 consent screen 填写隐私 / 条款 URL、客服邮箱实际可收信——均在 `docs/LAUNCH.md` 待办中未勾选。
6. 旧子页 `PrivacyPage.tsx` / `TermsPage.tsx` 为占位、实际不可达，可考虑清理。
7. App 第一阶段（PR #44，已在 main）不内置法律正文：`mobile/src/lib/web-links.ts:openWebPath('/privacy' | '/terms')` 用 `expo-web-browser` 打开 `EXPO_PUBLIC_WEB_URL` 下的公开页，不附带 token；release 缺该变量时抛 `MOBILE_WEB_UNAVAILABLE`（`mobile/src/lib/config.ts:webDestination`）。入口在 `mobile/src/app/login.tsx` 与「我的」占位页 `mobile/src/screens/placeholder.tsx`。测试 `tests/unit/mobile-web-links.spec.ts`。App 内是否需要内置法律正文：待确认。
