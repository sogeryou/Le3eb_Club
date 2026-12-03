# LE3EB Club Runbook

## Health

- Liveness: `GET /healthz`
- Readiness: `GET /ready`. Redis is pinged; the `s3` field reports the object-store ping. Inspect the field separately because HTTP 200 can accompany `s3: false`. The `pg` field signals configuration only.
- Metrics: `GET /metrics`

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
