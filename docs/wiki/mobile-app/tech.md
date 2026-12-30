# App · 技术文档

> 状态：第一阶段已合入（PR #44 已合入 main a8062f7，合并内容与分支 `sogeryou/mobile-phase-1` @ 8d9da46 一致）· 最后核对：main a8062f7（2026-12-12）。下文 `mobile/`、`shared/browserAuth.ts`、`shared/mobileMessages.ts`、`backend/routes/browserIdentity.ts`、`backend/auth/appleIdentity.ts` 等路径均已在 main 上。

## 概览

`mobile/` 是 pnpm workspace 包 `@le3eb/mobile`：Expo SDK 58、React Native 0.88、React 19.3、expo-router、TypeScript。复用 Web 后端 `/api`，共享 `shared/` 下的契约与校验（`shared/contracts.ts`、`shared/registration.ts`、`shared/regions.ts`）。第一阶段范围：发现页（首页/探索/游戏/陪玩详情）+ 登录（邮箱验证码、Google 系统浏览器、Apple 原生 iOS / 浏览器安卓）+ 三语（en/ar/tr，阿语原生 RTL）。不含订单、钱包、内购、聊天。

```mermaid
sequenceDiagram
  participant App
  participant API as 后端
  participant B as 系统浏览器
  participant G as Google/Apple
  App->>API: POST /api/auth/welcome/browser/start {provider, challenge=sha256(verifier), redirectUri}
  API-->>App: {url, state}
  App->>B: openAuthSessionAsync(url)
  B->>G: 授权
  G->>API: /api/auth/welcome/browser/callback (code / form_post id_token)
  API-->>B: 303 → club.le3eb.mobile://oauth?state&code（一次性码，60 秒）
  B-->>App: 回调 URL
  App->>API: POST /api/auth/welcome/browser/result {state, code, verifier, redirectUri}
  API-->>App: WelcomeResult（session / profile / confirm-* / deletion / deletion-request）
```

## 前端

- 配置：`mobile/app.config.ts`（名称 Le3eb，scheme / bundleIdentifier / Android package 均为 `club.le3eb.mobile`，`usesAppleSignIn`，release 时校验 `EXPO_PUBLIC_API_URL` 并关闭明文 HTTP）、`mobile/package.json`。
- 路由（expo-router，`mobile/src/app/`）：`_layout.tsx`（Stack，login 为 modal）、`(tabs)/_layout.tsx`、`(tabs)/index.tsx` 首页、`(tabs)/explore.tsx` 探索、`(tabs)/messages.tsx` 占位、`(tabs)/me.tsx` 我的、`game/[id].tsx`、`companion/[id].tsx`、`login.tsx`、`oauth.tsx`（回调落地，重定向到 `/login`）。
- 页面组件：`mobile/src/screens/discovery.tsx`、`mobile/src/screens/placeholder.tsx`、`mobile/src/components/ui.tsx`。
- 逻辑：`mobile/src/lib/auth.ts`（`providerLogin`）、`client.ts`（`MobileClient`：SecureStore 存 token 对、401 单飞刷新重试、代际检查防旧刷新复活登出会话、`accept()` 拒收受限 token）、`runtime.ts`、`config.ts`（`resolveApiOrigin`、`webDestination`）、`login-result.ts`（`loginDestination`、`deletionDeadline`）、`web-links.ts`（`openWebPath`，不附带任何 token）、`region-signals.ts`（`buildMobileRegionSignals`）、`locale.ts`、`locale-state.ts`（持久化后 `forceRTL` + `reloadAppAsync`）、`use-resource.ts`；`mobile/src/providers/app-provider.tsx`。
- 文案：`shared/mobileMessages.ts`（en/ar/tr，复用 Web 键名，Web 翻译文件未改）。

## 后端接口

