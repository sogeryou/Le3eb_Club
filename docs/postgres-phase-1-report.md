# Postgres 第一阶段验收

> 本文为 d6faf15 的历史记录；当前 main 同步、Draft PR 与真实快照阻塞状态见 [后续验收报告](postgres-phase-1-followup.md)。历史 seed／synthetic 结果不代表真实数据验收。

工作区：`/Users/soger/orca/workspaces/Le3eb_Club/postgres-phase-1`。分支：`sogeryou/postgres-phase-1`，起点 `0e57b512427ed614a873919515374b49e7d95984`。仅本地提交，无 push、无 PR。

## 实现与边界

- 根据 `PersistedState`、ops 持久化类型、shared 钱包/充值/聊天/金额类型以及 README 数据存储描述，补齐全部 20 个集合；逐字段清单见 [postgres-field-inventory.md](postgres-field-inventory.md)。`shared/schemas.ts` 是请求契约，未直接用其默认值重写历史快照。
- 22 个 Prisma 模型包括 20 个集合及保留的 PaymentIdempotency、SettlementJob。添加有限状态枚举、主键、用户 email/Google subject、每订单一评价等唯一约束，以及 17 条核心外键；多态目标和历史系统操作者引用保留原字符串。
- 时间保留源数值与毫秒单位；金额为 Decimal(30,12)，超出精度则整笔失败。嵌套服务、消息、权限、封禁模块、工单回复、金额策略、审计 metadata 保留为 JSON，导入时递归校验；metadata 内容保持开放。
- `scripts/migrate-json-to-pg.ts --source <path>` 显式读取源文件，要求完整 v11，拒绝未知集合/字段、非法枚举、重复主键和映射键冲突。单个 Serializable 事务加事务级 advisory lock，逐记录查重且拒绝字段冲突，插入后逐字段及逐实体实际计数比对；任何异常回滚并退出 1。输出仅含集合名称和计数，错误不打印源记录、token、Prisma 原始错误或数据库连接信息。
- `/ready` 仅新增真实 PG `SELECT 1` 探针及 2 秒连接/池/套接字超时。配置了 PG 且不可达时返回 503；没有配置 PG 的既有 JSON 开发模式保持可用并报告 `pg:false`。退出时关闭探针连接。
- 所有业务读写继续使用 JSON。未修改 auth/payments/policy/algo 业务逻辑、README 完成度或生产配置，也未写入主工作树或原 storage.json。

## 实际数据库方式

`docker compose -f docker-compose.dev.yml up -d` 实际尝试结果为 `docker: command not found`，因此 Docker Compose 与其 PostgreSQL 16 容器未验收。未发现已安装的 initdb/pg_ctl，使用临时下载的 `@embedded-postgres/darwin-arm64@17.7.0-beta.16` 原生 PostgreSQL 17.7 二进制并恢复包内动态库符号链接，在 `/tmp/le3eb-pg-phase1/cluster` 初始化独立集群，仅绑定 `127.0.0.1:55437`。

未重置任何已有数据库、未删除共享卷。创建独立 phase1_dev、phase1_seed、phase1_fixture、phase1_rollback、phase1_acceptance 数据库；后两者分别用于事务及全量测试。临时集群在验收结束后停止，数据和脱敏日志保留在 `/tmp/le3eb-pg-phase1`，不提交二进制、fixture 或连接配置。

`prisma migrate dev --name initial_v11` 生成并应用 `prisma/migrations/20261128101326_initial_v11/migration.sql`。其他四个干净数据库实际执行 `prisma migrate deploy` 成功；dev 与 seed 的 `prisma migrate status` 均为 up to date；`migrate diff --from-url ... --to-schema-datamodel prisma/schema.prisma --exit-code` 报告 `No difference detected`，退出 0。

## 导入来源与证据

指定 `/Users/soger/orca/Le3eb_Club/backend/data/storage.json` 返回 ENOENT；协调者确认该目录范围也未找到快照或同名备份，并授权改用仓库 seed 和合成 fixture。**没有真实原始快照比对结果。**

