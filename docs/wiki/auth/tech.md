# 账号与登录 · 技术文档

> 状态：已上线代码（邮箱验证码 / 密码 / Google / JWT 会话）；Apple 登录与 App 浏览器 OAuth 第一阶段已合入（PR #44，main a8062f7），网页端无 Apple 入口 · 最后核对：PR #54（基于 main 724f773，2026-12-13）

## 概览

前端未登录时 `AppRoot` 直接渲染 `WelcomeAuth`。公开入口统一走 `/api/auth/welcome/*`：邮箱验证码、Google 或 Apple 身份（Apple 仅 App 使用）先换成「已有账号的会话」或「20 分钟注册票据（ticket，存 Redis 缓存）」，再凭 ticket 上传头像并提交资料完成注册。密码登录 / 重置 / 设置 / 修改走 `/api/auth/*`。会话 = JWT access token（默认 900 秒）+ 不透明 refresh token（Redis，默认 30 天）+ 兼容用 legacy session（JSON state，24 小时）。用户的 `tokenEpoch` 自增即可让所有旧令牌失效。

```mermaid
flowchart LR
  A[WelcomeAuth] -->|email-code/send| B[6 位码 内存存储]
  A -->|welcome/email 码| C{邮箱已存在?}
  A -->|welcome/google/start + google| G{googleSubject 已绑?}
  G -->|是| S[session]
  G -->|同邮箱已存在 或 非权威邮箱| CG[ticket kind=confirm-google] -->|再验邮箱码 + googleTicket| C
  G -->|新 Gmail| P[ticket kind=profile]
  C -->|是| S
  C -->|否| P
  P -->|welcome/avatar 可选| P
  P -->|welcome/complete| R[placeAtRegistration 落区 + 建钱包] --> S
  A2[App] -->|welcome/apple/start + welcome/apple（iOS）或 welcome/browser/*（安卓 Apple、双端 Google）| AP{appleSubject 已绑?}
  AP -->|是| S
  AP -->|同邮箱已存在| CA[ticket kind=confirm-apple] -->|再验邮箱码 + appleTicket| C
  AP -->|新邮箱| P
  S -.FROZEN/RISK_HOLD/注销中.-> D[kind=deletion / deletion-request]
```

## 前端

| 文件 | 作用 |
| --- | --- |
| `client/app/AppRoot.tsx` | `if (!authUser) return <WelcomeAuth />` 登录门禁 |
| `client/components/auth/WelcomeAuth.tsx` | 欢迎 / 邮箱 / 验证码 / 资料 / 重置 各屏（`Screen` 状态机），语言下拉只在 `screen === 'welcome'` 时渲染；密码输入框 `maxLength=PASSWORD_LEGACY_MAX_LENGTH`；错误码到文案映射 `errorCopy`（a8062f7 起 `AUTH_GOOGLE_ALREADY_LINKED` 映射为 `accountUnavailable`）；无 Apple 按钮 |
| `client/components/auth/welcomeCopy.ts` | 欢迎页 en / tr / ar 文案 |
| `client/components/auth/GoogleEntry.tsx` | 按界面语言加载 Google Identity Services 脚本并渲染按钮 |
| `client/components/auth/AvatarCropDialog.tsx`、`avatarCrop.ts` | 注册头像裁剪 |
| `client/components/auth/BirthDatePicker.tsx` | 生日选择（UTC） |
| `client/components/auth/passwordCopy.ts` | 设置 / 修改密码页三语文案、`formatRetryWait` |
| `client/components/auth/AuthModal.tsx` | 仅后台 `/admin` 使用的密码登录弹窗（`client/app/AdminRoute.tsx`） |
| `client/original/pages/ChangePasswordPage.tsx` | 视图 `SETTINGS_CHANGE_PASSWORD`；按 `authUser.hasPassword` 切换设置 / 修改；没有说明框，错误和成功提示是一行字 |
| `client/original/pages/SettingsPage.tsx` | 设置页入口、退出登录 |
| `client/original/pages/LoginMethodsPage.tsx`、`loginMethodsCopy.ts` | 视图 `SETTINGS_LOGIN_METHODS`（取代未接后端的 `SETTINGS_LINKED_ACCOUNTS`）。读 `GET /api/auth/login-methods`；关联 Google 时用 `GoogleEntry` 取 `confirm-google` 票据，只接受与本账号同邮箱的票据，`session` / `profile` 结果丢弃不切换账号；每次尝试后重挂 `GoogleEntry` 换新 nonce；验证码 purpose `link_google` / `link_email` / `unlink_google`；409 类错误码刷新状态；取消关联成功后 `setWelcomeNotice('googleUnlinked')` 再 `handleLogout()` |
| `client/app/welcomeNotice.ts` | 退出前留给欢迎页的一次性提示（sessionStorage `le3eb_welcome_notice`），有提示时 `WelcomeAuth` 直接打开「登录」屏 |
| `client/app/useAppState.ts` | `restoreSession`、`finishAuthSession`、`enterFromWelcome`、`applySessionUpdate`、`handleLogout` |
| `client/services/businessApi.ts` | 所有 auth 调用；`/api/auth/*` 请求自动附加 `regionSignals`（platform / systemLanguage / timezone），`/api/auth/login-methods*` 除外（后端 strict 校验）；`AuthUser`、`AuthSession`、`WelcomeResult`、`LoginResult` 等类型 a8062f7 起改为从 `shared/contracts.ts` 重新导出 |
| `mobile/src/app/login.tsx`、`mobile/src/lib/auth.ts:providerLogin` | App 登录页：邮箱验证码、Google（系统浏览器）、Apple（iOS 原生 `expo-apple-authentication`，安卓走浏览器）；详见 [App 技术文档](../mobile-app/tech.md) |