| 方法 | 路径 | 作用 | 鉴权 | 主要错误码 |
| --- | --- | --- | --- | --- |
| POST | `/api/auth/email-code/send` | 发邮箱验证码（purpose `login`） | 公开 | 冷却/限流 |
| POST | `/api/auth/welcome/email` | 验证码登录，可带 `googleTicket`/`appleTicket` 完成绑定、`regionSignals` | 公开 | `AUTH_EMAIL_CODE_INVALID` 401、`AUTH_PROOF_EXPIRED` 401、`AUTH_ACCOUNT_UNAVAILABLE` 403 |
| POST | `/api/auth/welcome/complete` | 新用户完善资料并发会话 | profile ticket | `AUTH_PROFILE_INVALID` 422、`AUTH_AVATAR_REQUIRED` 422、`AUTH_ACCOUNT_CHANGED` 409、`AUTH_ACCOUNT_UNAVAILABLE` 403 |
| POST | `/api/auth/welcome/apple/start` | 签发 Apple nonce | 公开 | `AUTH_APPLE_UNAVAILABLE` 503 |
| POST | `/api/auth/welcome/apple` | iOS 原生 Apple 登录 | nonce | `AUTH_FIELDS_INVALID` 422、`AUTH_PROOF_EXPIRED` 401、`AUTH_APPLE_INVALID` 401、`AUTH_APPLE_ALREADY_LINKED` 409、`AUTH_EMAIL_REQUIRED` 422 |
| POST | `/api/auth/welcome/browser/start` | 开始浏览器 OAuth（Google 双端、Apple 安卓），存 10 分钟事务 | 公开 | `AUTH_FIELDS_INVALID` 422、`AUTH_GOOGLE_UNAVAILABLE`/`AUTH_APPLE_UNAVAILABLE` 503 |
| GET/POST | `/api/auth/welcome/browser/callback` | 供应商回调；生成 60 秒一次性码并 303 回 App | state | `AUTH_PROOF_EXPIRED` 401 |
| POST | `/api/auth/welcome/browser/result` | 用 state+code+verifier+redirectUri 换结果，原子消费 | 一次性码 | `AUTH_PROOF_EXPIRED` 401、`AUTH_PROVIDER_FAILED` 401、`AUTH_GOOGLE_ALREADY_LINKED` 409 |
| GET | `/api/auth/session` | 恢复会话时取用户 | Bearer | 401 |
| POST | `/api/auth/refresh` / `/api/auth/logout` | 刷新 / 吊销 | refresh token | `AUTH_INVALID_SESSION` |
| GET | `/api/games`、`/api/companions`、`/api/companions/:id`、`/api/companions/rankings` | 发现页数据 | 公开 | — |

注销冷静期：账号有 `deletion` 时 `auth.ts` / `welcomeAuth.ts` 返回 `{ kind: 'deletion', cancellationToken, executeAfter }`，不发会话、不绑定新 subject；`FROZEN`/`RISK_HOLD` 返回 `kind: 'deletion-request'`。App 不保存这些凭据，`deletion` 只引导到网站首页取消（`POST /api/account/deletion/cancel` 在 Web 完成）。

## 数据结构

- `shared/contracts.ts`：`WelcomeResult` = `session` | `profile` / `confirm-google` / `confirm-apple`（ticket + email）| `DeletionLogin` | `DeletionRequestLogin`；`AuthSession`。
- `shared/browserAuth.ts`：`MOBILE_AUTH_REDIRECT = 'club.le3eb.mobile://oauth'`、`browserAuthExchange`（严格只允许 state、code 两个参数）。
- JSON state：`users[].appleSubject?`（可选，旧数据兼容，不升 schemaVersion）。
- Prisma：`User.appleSubject String? @unique`；迁移 `prisma/migrations/20261212133000_apple_subject`（已在 main，排在 `20261212123000_password_auth_user_fields` 之后）。
- 本地存储：SecureStore 中一条版本化 token 记录（iOS 仅本机钥匙串）+ 语言选择；用户资料只在内存。
- Redis 临时键：`welcome:browser:<state>`（10 分钟，回调后缩到 60 秒）、`welcome:apple:<nonce>`。

## 关键流程与规则在代码里的位置

- 浏览器 OAuth 全流程：`backend/routes/browserIdentity.ts:registerBrowserIdentity`（Google PKCE + nonce；Apple `form_post`；`Cache-Control: no-store`、`Referrer-Policy: no-referrer`）。
- Apple 令牌校验：`backend/auth/appleIdentity.ts:verifyAppleIdentity`（JWKS、RS256、issuer、audience、nonce，缓存密钥 1 小时）。
- 账号决策/绑定/冷静期拦截：`backend/routes/welcomeAuth.ts`（`placeAtRegistration`、`observeAtLogin` 落区；Google/Apple 绑定共用同一决策）。
- App 端结果分流：`mobile/src/lib/login-result.ts:loginDestination` → `mobile/src/app/login.tsx:accept`。
- 本地验证码模拟后端：`scripts/mobile-fixture.ts`（临时目录 + 种子数据）。

## 配置与环境变量

| 名称 | 位置 | 用途 |
| --- | --- | --- |
| `EXPO_PUBLIC_API_URL` | App（公开值） | 后端 origin；release 必须公开 HTTPS |
| `EXPO_PUBLIC_WEB_URL` | App（公开值） | 网站 origin：隐私、条款、取消注销 |
| `GOOGLE_AUTH_CLIENT_ID` / `GOOGLE_AUTH_CLIENT_SECRET` / `GOOGLE_AUTH_REDIRECT_URI` | 后端 | Google 浏览器登录（secret 只在服务器） |
| `APPLE_AUTH_CLIENT_ID` | 后端 | iOS 原生 Apple audience（bundle ID） |
| `APPLE_AUTH_SERVICE_ID` / `APPLE_AUTH_REDIRECT_URI` | 后端 | 安卓 Apple 浏览器登录 |
| `MOBILE_FIXTURE_INFO` | 本地 QA | fixture 信息输出路径 |
| `EAS_BUILD_PROFILE` | 构建 | `production` 时按 release 校验 |

