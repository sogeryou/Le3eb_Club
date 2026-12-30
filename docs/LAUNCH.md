# Le3eb 上线配置与待审清单

这是代码准备记录，不是部署授权或上线通过证明。本分支基于 origin/main；只改代码和文档，不修改 Railway、Cloudflare、Resend 或 Google 线上配置。本文不含变量值、凭证或真实用户数据。Postgres 镜像/就绪改动已在 main，本基线业务存储仍是 JSON；本卡不切换数据源。

## 主人必须提供和审定

- 已定：运营主体 Laeeb，联系/隐私请求邮箱 support@le3eb.club（`client/views/legalCopy.ts` 常量）。生效日期 = 正式上线当天：构建时设置 `VITE_LEGAL_EFFECTIVE_DATE=YYYY-MM-DD`（Docker 构建参数，Railway 需在构建阶段可见）；未设置或格式不合法时页面显示各语言的「正式上线之日起生效」，不会写死日期。
- 已定：适用新加坡法律及新加坡法院，保留当地强制消费者权利与依法向其他有权法院请求救济的权利；Laeeb 是可替换显示名称，不表示已在新加坡注册。仍需核对目标市场、真实主体身份和 support@le3eb.club 实际可收信。
- 正式网站域名与 HTTPS origin、域名所有权/Google Search Console 权限、Google Cloud 项目与 Web OAuth 客户端、外部发布/品牌验证计划。
- Cloudflare 账号与已存在桶、该桶所有公开域名/r2.dev 状态、区域/司法管辖 endpoint、访问权限、备份保留/删除/恢复责任人。提供配置名称与权限说明即可；凭证由主人在部署平台安全配置，不发送给 agent。
- Resend 账号、已有发件域/子域、发件邮箱、DNS 管理权限及控制台实际生成的验证记录；邮件投递与投诉处理责任人。
- 法律正文仅 en/ar/tr：`client/views/legalCopy.ts`，不修改 PR #45 负责的全局语言。土语标题统一 `Hizmet Şartları`。正式生产构建不渲染草稿横幅，开发预览可保留提示；隐藏横幅不代表法律/Google 审批通过。
- 主人已确认：赔偿上限为索赔前一个月消费与 US$100 的较高者；平台过失致死亡/人伤、欺诈/欺诈性失实陈述和其他依法不可限责事项排除在免责/上限外；当地强制性消费者权利不受影响。账号资料注销后30天内删除，安全/反欺诈记录1年，交易/财务记录5年，法定延长只限必要记录。仍须上线前人工法律审阅其有效性、起算点和实际执行能力。
- 注销规则：7天冷静期；进行中/未结算订单、待处理支付/提现及冻结资金阻止完成；封禁/风控账号可走相同身份核验和申请流程，不因此解除原限制；注销生效时剩余已购/赠送金币及未提现钻石作废，保留法定退款/救济权利；本人发过的帖子、评论、评价及已发聊天消息正文均被移除，聊天对方看到删除提示。当前设置注销尚不可用，真实可用途径为注册邮箱申请；#46 合入且验证后才可将页面改成设置入口已开放，不能提前宣称自助注销/自动删除已实现。
- 改区规则：清空赠送金币及未提现钻石，保留已购金币；钻石需先结算或明确放弃，未结订单/待提现阻止执行。#47 未合入，本卡仅同步已确认政策，不实现或执行改区/余额处理。

- CODEOWNERS 主人审核：本卡涉及头像读取权限、Google 关联拒绝边界和后端快照调度；没有改变 JSON/快照格式，也没有绕过保护。Google 更换邮箱但 subject 不变的情况现在返回冲突，需主人确认预期并设计支持流程。

## 代码观察到的数据处理（不是线上事实声明）

