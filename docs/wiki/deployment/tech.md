# 部署与运维 · 技术文档

> 状态：已上线代码（Railway staging、CI 四作业含 mobile〔PR #44 已合入 main a8062f7〕、健康/就绪/指标）/ 开发中（正式环境）· 最后核对：main a8062f7（2026-12-12）

## 概览

单个 Node 22 进程（`dist-server/backend/server.js`）同时提供 H5 静态资源、运营后台和 `/api`。Railway 按 `railway.toml` 用 `Dockerfile.staging` 构建，单副本、持久卷挂 `/app/dist-server/backend/data`，部署探针 `/healthz`，`ON_FAILURE` 最多重启 3 次。正式镜像用 `Dockerfile`（非 root 用户、`VOLUME`、内置 `HEALTHCHECK`），目前只在 CI 构建验证。启动时 `loadEnv()`（zod）做生产/测试站门禁，失败即退出。

```mermaid
flowchart LR
  PR[push / PR] --> CI{GitHub Actions CI}
  CI --> B[build: validate→lint→unit→integration→build→e2e]
  CI --> D[docker: Dockerfile + Dockerfile.staging]
  CI --> P[postgres: migrate deploy + PG 测试]
  CI --> M[mobile: typecheck/lint/test]
  main --> RW[Railway staging: Dockerfile.staging, 1 副本, 卷] --> H[/healthz/]
```

## 前端

- 构建：`vite build`，产物 `client/dist`，镜像内复制为 `./dist` 由 Express 静态托管（`backend/server.ts` 生产分支 `express.static` + `*` 回落 `index.html`）。
- 构建参数 `VITE_LEGAL_EFFECTIVE_DATE`（`Dockerfile` ARG）：法律页生效日期，空值显示「上线之日起生效」。
- 测试站门禁页由 `backend/middleware/stagingAccess.ts` 提供（Cookie 会话，`/healthz` 豁免）。

## 后端接口

| 方法 | 路径 | 作用 | 鉴权 | 主要错误码 |
| --- | --- | --- | --- | --- |
| GET | `/healthz` | 存活：`{ ok, t }` | 公开（测试站也豁免） | — |
| GET | `/ready` | 就绪：并行探测 Redis、对象存储（`s3: null` 未配置 / `false` 不可用）、Postgres（配置了才要求），返回 `storage: "json"`；每项最长 3 秒 | 公开；测试站需门禁 Cookie | 503（含关停中 `shuttingDown`） |
| GET | `/metrics` | Prometheus 指标 | `Authorization: Bearer <METRICS_TOKEN>`；未配置令牌时生产环境 401、开发环境不限（`backend/observability/metricsAccess.ts`）；测试站另需门禁 Cookie | 401 METRICS_UNAUTHORIZED |

`/healthz`、`/ready`、`/metrics` 不计入限流（`server.ts:111`）。

## 数据结构

本板块无业务数据。运行期相关：持久卷目录（见 [数据存储](../data-storage/tech.md)）；指标名 `http_requests_total`、`http_request_duration_seconds`、`business_withdraw_pending_count` 及 prom-client 默认进程指标（`backend/observability/metrics.ts`）。

## 关键流程与规则在代码里的位置