令牌存储：`localStorage[BUSINESS_TOKEN_KEY]` 存 access token，`sessionStorage[BUSINESS_UI_AUTH_KEY]` 标记 UI 已登录（常量在 `client/router/routes.ts`）。refresh token 在网页端只存在于 httpOnly Cookie `le3eb_rt`（`SameSite=Strict`，路径 `/api/auth`，生产环境 `Secure`，有效期同 `JWT_REFRESH_TTL_SEC`），页面脚本读不到，响应 JSON 里也不再返回。

**网页会话续期**（`client/services/sessionRefresh.ts`，入口 `client/main.tsx:installSessionFetch`、`client/app/useAppState.ts`）：

- 到期前刷新：access token 到期前 1 分钟（有效期很短时为剩余时间的四分之三处）调用 `POST /api/auth/refresh`；标签页重新可见时补查一次。
- 收到 401 刷新：`fetch` 包装层对「带当前会话 access token 的本站 `/api/*` 请求」遇到 401 且错误码为 `AUTH_UNAUTHORIZED`（access token 被拒）时刷新一次并重试一次；当前密码错误、验证码错误等其他 401 原样返回。注册票据、注销令牌等其他 Bearer 值和外站请求不受影响。
- 只刷新一次：同一标签页共用一个进行中的刷新；多标签页用 Web Locks（`le3eb-session-refresh`）串行，没有 Web Locks 的浏览器退回 localStorage 租约（`le3eb_session_refresh_lease`，最长 10 秒）。拿到锁后先看别的标签页是否已把新 access token 写进 localStorage，有就直接用；刷新得到 401 时再等最多 2 秒看别的标签页是否已换到新令牌，仍没有才算失效。
- 何时登出：只有刷新接口明确返回 401 才登出。网络错误和 5xx 不登出，定时器每 5 秒重试；此时页面刷新若拿不到用户资料会回到欢迎页，但本地 access token 保留，服务恢复后重新打开即可继续。
- 绑定账号和会话：localStorage 和 Cookie 属于整个浏览器，别的标签页可能退出或换账号。别的账号的令牌不会被采用，也不会用来重发请求；刷新结果或 localStorage 里的令牌属于另一个账号时，本页整页重新加载身份（旧请求随之中止）。本页自己登录、退出或会话被替换都会让「会话代数」加一，此前发出的请求不再重发。
- 重发规则：只在同一账号、同一会话代数下重发一次，请求原样发送（同一正文、同一 `Idempotency-Key`）。被 401 拒绝的请求在鉴权处就被挡下，没有执行过；下单和送礼的 `requestId`、兑换和提现的 `Idempotency-Key` 网页端始终带上，重复到达也只记一次账。
- 多标签页同步：一页退出（或 localStorage 被清空、被写入不是令牌的内容），其他页通过 `storage` 事件立即本地退出，不再向服务器发登出请求；同账号的新令牌直接沿用。
- 过期结果丢弃：续期响应和启动时取到的用户资料，写入前都核对本页会话代数和浏览器当前账号；本页已退出、已重新登录或浏览器已换账号时，结果丢弃，不写令牌也不显示资料。存储里的值不是令牌时按「没有会话」处理，不当作换账号。
- 退出：点击退出时立即结束本页会话并清掉共享令牌（其他页随即退出），再等服务器应答；应答期间的新登录保留。
- Cookie 只写不清：只有签发会话的应答（登录、注册、续期成功、改密码）会写 Cookie，登出和续期被拒的应答都不改动它。原因是应答可能晚于之后的新登录到达浏览器，服务器无法知道那时浏览器里是哪个 Cookie。登出后留下的 Cookie 在服务器上已作废，下次登录时被新的覆盖。
- 登出作废整条续期链：令牌续期后，服务器记一小时「旧令牌换成了哪个新令牌」。登出请求带的若是刚被续期换掉的旧令牌（登出和续期几乎同时发出），顺着记录把换出来的新令牌一并作废；登出与续期恰好交错时，续期自己会发现并作废刚签出的令牌。
- 登录与续期排队：可能签发会话的请求（`/api/auth/` 下不带会话令牌的 POST）和续期共用同一把跨标签页的锁，按顺序发出，保证各自的应答按顺序到达。续期请求 10 秒超时；登录最多等 12 秒，之后不再等。没有 Web Locks 的浏览器不排队。
- 启动恢复：页面加载时取用户资料失败，只有明确失效（`AUTH_USER_NOT_FOUND`，或 `AUTH_UNAUTHORIZED` 且刷新被拒）才清除本地会话。断网和 5xx 先重试两次（1 秒、2 秒），仍失败则显示未登录界面但保留本地令牌和 Cookie，之后每 10 秒及网络恢复时重试，成功后自动回到登录状态。
- 后台 `/admin` 与用户端共用同一套登录状态，行为相同。