| 范围 | 代码依据及待核对事项 |
| --- | --- |
| 账号与登录 | `backend/routes/welcomeAuth.ts`、`auth.ts`：邮箱、密码哈希（旧账号）、Google subject、验证码/一次性挑战、会话与刷新令牌。Google token 由 `auth/googleIdentity.ts` 校验，邮箱确认后关联已有账号。 |
| 资料与设备 | `shared/registration.ts`、`domain/types.ts`：昵称、国家、生日、性别、头像、设备标识；注册成年校验。资料可公开的字段按各 API 核对。 |
| 交易与互动 | `domain/types.ts`、`routes/business.ts`、`community.ts`、`conversations.ts`：订单、虚拟余额/流水、服务资料、动态/评论/关系、私信、举报/反馈、争议材料及管理操作。不是仅登录数据。 |
| 存储与缓存 | `state/jsonState.ts`、`state/snapshots.ts`：JSON、卷内每日快照；`cache/redis.ts`：可选 Redis（生产要求）。头像可能本地或 S3。新备份只含完成的 JSON 快照，不含头像文件。 |
| 第三方和可观测 | `auth/emailCode.ts`：Resend 邮件；`storage/objectStore.ts`：S3 兼容存储；`server.ts`、`logging/logger.ts`：可选 Sentry、日志和 HTTP 指标。开发环境可能记录验证码，生产缺发件配置会拒绝发送。需核对生产日志字段/访问/留存。 |
| 浏览器 | `i18n/I18nProvider.tsx`、`app/useAppState.ts`、`services/businessApi.ts`：本地语言、登录会话/设备状态；Google SDK。需主人核对本地存储、第三方脚本及适用同意要求。 |

注销功能由独立 PR #46 交付；当前不能宣称设置内注销或自动删除已可用。已确认法律/留存政策不等于已完成实际删除与外部副本清理。真实处理地点、跨境保障、供应商实践仍须人工核对。法律页独立三语字典，阿语 RTL、英土 LTR，不改全局翻译键。

## 全部生产运行环境变量：仅名称与用途

来源：`backend/config/env.ts`，加上后端直接读取的变量；`.env.example` 是本地示例，不会被服务器自动加载。下面不记录值或凭证。

