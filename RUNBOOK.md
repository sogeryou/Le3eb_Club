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