**区分网页和 App**（`backend/auth/refreshCookie.ts`）：请求带 `Origin` 或 `Sec-Fetch-Site` 头即视为浏览器。这两个头由浏览器自己写，页面脚本不能增删改；所有签发会话的接口都是 POST，浏览器对 POST 一律带 `Origin`。浏览器请求下，`/api/auth/*` 的任何响应只要含 `refreshToken`（顶层或 `session` 内）都会被移入 Cookie 并从 JSON 删除，同时撤销该浏览器原先 Cookie 里的旧 refresh token。App（原生请求不带这两个头）仍在响应体里拿到 `refreshToken`，刷新时放请求体，行为不变。

## 后端接口

注册入口：`backend/routes/auth.ts:registerAuthRoutes`（内部调用 `backend/routes/welcomeAuth.ts:registerWelcomeAuth`）。所有 `/api/auth/*` 先校验 `regionSignals`，不合法返回 422 `REGION_SIGNALS_INVALID`。

| 方法 | 路径 | 作用 | 鉴权 | 主要错误码 |
| --- | --- | --- | --- | --- |
| POST | /api/auth/email-code/send | 发 6 位码，`purpose`：login / register / reset_password（`shared/schemas.ts:EmailCodePurposeSchema`） | 无 | 403 DEVICE_BANNED；429 AUTH_EMAIL_CODE_COOLDOWN；503 AUTH_MAIL_UNAVAILABLE |
| POST | /api/auth/email-code/send | 设置页专用用途 link_google、unlink_google、link_email，邮箱必须与本人一致 | 用户 Bearer | 403 AUTH_ACCOUNT_UNAVAILABLE，429 AUTH_EMAIL_CODE_COOLDOWN |
| GET | /api/auth/login-methods | 本人登录方式，返回 email、googleLinked、emailLinked、canUnlinkGoogle，以下三个 POST 返回相同字段 | 用户 Bearer | 401 AUTH_UNAUTHORIZED |
| POST | /api/auth/login-methods/google | email、code（link_google）、同邮箱 confirm-google 的 googleTicket。票据一次性，验证码失败需重新获取 Google 票据 | 用户 Bearer | 401 AUTH_PROOF_EXPIRED，409 AUTH_GOOGLE_ALREADY_LINKED |
| POST | /api/auth/login-methods/email | Google 账号验证当前 email、code（link_email） | 用户 Bearer | 409 AUTH_EMAIL_ALREADY_LINKED |
| POST | /api/auth/login-methods/google/unlink | email、code（unlink_google），成功后全部会话失效，重新登录 | 用户 Bearer | 409 AUTH_LAST_LOGIN_METHOD |
| POST | /api/auth/welcome/email | 用码换会话或 ticket；可带 `googleTicket` 或 `appleTicket`（二选一）完成同邮箱关联 | 无 | 422 AUTH_FIELDS_INVALID；401 AUTH_EMAIL_CODE_INVALID / AUTH_PROOF_EXPIRED；403 AUTH_ACCOUNT_UNAVAILABLE；409 AUTH_ACCOUNT_CHANGED / AUTH_GOOGLE_ALREADY_LINKED / AUTH_APPLE_ALREADY_LINKED |
| POST | /api/auth/welcome/google/start | 返回 `clientId` 与一次性 nonce（缓存 600 秒） | 无 | 503 AUTH_GOOGLE_UNAVAILABLE |
| POST | /api/auth/welcome/google | 校验 Google ID token，返回会话或 ticket | 无 | 401 AUTH_PROOF_EXPIRED / AUTH_GOOGLE_INVALID；409 AUTH_GOOGLE_ALREADY_LINKED；403 AUTH_ACCOUNT_UNAVAILABLE |
| POST | /api/auth/welcome/apple/start | 签发 Apple nonce（缓存 600 秒）；缺 `APPLE_AUTH_CLIENT_ID` 时不可用 | 无 | 503 AUTH_APPLE_UNAVAILABLE |
| POST | /api/auth/welcome/apple | iOS 原生 Apple：校验 identity token，返回会话或 ticket（`confirm-apple` / `profile`） | 无（nonce） | 422 AUTH_FIELDS_INVALID / AUTH_EMAIL_REQUIRED；401 AUTH_PROOF_EXPIRED / AUTH_APPLE_INVALID；403 AUTH_ACCOUNT_UNAVAILABLE；503 AUTH_APPLE_UNAVAILABLE |
| POST | /api/auth/welcome/browser/start | App 系统浏览器 OAuth 开始（Google 双端、Apple 安卓），10 分钟事务 | 无 | 422 AUTH_FIELDS_INVALID；503 AUTH_GOOGLE_UNAVAILABLE / AUTH_APPLE_UNAVAILABLE |
| GET/POST | /api/auth/welcome/browser/callback | 供应商回调，签 60 秒一次性码并 303 回 `club.le3eb.mobile://oauth` | state | 400 AUTH_FIELDS_INVALID；401 AUTH_PROOF_EXPIRED |
| POST | /api/auth/welcome/browser/result | App 用 state + code + verifier 换结果（原子消费） | 一次性码 | 422 AUTH_FIELDS_INVALID；401 AUTH_PROOF_EXPIRED / AUTH_PROVIDER_FAILED；409 AUTH_GOOGLE_ALREADY_LINKED |
| POST | /api/auth/welcome/avatar | 原始图片体上传注册头像 | `Bearer <ticket>`（kind=profile） | 401 AUTH_PROOF_EXPIRED；422 AUTH_AVATAR_INVALID |
| POST | /api/auth/welcome/complete | 提交资料、落区、建用户与钱包，201 返回会话 | `Bearer <ticket>` | 422 AUTH_PROFILE_INVALID / AUTH_AVATAR_REQUIRED；409 AUTH_ACCOUNT_CHANGED；401 AUTH_PROOF_EXPIRED |
| POST | /api/auth/login | 邮箱 + 密码登录 | 无 | 401 AUTH_INVALID_CREDENTIALS（带 `remainingAttempts`）；429 AUTH_LOGIN_RATE_LIMITED（`Retry-After`）；403 DEVICE_BANNED / AUTH_ACCOUNT_UNAVAILABLE |
| POST | /api/auth/password/reset | 码 + 新密码重置 | 无 | 422 AUTH_PASSWORD_WEAK / AUTH_PASSWORD_MISMATCH；401 AUTH_EMAIL_CODE_INVALID |
| POST | /api/auth/password/set | 无密码账号首次设置，返回新会话 | access token | 409 AUTH_PASSWORD_ALREADY_SET；422 WEAK / MISMATCH；403 AUTH_ACCOUNT_UNAVAILABLE |
| POST | /api/auth/password/change | 校验当前密码后修改，返回新会话 | access token | 409 AUTH_PASSWORD_NOT_SET；401 AUTH_CURRENT_PASSWORD_INVALID；429 AUTH_LOGIN_RATE_LIMITED；422 AUTH_PASSWORD_UNCHANGED |
| POST | /api/auth/refresh | 轮换 refresh token，签新 access。请求体有 `refreshToken` 用请求体（App）；否则读 Cookie `le3eb_rt`（网页），此时 `Origin` 必须是本站或 `CORS_ALLOWLIST` 里的来源，缺失或不符返回 403 且不消耗令牌。被拒时应答不改动 Cookie | 无 | 401 AUTH_REFRESH_INVALID / AUTH_USER_NOT_FOUND；403 AUTH_REFRESH_ORIGIN_REJECTED |
| POST | /api/auth/logout | 撤销当前 access jti、legacy session、refresh（请求体里的，以及 Cookie `le3eb_rt` 里的）。Cookie 的撤销在 access token 校验之前执行，应答不改动 Cookie，access token 已过期（签名仍有效）时也生效；只有 Cookie 里的 refresh token 与该 access token 属于同一账号才撤销，避免停留在旧账号的标签页把别的标签页新登录的会话登出 | access token | 401 AUTH_UNAUTHORIZED |
| GET | /api/auth/session | 返回 `toPublicUser`（含 `hasPassword`） | access token | 404 AUTH_USER_NOT_FOUND |
| POST | /api/auth/register | 旧版密码注册；**生产返回 410 AUTH_USE_WELCOME** | 无 | 409 AUTH_EMAIL_EXISTS |
| POST | /api/auth/email-code/login | 旧版验证码登录；生产中邮箱不存在时 410 AUTH_USE_WELCOME | 无 | 401 AUTH_EMAIL_CODE_INVALID；403 AUTH_ACCOUNT_UNAVAILABLE |

