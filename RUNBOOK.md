# LE3EB Club Runbook

## Health

- Liveness: `GET /healthz`
- Readiness: `GET /ready` checks the active cache and configured object storage in parallel. A failed required check returns HTTP 503 after at most about 3 seconds of probe time. `s3: null` means object storage is not configured, `s3: false` means it is configured but unavailable or incomplete. `storage: "json"` names the business data store. The `redis` field represents the active cache check, which can use in-memory storage in local development. Railway currently uses `/healthz` for its deployment check.
- Metrics: `GET /metrics` with `Authorization: Bearer $METRICS_TOKEN`. In production the endpoint answers 401 to everyone until `METRICS_TOKEN` (24 characters or more) is set; outside production it is open when the variable is unset. Point the Prometheus scrape job's bearer token at the same value. `scripts/smoke.sh` and `pnpm run test:smoke` send the token when `METRICS_TOKEN` is in their environment.

## Alerts (suggested)

- Recharge failure rate > 5% / 5min
- HTTP 5xx > 1% / 5min
- Withdraw pending > 30min
- DB replication lag > 10s
- `/ready` fails 3 times in a row

## Settlement

- Cron: Monday 04:00 `Asia/Riyadh`
- Lock key: `settlement_lock:<isoWeek>`

## Rollback

Use `scripts/rollback.sh` after a failed deploy; restore previous image tag and run smoke.


## 数据文件恢复

启动日志出现 `storage.json` 读取或格式错误时，服务会在加载存量数据失败后停止。先停止写入进程，保留原文件及其副本，并确认部署卷的实际挂载点。源码运行默认从 `backend/data/storage.json` 读取，编译运行从 `dist-server/backend/data/storage.json` 读取。容器卷可能指向相应目录。

检查文件权限与备份时间。用隔离环境验证备份能启动，并核对用户、订单和钱包数据，再按部署流程恢复。切换应用镜像不会恢复 JSON 数据。部署或更改存储格式前先保存可恢复的备份。

### 可重复的恢复演练

在本地测试目录运行 `pnpm exec vitest run tests/integration/storage-restore.spec.ts`。它会用测试账号完成一笔沙盒充值和一笔待接单订单，复制 JSON 快照并关闭原实例，再用新进程加载快照。通过条件包括原订单可读、可用余额和冻结余额一致、钱包流水一致，以及取消后冻结额正确退回。测试不会读取或替换已部署环境的数据卷。

线上执行同类演练时，先把备份恢复到另外的隔离数据卷，核对订单、余额、流水及附件。先记录快照时间、恢复耗时和核对结果，再考虑生产恢复。JSON 测试只覆盖业务数据文件，媒体附件和对象存储需要单独验收。

## JSON writer handover

Use a single API process and one persistent data directory on a local filesystem that supports OS file locking. Use Node 22.13+ with built-in SQLite available. The process holds an exclusive transaction on an empty `.writer.sqlite` lock file before loading JSON. Business data remains in `storage.json`. Independent volumes and active-active operation are unsupported. 多实例未验收。

1. Schedule brief downtime. Drain traffic and stop the old process first, including on the first upgrade. Confirm exit before starting the replacement. Do not use overlapping rolling updates.
2. Back up the stopped volume. Start one replacement on that volume and verify readiness before resuming traffic. A competing process exits with `JSON_WRITER_ALREADY_RUNNING`. Check the current process and mount if startup fails. Never delete or replace the lock file while a writer may be alive. The OS releases the lock on exit or crash. An inactive lock file can remain.
3. To roll back, drain and stop the new process, verify exit, then start one previous binary on the same volume and check readiness. No business data migration or downgrade is required for the lock. Older binaries do not enforce this lock. Offline maintenance also requires a stopped service.

## 会话版本切换

本节适用于旧版（基线 d64b2aed）和会话新版之间的切换。升级和回退**各要求所有设备重新登录一次**，包括网页、App 和后台。通知用户先保存未提交的内容。普通重启不执行回退命令。

1. 停止入口流量，排空请求，停掉所有写入进程，暂停自动重启。不要混跑两个版本。记录当前镜像和数据卷，核对实际的绝对数据目录，离线备份最新快照并限制访问。保持原数据卷、Redis 和配置，禁止清空共享缓存。
2. 升级时只启动一个新版进程。它在取得写锁后，首次切换会将会话版本、全部账号的登录代数和清空后的旧登录表一起保存。若启动报错，保持停流，核对日志和当前数据卷，先处理故障再重试。
3. 回退时先停流停写，**用当前新版镜像**以服务用户挂载同一最新数据卷，在容器工作目录执行下列命令。示例使用镜像默认路径，若配置了其他目录必须替换。仅适用于旧版能读取当前数据格式的情况。

   ```sh
   STORAGE_DATA_DIR=/app/dist-server/backend/data node dist-server/backend/auth/rollbackSessions.js --confirm-offline
   ```

   只有退出码为 0 且输出 `Session rollback prepared` 或 `Session rollback already prepared` 才继续。命令持有独占写锁，重复执行不重复切换。保持新版进程停止，直接启动一个旧版进程。**不要直接切旧镜像，不要恢复升级前的旧快照**。命令失败或卷不确定时保持停流。若取消回退而重新启动新版，将再次要求重新登录。
4. 恢复流量前检查就绪状态，用隔离验收账号确认切换前的网页各标签和 App 都须重新登录，已退出会话仍不可用。重新登录后验证续期、独立设备退出、同版重启。若不符合，保持停流并记录故障，勿把令牌写入日志。旧版仅内存模式仍沿用原有重启丢失续期记录的行为，持续续期验收使用持久 Redis。

此步骤只处理会话，不覆盖跨数据格式回滚或灾备恢复。恢复历史数据有可能恢复旧认证状态，必须另行评估并完成失效核验后再开放流量。