- 环境校验：`backend/config/env.ts:loadEnv`（生产要求 `JWT_SECRET`≥64、`ADMIN_EMAIL`、`ADMIN_PASSWORD`、`ALLOW_DEMO_SEED=false`；`STAGING_MODE=true` 要求生产模式、门禁密码≥24、`REDIS_URL`、沙盒支付、结算关闭、`STORAGE_BACKEND=json`）。
- 测试站启动自检：`server.ts` listen 回调 `verifyStagingAccess`，失败 `process.exit(1)`。
- 测试站入口：`scripts/start-staging.sh`（`chown` 数据目录后以 `node` 用户启动）。
- 优雅停机：`server.ts:gracefulShutdown`（SIGTERM/SIGINT，30 秒强退）；`uncaughtException` 以失败码退出交给 Railway 重启；`unhandledRejection` 只记日志。
- 定时任务：订单超时 10 秒、注销执行 60 秒、快照 1 小时（`server.ts`）；周结算 `backend/jobs/settlementCron.ts`（默认周一 04:00 `Asia/Riyadh`，锁键 `settlement_lock:<isoWeek>`）。
- 日志：`backend/logging/logger.ts`（pino；生产输出 JSON 到 stdout，开发同时写 `logs/dev.log`；脱敏 authorization、各类 password、token、refreshToken、receipt）。关键事件名：`server_started`、`storage_snapshot_written/failed`、`storage_backup_result/failed`、`account_deletion_execution_failed`、`uncaught_exception`。
- 错误上报：`backend/observability/sentry.ts`（仅 `SENTRY_DSN` 存在时初始化）。
- 发版/回滚/冒烟：`scripts/release.sh`（打 tag + `docker build`）、`scripts/rollback.sh`（重打 `le3eb:current` 后跑冒烟）、`scripts/smoke.sh` / `scripts/smoke.mjs`（`pnpm test:smoke`，查 `/healthz`、`/ready`、`/metrics`、充值档位、陪玩排行，>30 秒告警）。
- 本地依赖：`docker-compose.dev.yml`（app + postgres:16 + redis:7 + minio，仅开发用示例凭据）。

### CI（`.github/workflows/ci.yml`）

| 作业 | 内容 |
| --- | --- |
| `build` | `pnpm install --frozen-lockfile` → `prisma generate` → `pnpm validate` → `pnpm lint` → `pnpm test:unit` → `pnpm test:integration` → `pnpm build` → Playwright chromium → `pnpm test:e2e`（失败上传 `test-results/`） |
| `docker` | 构建 `Dockerfile` 与 `Dockerfile.staging` |
| `postgres` | 临时原生 PG → `prisma migrate deploy` → `tests/integration/pg-import.spec.ts`、`pg-ready.spec.ts` |
| `mobile` | `pnpm install --frozen-lockfile` → `pnpm mobile:typecheck` → `pnpm mobile:lint` → `pnpm mobile:test`，与 `build` 并行（PR #44 加入，已在 main） |

运行环境固定 `ubuntu-24.04`（Playwright 不支持 26.04）。`build` 作业的根测试会跑 `mobile` 的纯 API/会话模块，Vite 也读 `mobile/tsconfig.json`，所以该作业也要装好 Expo 基础配置（workspace 安装即可）。仓库是 pnpm workspace（`pnpm-workspace.yaml` 含 `mobile`）；`.dockerignore` 排除 `mobile/`，Web 镜像不含 App 代码。

### package.json 脚本

`dev`、`build`、`start`、`lint`（`--max-warnings=431`）、`test`、`test:unit`、`test:integration`、`test:golden`、`test:regression`、`test:smoke`、`test:e2e`、`validate`、`prisma:generate`、`prisma:migrate:dev`、`prisma:migrate:deploy`、`db:import-json`。以及 `mobile:typecheck`、`mobile:lint`、`mobile:test`（PR #44，已在 main）。

## 配置与环境变量

只列名称与用途；值只放 Railway。