`/api/auth/welcome/*` 未捕获异常统一 503 `AUTH_UNAVAILABLE`，且全部 `Cache-Control: no-store`（`/welcome/browser/*` 另加 `Referrer-Policy: no-referrer`）。Google / Apple 身份结果共用 `welcomeAuth.ts` 内的 `identityResult`：已绑 subject 直接登录（Google 还要求邮箱一致，否则 409）；无邮箱 422 `AUTH_EMAIL_REQUIRED`；同邮箱已有账号发 `confirm-<provider>` ticket；Apple 新邮箱直接发 `profile` ticket。冻结 / 风控暂扣 / 注销中的账号登录成功时不发正常会话，而是返回 `{ kind: 'deletion', cancellationToken, executeAfter }` 或 `{ kind: 'deletion-request', deletionToken, accountStatus }`（10 分钟有效的 scoped JWT）。

## 数据结构

- **业务数据仍存 JSON state**：用户类型在 `backend/domain/types.ts`，auth 相关字段 `email`、`passwordHash`（argon2id；旧 scrypt `salt:digest` 兼容并在登录时重哈希）、`password`（旧明文字段，`backend/state/jsonState.ts:normalizeUserPassword` 迁移后删除）、`passwordUpdatedAt`、`tokenEpoch`、`authVersion`、`googleSubject`、`appleSubject`（a8062f7 新增，可选，不升 schemaVersion）、`emailVerifiedAt`、`deviceId`、`lastLoginAt`、`country`、`nationality`、`birthDate`、`gender`、`region` / `regionDecision`；legacy 会话在 state `sessions` 字典。
- **Redis / 缓存键**（`backend/cache/redis.ts:getCache`）：`rt:<refreshToken>`、`revoked:<jti>`、`auth:pwfail:{login|change}:<id>`、`welcome:proof:<ticket>`（及 `:avatar`）、`welcome:google:<nonce>`、`welcome:apple:<nonce>`、`welcome:browser:<state>`（及 `:callback`）。
- **验证码**：进程内存 `InMemoryVerificationCodeStore`（键 `purpose:email`，存 salted SHA-256）。
- **shared**：`shared/contracts.ts`（`AuthUser`、`AuthSession`、`WelcomeResult` 含 `confirm-apple`、`DeletionLogin`、`DeletionRequestLogin`、`LoginResult`、`RegistrationProfile`，网页与 App 共用）、`shared/browserAuth.ts`（`MOBILE_AUTH_REDIRECT`、`browserAuthExchange`）、`shared/passwordPolicy.ts`（`isStrongPassword` 校验 8–20 位且含字母和数字；`PASSWORD_MIN_LENGTH=8`、`PASSWORD_MAX_LENGTH=20`；`PASSWORD_LEGACY_MAX_LENGTH=128` 是输入框和请求体能接受的最长密码，用于旧的长密码登录和填写当前密码）、`shared/registration.ts`（`isAdultBirthDate`、`isValidNickname`、`REGISTRATION_AVATAR_LIMIT`、`DEFAULT_REGISTRATION_AVATAR`）、`shared/schemas.ts`（各 Body schema）、`shared/regions.ts`（`countryCodes`、`RegistrationCountrySchema` 允许 `ZZ`、`RegionSignalsSchema`）。
- **Prisma**（为迁移 Postgres 准备，业务尚未切换）：`prisma/schema.prisma` 的 `model User`（上述字段，`email`、`googleSubject`、`appleSubject` 唯一）、`model Session`；迁移目录 `prisma/migrations/20261212123000_password_auth_user_fields`、`20261212053000_regions_and_account_deletion`、`20261212133000_apple_subject`（已在 main）。