## 测试

- App 单测（`pnpm mobile:test`，配置 `mobile/vitest.config.ts` 收集 `tests/unit/mobile-*.spec.ts`）：`mobile-browser-auth`、`mobile-i18n`、`mobile-locale-state`、`mobile-provider-auth`、`mobile-session`、`mobile-web-links`。
- 后端单元：`tests/unit/apple-account.spec.ts`、`apple-identity.spec.ts`、`browser-identity.spec.ts`、`google-account.spec.ts`、`pg-import.spec.ts`。
- 集成：`tests/integration/apple-auth.spec.ts`、`google-browser-auth.spec.ts`、`mobile-api.spec.ts`（真实 HTTP + 临时种子）。
- CI：`.github/workflows/ci.yml` 的 `mobile` 作业（typecheck / lint 0 警告 / test），已在 main；PR #44 合入前最近一次 CI 的 build、docker、postgres、mobile 四项均通过。
- 真机/模拟器：两平台各 12 张截图、阿语原生 RTL 重载、SecureStore——主人 2026-12-11 决定推迟到上架前，**不是已通过**。

## 相关 PR 与设计文档

- PR #44（已合入 main，合并提交 a8062f7）：`https://github.com/sogeryou/Le3eb_Club/pull/44`
- [第一阶段验收报告](../../testing/mobile-phase-1/REPORT.md) · [第一阶段计划](../../superpowers/plans/2026-12-11-mobile-phase-1.md) · App 说明：`mobile/README.md`、`mobile/AGENTS.md`
- 相关板块：[账号与登录](../auth/tech.md) · [数据存储](../data-storage/tech.md) · [部署](../deployment/tech.md) · [多语言](../i18n/tech.md) · [用户分区](../regions/tech.md) · [账号注销](../account-deletion/tech.md) · [法律页](../legal/tech.md)
- 其他设计文档：[注销设计](../../superpowers/specs/2026-12-11-account-deletion-design.md)、[用户分区设计](../../superpowers/specs/2026-12-11-user-regions-design.md)、[上线清单](../../LAUNCH.md)
- PR #44 合入前已并入的 PR：#40（法律页/Google 邮箱规则）、#46（注销）、#47（落区）、#49（工单）、#50（申诉）、#51（密码登录）

## 已知限制 / 待确认

- 包名 / bundle ID `club.le3eb.mobile` 为占位，待主人确认后注册。
- Apple 原生登录待开发者账号；真实 Google / Apple 登录均未在设备上验证；需开发构建（Expo Go 无法接管自定义 scheme）。
- 资料完善仍发 `country` 字段，按最终合同改为显式国籍的兼容方案待主人决定。
- 商店内购（Google Play + App Store，15% 抽成从 SKU 扣）在后续阶段；后端 `PAYMENT_PROVIDER` 的 `appstore/play` 真实校验尚未实现。
- App 内注销入口是否在后续阶段直接提供（当前跳网页）待确认。
- 消息页为占位；推送通知未规划进第一阶段。
- 语音问候 App 端还没做，接入点如下（合同在 `shared/voiceGreeting.ts`）：
  - 播放：列表和主页数据里的 `voice.url` / `games[].voice.url`（相对路径，拼上 API 域名），不需要登录头，WAV 可直接交给播放器；没有 `voice` 就不显示播放键。
  - 录音上传：先把录音转成 WAV（PCM 16 位单声道，8–48 kHz，5–30 秒，不超过 3 MB），`POST /api/uploads/signed`（`purpose: "player_voice"`，`mime: "audio/wav"`），按返回地址 PUT，再把返回的 `key` 放进申请的 `presentation.voiceGreeting = { audioKey, durationSec }`。
  - 试听自己待审的录音：`GET /api/player/me/voice/:key`（带登录头）。
  - 服务端只收 WAV。iOS 可以直接录 LPCM；Android 自带录音器不出 WAV，需要能录 PCM 的库，或以后在服务端加 AAC 支持。

工作统计由 GET /api/player/me/work-stats 返回，后端根据登录身份和订单入账流水计算。移动端与网页使用 shared/playerWork.ts 中的汇总方法及 shared/onlineDirectory.ts 的排序方法。首页请求在线列表时排除本人，浏览页保留原范围。