1. 仓库 `seedLocal` 在临时路径生成 `local-seed.json`，原 seed 实现未修改：6 users、6 wallets、6 diamondWallets、3 companions，其余集合为 0。首轮实际写入 21 条，第二轮新增 0，实际匹配 21，数据库计数不变。
2. `syntheticSnapshot()` 根据导入 schema 在临时路径生成 `all-collections.json`，填充全部持久化字段及嵌套可选字段：2 users，其余 19 个集合各 1 条。首轮实际写入 21 条，第二轮新增 0，实际匹配 21，数据库计数不变。

逐集合 source/before/inserted/matched/after、四次命令日志的计数结果及 HTTP 响应见 [postgres-phase-1-evidence.json](postgres-phase-1-evidence.json)。原始四份脱敏 CLI 日志位于 `/tmp/le3eb-pg-phase1/{local-seed,all-collections}-{1,2}.log`，日志没有真实业务记录或凭据。

导入命令：在设置隔离目标 `DATABASE_URL` 后执行 `pnpm db:import-json --source /absolute/path/storage.json`，对同一源再次执行同一命令。脚本不会自动创建源文件、改写源文件、覆盖已存在但内容不同的数据库记录，或切换业务存储。

## 测试结果

- `pnpm lint`：通过。
- `pnpm build`：通过；Vite 原有单 chunk 超过 500 kB 的提示保留。
- `pnpm test`，设置 `PG_IMPORT_TEST_URL` 为新建且已部署 migration 的干净隔离数据库，同时设置 `PG_READY_TEST_URL`：25 文件、64 测试全部通过，无跳过。未设置这些变量时，三项真实 PG 集成测试会明确跳过；事务测试拒绝清空已有数据库，重跑需新建专用空数据库。
- 真实 PG 事务测试：末尾工单外键失败后，之前写入的 users/exposure 等仍为 0；超精度金额回滚；全部集合两次导入；已有源字段冲突拒绝；数据库字段漂移拒绝。
- HTTP 测试：PG 可达为 200/`pg:true`，配置不可达地址为 503/`pg:false`，liveness 仍为 200。另在同一运行中应用先成功连接，再停止本任务的 PG 集群，实际从 200 转为 503/`pg:false`，耗时 3 ms，随后重新启动集群。
- CLI 异常：版本错误、源文件缺失、缺 DATABASE_URL 均实际退出 1，错误输出脱敏。
- 生成的 snapshot schema、导入脚本和 fixture 另执行显式 TypeScript 检查通过；`git diff --check` 通过。

本机默认 Node 为签名受限的应用内运行时，加载 Rollup 原生模块会报 Team ID 不匹配；切换到已安装的 `/Users/soger/.nvm/versions/node/v24.18.0/bin/node` 后执行测试。环境提供 pnpm 11 而仓库声明 pnpm 9，自动依赖检查触发 ignored-builds；实际执行上述 pnpm 命令时加 `--config.verify-deps-before-run=false`，使用工作区已有依赖，不更改 package.json、lockfile 或依赖版本。

## 文件与后续工作

修改：`backend/server.ts`、`prisma/schema.prisma`、`scripts/migrate-json-to-pg.ts`、`tests/helpers/isolatedApp.ts`。

新增：`backend/storage/postgres.ts`；`prisma/migrations/migration_lock.toml` 与首版 migration SQL；`scripts/generate-pg-models.cjs`、`scripts/pg-snapshot-schema.ts`、`scripts/pg-import.ts`、`scripts/pg-fixture.ts`；四个 PG unit/integration spec；字段清单、实施计划、本报告、脱敏 JSON 证据。

工作区另有任务恢复时已经存在的未跟踪 `pnpm-workspace.yaml`，未修改、未纳入提交。

剩余：原始快照缺失，无法评估真实历史孤儿、重复唯一键、异常精度或哈希链完整性；Docker Compose/PostgreSQL 16 未实际运行；合成 fixture 覆盖全部字段和集合，并非全部枚举组合、压力或多进程竞争验收。嵌套消息和工单回复暂以 JSON 保存，历史/多态引用不强制外键；保留的幂等支付、周结任务表没有 JSON 数据源可导入。

建议下一步先获取只读真实快照，在新的隔离数据库上重复导入并审查失败项，再单独设计 JSON→PG 的业务 repository、账本事务与切换/回退方案；本阶段不切换业务存储。