## 关键流程与规则在代码里的位置

| 规则 | 位置 |
| --- | --- |
| 发码 TTL 300 秒、冷却 60 秒、最多 5 次尝试、一次性 | `backend/auth/emailCode.ts`：`EMAIL_CODE_*` 常量、`InMemoryVerificationCodeStore.redeem`、`InMemoryAuthRateLimiter.checkEmailCodeSend` |
| 邮件投递（Resend，缺配置时生产报错、开发写日志） | `backend/auth/emailCode.ts:deliverEmailCode`、`ConsoleMailSender` |
| 邮件三语文案 | `backend/auth/emailCopy.ts:verificationEmail` |
| 重置码防枚举（不可用账号也返回 200） | `backend/routes/auth.ts` 的 `/api/auth/email-code/send` 分支 |
| 密码哈希 / 校验 / 重哈希 | `backend/auth/password.ts:hashPassword`、`verifyPassword` |
| 失败锁定（默认 5 次 / 900 秒） | `backend/auth/passwordLoginLimit.ts:recordPasswordFailure`、`checkPasswordLockout` |
| 改密后全端下线 | `backend/routes/auth.ts:revokeAllUserSessions`（`tokenEpoch++`、清 legacy、撤当前 jti、清失败计数） |
| 发会话 / 受限会话 | `backend/routes/auth.ts:issueSessionForUser` |
| JWT 签发校验、refresh 轮换、注销用 scoped token | `backend/auth/tokens.ts` |
| 请求鉴权（JWT 优先，回退 legacy session；校验 authVersion / epoch / deletion / accountStatus） | `backend/server.ts:authMiddleware` |
| Google ID token 校验（RS256、aud、iss、nonce、`email_verified`；gmail 或有 `hd` 视为权威邮箱） | `backend/auth/googleIdentity.ts:verifyGoogleIdentity` |
| 同邮箱关联、Google / Apple 冲突 | `backend/routes/welcomeAuth.ts` 的 `/welcome/email`（`googleTicket` / `appleTicket` 分支）与 `identityResult` |
| Apple identity token 校验（JWKS 缓存 1 小时、RS256、iss、aud、nonce；带邮箱时要求 `email_verified`） | `backend/auth/appleIdentity.ts:verifyAppleIdentity` |
| App 系统浏览器 OAuth（Google PKCE、Apple `form_post`、一次性码） | `backend/routes/browserIdentity.ts:registerBrowserIdentity` |
| 注册资料校验（18 岁、昵称、性别确认、国家必填） | `backend/routes/welcomeAuth.ts` 的 `profile` schema |
| 注册落区 / 登录只观察不迁区 | `backend/domain/regions.ts:registrationOriginCountry`、`placeAtRegistration`、`observeAtLogin` |
| 注册头像存储 | `backend/routes/uploads.ts:storeRegistrationAvatar`、`backend/storage/avatarUpload.ts:imageMime` |
| 设备封禁拦截 | `backend/routes/ops.ts:isDeviceBanned` |