| 名称 | 用途 |
| --- | --- |
| NODE_ENV | 运行模式与生产安全检查 |
| PORT | HTTP 监听端口 |
| LOG_LEVEL | 服务日志级别 |
| CONTENT_WORDLIST_PATH | 三语内容词表 JSON 文件路径（文件不进仓库）。配置后即启用过滤；生产环境下文件缺失或格式错误会启动失败并说明原因，未配置则不过滤并打警告。见 `docs/content-wordlist.md` |
| CORS_ALLOWLIST | 应用 API 允许的网页来源 |
| SERVE_CLIENT | 是否提供 Web 客户端 |
| RATE_LIMIT_PER_MINUTE | IP 请求速率限制 |
| JWT_SECRET | 会话签名密钥；生产强制强度检查 |
| JWT_ACCESS_TTL_SEC | 访问令牌有效期 |
| JWT_REFRESH_TTL_SEC | 刷新令牌有效期 |
| ADMIN_EMAIL | 首位管理员引导邮箱；生产启动必需 |
| ADMIN_PASSWORD | 首位管理员引导密码；生产启动必需 |
| ALLOW_DEMO_SEED | 演示数据开关；生产拒绝开启 |
| RESEND_API_KEY | 邮箱验证码发送认证 |
| AUTH_EMAIL_FROM | 已验证域下的发件地址 |
| GOOGLE_AUTH_CLIENT_ID | Google Web 登录客户端标识 |
| STORAGE_BACKEND | 存储选择；本 main 基线业务仍使用 JSON |
| STORAGE_DATA_DIR | JSON 数据目录；必须与持久卷挂载一致 |
| STORAGE_SNAPSHOT_KEEP | 卷内完成快照保留数量 |
| DATABASE_URL | 本基线就绪探测/数据库配置；不表示业务已切换 Postgres |
| REDIS_URL | 生产会话撤销、刷新、挑战与结算锁缓存 |
| S3_ENDPOINT | S3 兼容 API endpoint，含协议，不含桶/对象路径 |
| S3_REGION | S3 签名区域；R2 使用 auto |
| S3_BUCKET | 头像与可选私有快照备份使用的同一桶 |
| S3_ACCESS_KEY_ID | 桶 API 访问身份 |
| S3_SECRET_ACCESS_KEY | 桶 API 认证密钥 |
| S3_FORCE_PATH_STYLE | 路径式桶地址开关；明确按布尔文本解析 |
| S3_PUBLIC_BASE_URL | 可选头像公开对象基址；只适用头像桶公开模式，备份开启时禁止 |
| S3_BUCKET_VISIBILITY | 新增：桶访问方式确认，未确认时禁止私有头像代理/备份 |
| STORAGE_BACKUP_ENABLED | 新增：完成快照向桶同步开关，默认关闭 |
| STORAGE_BACKUP_PREFIX | 新增：独立备份键前缀，仅允许 backups/ 下安全路径段 |
| PAYMENT_PROVIDER | 支付验证提供者；真实 App Store/Play 验证尚未实现 |
| SANDBOX_SECRET | 沙盒支付验证秘密；生产拒绝沙盒支付 |
| PAYMENT_WEBHOOK_SECRET | 支付回调认证 |
| MONEY_POLICY_JSON | 严格货币策略覆盖配置；修改须主人审阅 |
| SETTLEMENT_CRON_DISABLED | 定期结算关闭开关 |
| SETTLEMENT_TZ | 结算时区 |
| SETTLEMENT_WEEKDAY | 结算星期 |
| SETTLEMENT_HOUR | 结算小时 |
| SETTLEMENT_MINUTE | 结算分钟 |
| STAGING_MODE | 内部测试站访问门禁 |
| STAGING_ACCESS_PASSWORD | 测试站访问密码，生产门禁有独立强度校验 |
| SENTRY_DSN | 可选错误报告目的地 |

`DISABLE_HMR`、`VITE_CACHE_DIR`、`CI`、`E2E_BASE_URL` 和测试种子/测试开关仅用于开发、构建或测试，不是生产业务配置；不要把本地种子开关带入生产。不要合并本卡之外的 Postgres 变量文档而声称已验证。

## R2 头像和私有备份