| 名称 | 用途 |
| --- | --- |
| `NODE_ENV` / `PORT` / `LOG_LEVEL` | 运行模式 / 端口 / 日志级别 |
| `SERVE_CLIENT` | 是否托管前端（API-only 测试用 `false`） |
| `CONTENT_WORDLIST_PATH` | 三语内容词表文件路径（文件不进仓库）。配置后生产环境文件缺失或格式错误会启动失败；未配置则不过滤。见 `docs/content-wordlist.md` |
| `CORS_ALLOWLIST` / `RATE_LIMIT_PER_MINUTE` | 允许来源 / 每 IP 每分钟请求上限 |
| `JWT_SECRET` / `JWT_ACCESS_TTL_SEC` / `JWT_REFRESH_TTL_SEC` | 会话签名与有效期 |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` / `ALLOW_DEMO_SEED` | 首位管理员引导 / 演示数据开关 |
| `STAGING_MODE` / `STAGING_ACCESS_PASSWORD` | 测试站门禁 |
| `REDIS_URL` | 会话撤销、验证码挑战、结算锁 |
| `DATABASE_URL` | Postgres 就绪探针 / 离线导入 |
| `RESEND_API_KEY` / `AUTH_EMAIL_FROM` | 验证码邮件 |
| `GOOGLE_AUTH_CLIENT_ID` | Google Web 登录 |
| `GOOGLE_AUTH_CLIENT_SECRET` / `GOOGLE_AUTH_REDIRECT_URI` / `APPLE_AUTH_CLIENT_ID` / `APPLE_AUTH_SERVICE_ID` / `APPLE_AUTH_REDIRECT_URI` | App 登录（Google 系统浏览器 / Apple 原生与浏览器；PR #44，已在 main，见 `.env.example`） |
| `S3_*`、`STORAGE_*` | 对象存储与 JSON 存储/备份（见 [数据存储](../data-storage/tech.md)） |
| `PAYMENT_PROVIDER` / `SANDBOX_SECRET` / `PAYMENT_WEBHOOK_SECRET` | 支付校验方式 / 沙盒秘密 / 回调认证 |
| `MONEY_POLICY_JSON` / `REGION_POLICY_JSON` | 货币策略、分区策略覆盖（改动须主人审） |
| `REGION_IP_COUNTRY_HEADER` / `REGION_IP_ANONYMIZED_HEADER` / `REGION_TRUSTED_PROXY_IPS` | 落区用 IP 国家头与可信代理 |
| `SETTLEMENT_CRON_DISABLED` / `SETTLEMENT_TZ` / `SETTLEMENT_WEEKDAY` / `SETTLEMENT_HOUR` / `SETTLEMENT_MINUTE` | 周结算 |
| `SENTRY_DSN` | 错误上报 |
| `METRICS_TOKEN` | 读取 `/metrics` 的 Bearer 令牌（至少 24 位）。未设置时生产环境一律 401，开发和测试环境不限 |
| `VITE_LEGAL_EFFECTIVE_DATE` | 构建期：法律生效日期 |
| `SMOKE_BASE_URL` | 冒烟脚本目标地址 |

## 测试

- 单元：`tests/unit/storage-env.spec.ts`、`tests/unit/pg-readiness.spec.ts`
- 集成：`tests/integration/pg-ready.spec.ts`；测试站门禁 `tests/unit/staging-access.spec.ts`
- 冒烟：`scripts/smoke.sh`、`scripts/smoke.mjs`
- e2e：`tests/e2e/legal-production.spec.ts`（正式构建法律页）；Playwright 配置 `playwright.config.ts`

## 相关 PR 与设计文档

- [上线配置与待审清单](../../LAUNCH.md)、[上线计划](../../plans/2026-12-11-launch.md)、[测试站](../../STAGING.md)
- [运行手册](../../../RUNBOOK.md)、[发版清单](../../../RELEASE.md)、[贡献指南](../../../CONTRIBUTING.md)
- [后端接手指南](../../backend-maintenance.md)
- PR #38（Postgres CI 作业）、PR #44（mobile CI 作业，已合入 main a8062f7）
- 相关板块：[数据存储](../data-storage/tech.md) · [App](../mobile-app/tech.md) · [账号与登录](../auth/tech.md) · [法律页](../legal/tech.md)

## 已知限制 / 待确认

- Railway 平台实际报告 RAILPACK 构建，与 `railway.toml` 的 `Dockerfile.staging` 不一致（来源 `docs/postgres-phase-1-followup.md`），以哪个为准待确认。
- 正式环境（Railway 项目、卷、变量）尚未建立；正式域名 le3eb.club 待 Cloudflare 购买。
- `RELEASE.md` 的 canary 放量、`release.sh`/`rollback.sh` 面向自建 Docker 主机，Railway 上的实际发版/回滚做法待确认。
- RUNBOOK 的告警阈值为建议值，未接入告警系统；Sentry 线上是否配置待确认。
- 部署探针仍为 `/healthz`，是否切到 `/ready` 待决定。
- Railway 当前套餐无卷备份计划（测试站 2026-12-03 核对）。