## 配置与环境变量

| 变量 | 用途 |
| --- | --- |
| `JWT_SECRET` | 签名密钥；生产必须 ≥64 位（`backend/config/env.ts`） |
| `JWT_ACCESS_TTL_SEC` / `JWT_REFRESH_TTL_SEC` | access / refresh 有效期（默认 900 / 2592000） |
| `REDIS_URL` | refresh、撤销、失败计数、welcome ticket 缓存；生产要求 |
| `RESEND_API_KEY` / `AUTH_EMAIL_FROM` | 验证码邮件发送；生产缺失则 503 |
| `GOOGLE_AUTH_CLIENT_ID` | Google Web 客户端；缺失时 Google 返回 503 |
| `GOOGLE_AUTH_CLIENT_SECRET` / `GOOGLE_AUTH_REDIRECT_URI` | App 系统浏览器 Google 登录（secret 只在服务器；回调须 HTTPS） |
| `APPLE_AUTH_CLIENT_ID` | iOS 原生 Apple 登录 audience（bundle ID）；缺失时 Apple 返回 503 |
| `APPLE_AUTH_SERVICE_ID` / `APPLE_AUTH_REDIRECT_URI` | 安卓浏览器 Apple 登录（Services ID、HTTPS form_post 回调） |
| `PASSWORD_LOGIN_MAX_ATTEMPTS` / `PASSWORD_LOGIN_LOCKOUT_SEC` | 锁定次数（1–50）与时长（5–86400 秒） |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | 首位管理员引导账号 |
| `NODE_ENV` | `production` 时关闭旧注册入口、邮件不回退日志 |