[Cloudflare AWS SDK v3 官方说明](https://developers.cloudflare.com/r2/examples/aws/aws-sdk-js-v3/)给出账号 S3 endpoint 和 auto 区域；[本地 S3 开发说明](https://developers.cloudflare.com/r2/local-development/)也说明路径式寻址。本应用使用 Node AWS SDK，路径式开启时请求路径由 SDK 拼成桶加键，endpoint 不附带桶。具有司法管辖约束的账号须主人采用该桶对应的官方 endpoint，不能猜测地点。

- R2 设置：S3_ENDPOINT 指向该账号的 HTTPS S3 API，S3_REGION 为 auto，S3_FORCE_PATH_STYLE 为 true，配好同一桶和完整访问凭证。S3 API endpoint 用于签名操作，不能当成公开图片基址。生产资料缺配置时拒绝上传，不回退到开发上传。
- 推荐同桶私有模式：S3_BUCKET_VISIBILITY 明确为 private，省略 S3_PUBLIC_BASE_URL。头像响应 URL 是应用同源 `/api/uploads/avatar/uploads/<userId>/avatars/<random>.<ext>`。注册和设置沿用现有上传 UI/API。只有键符合严格头像格式且恰好是该用户当前资料头像才能 GET，待注册、旧头像、他人任意对象及备份键不能通过此路由读取。应用服务器以 S3 认证读取头像，桶不公开。
- 兼容旧头像公开模式：S3_PUBLIC_BASE_URL 为 HTTPS 对象根基址（不要含桶重复层或已有键）；注册及设置提交返回基址加 `uploads/.../avatars/...`。设置上传仍是短期签名 PUT，然后认证 commit 校验大小、MIME 和文件头；注册由服务器 PUT。这个模式下必须关闭备份。
- [Cloudflare 公共桶文档](https://developers.cloudflare.com/r2/buckets/public-buckets/)明确自定义域和 r2.dev 都能暴露桶内容，且可独立开启。prefix、随机文件名和 CORS 不是私有性控制。不得把快照同步到现有整桶公开的头像桶；本卡不会关闭现有域名或迁移已有 URL。
- 备份开启必须同时满足：主人在 Cloudflare 检查并关闭**全部**桶自定义公共域、r2.dev、公开 Worker/代理/桶策略；确认匿名读取备份失败后声明 private；移除 S3_PUBLIC_BASE_URL；配置完整 S3；选择 backups/ 下的环境独立前缀。本应用拒绝 unknown/public 或任何 S3_PUBLIC_BASE_URL 与备份组合，在监听端口前失败。私有声明不是对远端状态的自动证明，不能用它绕过平台检查；S3 API 无法枚举所有 R2 公共域/Worker。
- 当前从公开头像 URL 切换到私有桶会影响已有头像 URL。主人须先盘点并批准资料 URL 迁移/缓存处理，或继续保持备份关闭；本 PR 不擅自迁移线上数据。

### CORS 与访问权限

依据 [R2 CORS 官方说明](https://developers.cloudflare.com/r2/buckets/cors/)，设置头像上传是浏览器跨源签名 PUT；生产 CSP 仅添加配置的 HTTPS S3 endpoint 精确 origin（非路径式时也加入明确桶主机），不开放通配符。R2 必须填写 endpoint：桶 CORS 只允许正式站精确 origin、PUT、Content-Type 和 If-None-Match；如读取 ETag 则显式暴露 ETag，按实际签名头验证预检。开发 localhost origin 仅留在隔离开发桶。注册头像和备份是服务端请求，无须浏览器 CORS。应用头像读取同源，不需要桶匿名 GET 或公共域。CORS 不会授权未经认证的人访问私有对象，也不能保护已公开桶。凭证仅部署服务器持有，最小权限只限所用桶必要的读写操作，不提供给前端。

### 快照投递、失败与恢复

仍复用服务启动及每小时的每日快照检查，不改 `storage.json` 或快照内容/格式。开关默认关时不创建备份客户端、不访问网络，不影响原有快照/启动。开启后扫描 `<数据目录>/snapshots` 的完成文件，忽略临时文件/目录/符号链接，先验证 JSON；键为独立前缀、原日期和内容 SHA-256 摘要。依照 [R2 S3 API 条件写说明](https://developers.cloudflare.com/r2/api/s3/api/)，PUT 带 If-None-Match，已存在视为完成：重复运行和进程重启不会覆盖副本；同日期不同内容使用不同摘要键。只通过带认证的 S3 API 下载恢复，应用没有备份下载/列表或签名 GET 路由。

AWS 客户端每个请求最多尝试三次、连接与请求有超时；投递串行、不重叠，失败只记计数，下个小时重试，不阻断本地业务或修改快照。远端不自动删除，因此主人须批准保留/删除策略并监控 `storage_backup_result` 的 failed 数量及 `storage_backup_failed`。长时间失败超过本地保留窗口会丢失待投递快照，告警/人工处理不能省略。此机制不备份头像、Redis 或未完成写入；不是完整灾难恢复方案，也不能承诺备份时效。

恢复由主人维护窗口执行：认证下载所选副本至受限目录，核对键中摘要、解析 JSON，使用 `RUNBOOK.md` 的隔离恢复演练；正式恢复先停服务再替换 `storage.json`，另行恢复头像，禁止在线覆盖。恢复不会通过公开头像路由取回备份。

## Resend 发件域与 DNS（仅主人线上操作）

[Resend 域验证说明](https://resend.com/docs/add-a-domain)要求使用自有已验证发件域。主人确定已有域或子域和发件地址，在 Resend 控制台核对生成的记录后由 DNS 管理者操作；本卡未新建域或服务，也不提供猜测的 DNS 值。

| 记录用途 | 主人需核对的 DNS 项 |
| --- | --- |
| DKIM | 控制台提供的主机名、TXT 或 CNAME 类型及完整验证内容，按实际区域/账号生成项逐字配置 |
| SPF / Return-Path | 控制台给出的 Return-Path 子域、TXT SPF 与 MX，或提供的 CNAME；名称、优先级、目标均以控制台为准，避免创建重复 SPF 或改坏已有收件 MX |
| DMARC | 对应域的 `_dmarc` TXT，主人批准报告邮箱及策略；先核对所有发件来源通过认证后按运营计划逐步收紧 |

[Resend DMARC 指南](https://resend.com/docs/dashboard/domains/dmarc)说明先确认 SPF/DKIM，再监控并逐步收紧。DNS 记录含验证材料，只由主人通过平台安全处理，不写入仓库；CNAME 若由 Cloudflare 管理须 DNS only，避免代理阻止验证。发件地址必须属于已验证域，生产安全设置 RESEND_API_KEY 和 AUTH_EMAIL_FROM。实际收件、SPF/DKIM/DMARC 结果、冷却/验证码过期与注册完整流程均需真实邮箱验收；本地 mock 或模拟投递不代表送达。

## Google OAuth 和公开页面

Google [OAuth 2.0 政策](https://developers.google.com/identity/protocols/oauth2/policies)适用于仅认证的 OpenID Connect；[用户数据政策](https://developers.google.com/terms/api-services-user-data-policy)要求准确披露数据访问、用途、存储与共享，公开政策并只请求必要权限。主人须对实际启用流程完成这项审阅，不能把模板视为已经合规。

依据 [Google 品牌验证](https://developers.google.com/identity/protocols/oauth2/production-readiness/brand-verification)与[OAuth Branding](https://support.google.com/cloud/answer/15549049)，生产主页和隐私政策须公开可访问，页面信息必须准确，并在 consent screen 设置隐私与条款 URL，核对授权域和所有权。主人在正式域下批准文本后填写 `/privacy`、`/terms`；只发布模板不等于政策合规或 Google 审核通过。保持内部 staging 门禁，不能为验证政策页面放开整个测试站；正式环境需明确关闭测试门禁并由主人执行。正式首页欢迎入口和邮箱/Google 登录入口已有法律链接，设置菜单也链接相同公开 URL。

Google Web 客户端授权 origin 必须匹配正式 HTTPS origin，项目支持邮箱/品牌、授权域所有权、测试用户及外部发布状态由主人检查。本实现使用 GIS 身份令牌和一次性 nonce，不应凭空添加不存在的重定向回调。用真实授权测试首次同邮箱验证码关联、原账号余额订单保留、再次登录、退出、冻结账号和不同邮箱 subject 冲突；本卡仅 mock 身份与验证码，不触及真实密钥。

## 上线检查清单

- [ ] 主人人工法律审阅 en/ar/tr 正文、新加坡法院/法律、责任上限与不可限责例外、留存和资产规则；正式构建确认无草稿横幅，预览提示不代表发布状态。
- [ ] 正式构建时设置 `VITE_LEGAL_EFFECTIVE_DATE` 为上线当天，并确认 `/privacy`、`/terms` 显示该日期；确认 support@le3eb.club 能收信。
- [ ] 主人审查 CODEOWNERS 涉及权限/资金/存储调度变更；#46 注销和 #47 改区须各自完成组合验收，不把页面政策当成已上线功能。
- [ ] 正式域 HTTPS、健康/就绪、单实例与持久卷挂载、Redis、强会话秘密和管理员配置正确，关闭演示数据/不应启用的定时任务；不把 sandbox 当正式支付。
- [ ] Google 域与品牌验证、正式 origin、公开 `/privacy` 和 `/terms` 直接访问/刷新、三语及阿语 RTL 通过。
- [ ] Resend 域 DNS 验证、真实邮箱收件/认证和完整注册登录通过。
- [ ] 注册与设置上传头像、S3 预检、格式大小限制、刷新/服务重启后头像保留通过。
- [ ] Railway 部署前由主人只核对现有 `S3_FORCE_PATH_STYLE` 字段：必须是精确的小写文本 `true` 或 `false`（R2 使用 `true`），不能是 `1/0`、`TRUE/FALSE` 或空串；这不是 JavaScript 布尔强制转换。该检查未读取线上实值，不导出整组变量或密钥；不符合时由主人另行修正，本卡不改线上配置。
- [ ] #46 合入前保留邮件申请和设置尚不可用说明；合入后复验7天撤销、进行中订单阻止、受限账号同流程、余额作废、本人帖子/评论/评价正文移除及本人聊天正文移除/对方删除提示，再更新入口状态。
- [ ] 上线前核对真实 USDT 提现仍关闭，不能因显示报价或地址输入而对外宣称已开通。
- [ ] 若启用同桶备份，先完成所有公开访问面关闭及现有头像迁移审核；匿名桶 GET、每个旧公开域和应用伪造备份路径都不能读快照；认证恢复演练通过后才启用。
- [ ] 监控快照/备份失败、远端保留与容量/免费额度，明确人为恢复与删除责任；不因本卡自动升级套餐。
- [ ] Claude 与 Antigravity 按 `docs/acceptance/launch.md` 复验页面和截图。

## 本地与真实服务验证的边界

本机没有 Docker，未运行 MinIO。单元/集成使用隔离目录、内存数据、mock Google/验证码、回环 HTTP 私有 S3 mock，浏览器测试运行隔离应用；无真实账号、密钥、邮件或生产数据。真实 R2 权限/CORS/域名、Resend DNS/投递、Google 发布审核、正式域、Railway 持久卷与恢复时效均未验证；上述主人才可执行的上线操作没有发生。

官方资料核对日期：2026-12-11（Asia/Manila）。正式操作前主人应再次核对平台当前说明。

## 提现规则代码核对（未开通）

依据 `backend/routes/finance.ts`：钱包响应 `withdrawalsEnabled: false`，`POST /api/wallet/withdraw-requests` 固定503 `WITHDRAWAL_WORKFLOW_UNAVAILABLE`。`client/app/useAppState.ts` 仅组装 `USDT_TRC20:` 地址文本，不是链上支付实现；不表示已支持真实 USDT/TRON 提现。

`backend/policy/moneyConfig.ts` / `money.ts` 当前默认报价为150钻石/USD、最低USD20（3000钻石）、USD0.02步长（3钻石）、平台费率0、报价上限250000钻石（仍须满足步长）；`MONEY_POLICY_JSON` 可覆盖，不能把默认值当成未经核对的生产配置。`computeWithdraw` 明确仅报价，`chainFeePending: true`，真实网络费用、地址/链路验证和提现流程未实现。法律页只说明当前不可提现及将来如开放时需展示适用规则，不承诺固定到账、零链费或稳定币兑换。

## 注册落区和隔离验证边界

#47 合入后的合同是注册时即有账号区；测试账号仅按已填国家/国籍回填，无法可靠确定的进入复核，不能据语言选择改区。这里只记录启动兼容与隔离演练（临时副本、合成测试账号和沙盒余额），本 PR 不运行任何真实回填、数据迁移或余额作废。

#46 / #47 目前各在独立 PR：合入前须对齐受控账号同流程申请与资产分桶合同；核对到的 #46 参考版本仍有非ACTIVE账号限制，因此该项列为组合验收依赖，而非本卡已修复实现。历史/外部备份、PG镜像及供应商副本保留也须落实30天/1年/5年政策，不因页面已写明便视作完成。