密钥只放 Railway 环境变量，不进仓库。

## 测试

- 单元：`tests/unit/password-auth.spec.ts`、`tests/unit/google-identity.spec.ts`、`tests/unit/welcome-google-regions.spec.ts`、`tests/unit/account-deletion-tokens.spec.ts`、`tests/unit/apple-identity.spec.ts`、`tests/unit/apple-account.spec.ts`、`tests/unit/google-account.spec.ts`、`tests/unit/browser-identity.spec.ts`
- 集成：`tests/integration/password-auth.spec.ts`、`tests/integration/welcome-auth.spec.ts`、`tests/integration/confirm-google.spec.ts`、`tests/integration/admin-authorization.spec.ts`、`tests/integration/apple-auth.spec.ts`、`tests/integration/google-browser-auth.spec.ts`
- e2e：`tests/e2e/welcome-auth.spec.ts`、`tests/e2e/password-auth.spec.ts`、`tests/e2e/login-methods.spec.ts`（本地密钥签 Google ID token，`LOGIN_METHODS_SCREENSHOTS=dir` 存 en / ar 截图）
- 截图证据：`docs/testing/password/screenshots/`（登录 / 重置 / 设置 / 修改密码三语）
- 密码长度兼容：`tests/integration/password-auth.spec.ts`「keeps existing passwords longer than 20 characters working…」（旧长密码能登录；改成 21 位返回 422 `AUTH_PASSWORD_WEAK`，20 位通过）
- 界面简化截图：`docs/testing/ui-simplify/`（第 01–03 条，三语改前/改后）

## 相关 PR 与设计文档

- [欢迎页与免密注册计划及验收记录](../../superpowers/plans/2026-11-22-welcome-auth.md)
- [Card 8 前端设计](../../superpowers/specs/2026-11-12-card8-original-frontend-design.md)
- [用户分区设计](../../superpowers/specs/2026-12-11-user-regions-design.md) · [user-regions.md](../../user-regions.md)
- [账号注销设计](../../superpowers/specs/2026-12-11-account-deletion-design.md)
- [LAUNCH.md](../../LAUNCH.md)（环境变量表、Resend / Google 上线清单） · [STAGING.md](../../STAGING.md)
- `backend/auth/README.md`（模块边界说明，部分内容已过时：现已接 Resend，不再只是控制台输出）
- PR #44（App 第一阶段：Apple 登录、浏览器 OAuth、`appleSubject`，已合入 main a8062f7）：见 [App 技术文档](../mobile-app/tech.md)、[App 第一阶段计划](../../superpowers/plans/2026-12-11-mobile-phase-1.md)
- 其他相关 PR 编号：待确认
- 相关板块：[用户分区](../regions/tech.md) · [账号注销](../account-deletion/tech.md) · [个人资料](../profile/tech.md) · [多语言与 RTL](../i18n/tech.md) · [法务与政策页](../legal/tech.md) · [后台管理](../admin/tech.md) · [数据存储](../data-storage/tech.md)

## 已知限制 / 待确认

- Apple 登录：后端路由（`/welcome/apple*`、`/welcome/browser/*`）与 App 端入口已在 main；网页欢迎页无 Apple 按钮，网页是否要接待确认。真实 Apple / Google 登录未在真机验证；iOS 原生需 Apple 开发者账号。
- 线上 `JWT_ACCESS_TTL_SEC` 实际取值待确认。
- refresh token 一次性轮换，读取和删除是一步原子操作（`ICache.take`：内存实现同步读删，Redis 用脚本一次完成），并发请求只有一个成功。后端没有重放检测，也没有并发宽限：两个标签页若同时用同一个 Cookie 刷新，后到的会得到 401，靠前端的锁和「等别的标签页的新令牌」兜底。App 若在网络超时后用同一个 refresh token 重试，而第一次请求其实已被服务器处理，第二次会得到 401 并需要重新登录；这在改动前也是如此（那时偶尔会两次都成功）。
- 页面脚本虽然读不到 refresh token，但只要页面开着，脚本仍能调用 `/api/auth/refresh` 换新的 access token；httpOnly Cookie 防的是令牌被带走后长期使用，不防页面内的脚本注入。
- 改用 Cookie 之前签发给网页、从未被保存的 refresh token 仍留在缓存里直到 30 天过期或账号 `tokenEpoch` 变化；它们没有被任何客户端持有。
- 网页端登出只撤销本浏览器的 refresh token，不影响同账号在其他设备的会话；改密码、冻结、申请注销会让该账号所有 refresh token 失效。
- 验证码存在进程内存：重启丢失、多实例不共享；`checkLoginAttempt` 为空实现（验证码登录不限流，只靠单码 5 次上限）。
- 发码接口接受 `register` 用途，但兑换时只认 `login` / `reset_password`，`register` 码实际无法使用，待确认是否清理。
- Google 校验依赖 `googleIdentity.ts` 的 RS256 公钥缓存；同邮箱关联线上未逐项复现（见计划文档验收记录）。
- `LinkedAccountsPage` 的绑定 / 解绑为旧展示层演示，未接后端，是否下线待确认。
- 登录成功时会话签发与 legacy session 双写，legacy 机制何时移除待确认。

## PR #53 受限会话复验

普通 JWT 和旧版会话每次请求按实时账号状态鉴权。冻结或风控暂挂均返回 401，包括未轮换版本的旧快照。后台切换状态时递增 `authVersion` 并清除用户旧版会话，解限后需重新登录。刷新校验状态和版本。仅编辑模块封禁不触发全局失效。注销和撤销仍使用各自专用凭证，见[隔离回归](../../testing/asset-ledger/reconciliation.md)。
