# Postgres 第一阶段：main 同步与真实快照验收状态

记录时间：2026-12-11 Asia/Manila（只读平台查询约 2026-12-10 16:08–16:10 UTC）。分支 `sogeryou/postgres-phase-1`，延续 `d6faf15`；合并基线 `origin/main@dc6afee465fe0f45e773885c50b9803d17b10e66`，没有重写历史。**验收通过前不合并**，保持 Draft，钱、权限和存储格式须主人 CODEOWNERS 审核。

最终数据状态：主人完成已有 SSH 公钥登记后，只读取得真实 staging 最新已完成每日快照，实际版本 **v12**。31 条记录的七项隔离验收通过，范围及脱敏限制见下表；真实快照和敏感字段未进入仓库。v11 仅有历史 synthetic 兼容验证，不能把真实 v12 结果称为真实 v11 快照验收。

## 数据来源与访问限制

读取了 `railway.toml`、`Dockerfile.staging`、`scripts/start-staging.sh`、`backend/state/jsonState.ts` 和 `backend/state/snapshots.ts`，并通过已连接 Railway 的 list-projects/list-services/describe-service/list-service-backups 只读接口核实：

- 项目 `Laeeb-v0.1-Staging`（`96a6507d-224b-4486-8470-d7a7f57efd34`），唯一列出的环境 `staging`（`87e2a286-03ff-4c1c-8fbd-76ec9792a4d7`），服务 `laeeb-web`（`e12e740d-0db7-46bc-a24e-41a41d28c743`）。没有访问生产。
- 卷 `laeeb-test-data` 挂载 `/app/dist-server/backend/data`，单实例；变量名称列表没有 `STORAGE_DATA_DIR` 或 `STORAGE_SNAPSHOT_KEEP`。默认实际源路径因此为 `/app/dist-server/backend/data/storage.json`，每日快照目录为 `/app/dist-server/backend/data/snapshots`，文件名 `storage-YYYY-MM-DD.json`，UTC 日切，保留 14 份，启动及每小时检查。
- 平台报告最近部署 `2a87a02c-e7fa-4647-a431-242ff3ff1ae7` SUCCESS，创建时间 `2026-12-10T08:46:55.586Z`，source 配置指向 `main`、commitSha `fb1c2ff910c5e843e1ea26d0dddf3de5d1c6a035`。该 commit 的代码使用 schema v12 与每日快照；**代码版本不是文件版本或采集时间的证明**。
- 当前平台配置报告 RAILPACK；仓库 railway.toml 声明 Dockerfile.staging，存在配置差异，未修改平台。平台卷备份为 0、计划为空；卷内每日 JSON 快照不是平台卷备份。
- Railway 插件没有服务文件导出能力；使用现有 CLI 身份执行明确限定项目／环境／服务的只读 SSH 目录查询，返回 `No registered SSH keys found`。未注册／导入 key，未创建凭据，未更改源文件、卷、平台设置或业务运行。
- 主人完成本机 CLI 登录并再次授权只读快照后，用 `/opt/homebrew/bin/railway` 5.80.0 重试相同项目／环境／服务的只读元数据查询，仍退出 1、同一错误；未进入容器或读到快照内容。CLI 登录不能代替 SSH 公钥登记。主人需自行通过 `railway ssh keys add` 登记获准公钥，或自行选择 `railway ssh keys github` 导入公钥，然后通知重试；本卡明确禁止代理注册 key，因此未执行这两个命令。

上述 SSH 阻塞随后由主人自行登记公钥解除；代理没有新增 key 或修改访问设置。显式指定已有 `/Users/soger/.ssh/id_ed25519` 后只读连接成功，没有读取／打印私钥。唯一已完成每日文件为 `/app/dist-server/backend/data/snapshots/storage-2026-12-10.json`，实际 schema **12**，mtime `2026-12-10T08:47:43.128Z`，导出／脱敏完成 `2026-12-10T16:26:40.635Z`；mtime 是文件时间证据，不能当成更细的业务数据提交时间。

平台运行时布尔核实：stagingMode=true、demoSeedEnabled=false、jsonStorage=true；源无 localSeedOnly、[LOCAL] 或已知 demo_user／demo 邮箱标记。来源为已确认 staging 的挂载卷每日文件，包含 3 用户、1 订单、4 流水、1 社区贴、1 关系及 2 通知，而不是本机 seed。导出前固定源 SHA-256，导出字节必须匹配；`2026-12-10T16:28:49.332Z` 再次只读核实 SHA-256 与 mtime 未变。

`/Users/soger/orca/Le3eb_Club/backend/data/storage.json` 已知为 seed-local 的 [LOCAL] 数据，本轮没有把它用于真实验收，也没有以 fixture 替代验收结论。以前的 [报告](postgres-phase-1-report.md) 和 [证据](postgres-phase-1-evidence.json) 是历史 synthetic/seed 机制验证；本轮真实源的公开证据仅为 [逐集合计数与布尔检查](postgres-phase-1-staging-verification.json)。

## 后续只读导出与脱敏要求

以下只读流程已实际执行，供后续重复验收使用；公钥由主人登记，新增权限不在代理操作范围。

获准后只读列举上述 snapshots 目录，选择已完成的最近文件，读取 stat 和文件哈希；再次 stat／哈希确认导出期间未变。优先读取不可变的每日文件，不启动业务进程加载该文件（loadState 会保存迁移结果）。若每日文件缺失，先报告，不能自行在服务端生成快照或写源文件。只在内存中解析完整数据，输出有限的版本、数量和非 seed 检查布尔值，禁止记录行内容或原始错误。

实际仓库外本机目录 `~/.local/share/le3eb-private/postgres-phase-1-20261211/`，目录 0700，`staging-v12.sanitized.json`、脱敏与验收证据及本机脚本 0600。**原始数据没有落盘或出现在终端输出／日志；SSH 数据流由子进程缓冲直接进入本机内存脱敏程序，脱敏成功后才写副本。** 不上传原始数据，不放入 repo、PR 或 CI。原始数据未用于启动业务进程。

脱敏应采用有密钥、确定性且无碰撞的映射，统一处理实体 ID、引用、session map key 与 token、唯一 email／Google subject／设备号；邮箱、密码／哈希、token、支付引用和凭证须替换。自由文本、URL、图片路径、Playlinks、聊天、工单、争议附件和任意 audit metadata 需按字段白名单审查，无法安全分类则停止。保留类型、枚举、唯一性、引用、金额、毫秒时间及相对时序；若选择时间平移，必须统一并记录范围。先在内存核实原始 hash 链，再脱敏；改写 metadata 后必须记录原 hash 链与脱敏链不可直接比对。

实际规则为 schema-guided-hmac-v1：源先经过严格 schema 校验，全部自由字符串与实体 map key 采用同一进程内随机密钥的 HMAC 映射；邮箱使用 .invalid 域名。标识、用户名、邮箱、密码哈希、token、自由文本、URL、支付引用等共替换 133 处，70 个唯一映射、0 碰撞；密钥及映射均不落盘。固定 schema 枚举保留，金额／时间／数值／布尔／null 不变，未知 audit metadata 字符串及非白名单键也映射；只允许已审查 metadata 固定状态枚举原样保留。48 处固定值得到保留。敏感字符串的格式、长度和字面值不用于验收。

原始两条 audit 的 hash 与链链接先在内存按 server.ts 的载荷规则核验，均有效；脱敏后重新计算链，两个阶段只保留布尔证据，不发布 hash。保留类型、集合、唯一性和引用；金额、毫秒时间精确保留。目标逐字段比较针对脱敏副本，改写字段不能与原始敏感字符串做字面值比对，audit hash 也不能跨脱敏直接比对。证据在受限本机目录保留；公开 JSON 只有计数、规则及检查布尔值，没有行值、金额、邮箱、密码哈希、token 或凭证。

## 实现与独立机制验证

main 的 #23 DATA_DIR／每日快照及 #14 JSON 启动保护保持原实现；业务读写仍用 JSON。合并仅解决 server 导入／readiness 和 isolatedApp 选项冲突，保留 main 的端口重试、对象存储探针、快照轮转与拒绝损坏文件的行为。

旧镜像只接受 v11、20 个集合，与当前 v12、24 个集合不兼容。追加 migration 保留原始 v11 migration，补齐新字段、枚举以及 homeBanners/communityPosts/relationships/socialNotifications，导入支持 11/12、严格拒绝未知字段。四个新集合缺失时按当前 JSON loader 规则补空；不修改源版本，不执行业务密码或权限迁移。Relationship 用 `[actorId,userId,type]` 的 JSON 编码生成唯一主键，避免拼接分隔符碰撞。嵌套 JSON 保留；MIME 用字符串列加严格导入枚举校验。字段清单见 [inventory](postgres-field-inventory.md)。

使用新建原生 PostgreSQL 17.7 集群 `/tmp/le3eb-pg-phase1-dec11/cluster`，仅监听 127.0.0.1:55438，受限目录 0700；没有 Docker、共享库重置或业务库连接。每轮需要空库的测试新建独立库；两个 migration deploy 成功，migrate diff 无差异。二进制来自 `@embedded-postgres/darwin-arm64@17.7.0-beta.16`，恢复其动态库符号链接后运行。验收结束停止集群，隔离证据保留于 `/tmp/le3eb-pg-phase1-dec11`。

当前 v12 synthetic 填充全部 24 集合及可选字段，共 25 条；首次导入、逐字段读回、计数和重复零新增由真实 PG 测试验证。另由 d6faf15 原始 schema／fixture 生成器创建 synthetic v11（20 集合、21 条），在另一个空库导入两次，新增 21／0。源内容仅为合成值；不是 staging 数据。v12 synthetic 源文件导入前后 SHA-256 相同。机器可读计数见 [followup evidence](postgres-phase-1-followup-evidence.json)。

## 七项验收

真实数据在新建 `phase1_staging_dec11` 库导入，在另一个空库 `phase1_staging_rollback_dec11` 对内存隔离副本注入失败；没有修改原始文件或脱敏源文件。两库都从空库部署相同两份 migration。实际 migrate status 为 up to date，diff 为 No difference detected。

| 项目 | 本轮机制结果 | 真实 staging v12 每日快照验收 |
|---|---|---|
| 1. 独立原生 PG migration 成功 | 通过：两份迁移、空库 deploy、schema diff 零差异 | 通过：原生 PG 17.7，新建导入／失败库，deploy/status/diff 成功 |
| 2. 源／目标逐集合行数 | 通过：v11 synthetic 21 条，v12 synthetic 25 条 | 通过：24 集合共 31 条，逐集合 source=matched=after，空集合亦核实 |
| 3. 全字段与金额／时间内容 | 通过：导入事务逐字段读回比对、嵌套与 nullable 回归 | 通过：31 条逐 scalar／JSON 字段比较；敏感字段仅比较脱敏值，原始字面值受上述限制 |
| 4. 关联关系 | 通过：核心 FK／非法引用失败 | 通过：41 个实际引用缺失 0，会话参与者／消息序号／readThrough 检查无异常；空集合无实际行可查 |
| 5. 完整性／一致性 | 通过：重复 ID／映射键冲突／非法枚举／字段冲突／超精度拒绝 | 通过：原始 2 条审计 hash／链接有效；订单金额与已完成订单支付／收入／结算一致，冻结余额检查无异常；1 金币钱包最新余额、2 次相邻流水变动和1钻石钱包余额匹配，0 异常 |
| 6. 重复迁移 0 新增 | 通过：v11 与 v12 synthetic 第二轮新增 0 | 通过：第二轮 31 条匹配、新增 0、before=after；另一次验证重试也新增 0 |
| 7. 失败回滚 | 通过：synthetic FK 和精度失败回滚 | 通过：真实脱敏副本把既有订单 userId 改为不存在引用／另副本注入超精度金额，两次拒绝后 24 集合计数均为 0 |

七项通过结论限定于这份实际 v12 快照及所列检查；14 个非空集合、10 个空集合，未把空集合或缺失业务分支称为真实数据覆盖。原始线上源与本机脱敏源复核均未变化。实际数据规模很小，不证明压力、并发或未来其他历史快照也能通过。未取得真实历史 v11 文件，v11 只有 synthetic 兼容性证据。

## 仓库门禁与风险

- validate 通过；lint 通过（0 error，main 既有 529 warning）；unit/golden/regression 24 文件、92 测试通过。
- 全量 vitest 在新空库设置 PG_IMPORT_TEST_URL、PG_READY_TEST_URL：45 文件、168 测试通过，无跳过；独立 integration 常规运行 73 通过、3 项 PG 测试明确跳过，已由上述全量原生 PG 运行覆盖。
- E2E 17 通过；build 通过，保留既有大 chunk 提示；git diff --check 通过。
- main 更新依赖后按 pnpm-lock 用 pnpm 9.15.0 frozen install。遗留未跟踪 pnpm-workspace.yaml 的无效 packages 配置阻断 pnpm，临时移至受限任务目录以运行门禁，结束原样恢复，不提交该文件。未修改 package.json 或 lockfile。
- CI 新增独立原生 PG 作业，执行 migration 与三项实际 PG 测试；生产／staging Docker 构建都先生成 Prisma client。仅 CI 构建镜像，没有部署。

待完成：CODEOWNERS 主人评审及本报告最新提交的 CI；状态见下方。新增社区／社交引用、嵌套及多态历史引用没有全部改成外键，本次对快照实际存在的引用做了显式检查；未做压力／并发导入和业务存储切换。下一阶段须在本报告范围获主人认可、最新 CI 全绿且存储／权限／金额评审通过后，另行设计 repository 与切换／回退方案。本卡不推 main、不合并、不部署生产、不切业务读写。

## PR 与持续检查

[Draft PR #38](https://github.com/sogeryou/Le3eb_Club/pull/38) 已创建，卡片分支普通推送，无强推。实现提交 `fe363f3`，SQL 末尾空行清理提交 `e76eae9`；同步 main 基线仍为 `dc6afee`。PR 描述包含本报告和「验收通过前不合并」。

首轮 [CI run 48591299477](https://github.com/sogeryou/Le3eb_Club/actions/runs/48591299477) 的独立 native postgres 作业通过，workflow 随后因新文档提交取消；后续 `527f1d5` 的 [CI run 48592055343](https://github.com/sogeryou/Le3eb_Club/actions/runs/48592055343) 的独立 native postgres、生产／staging 镜像及完整应用门禁全部成功；这是旧提交结果，后续报告提交仍需自己的 CI。最新分支提交的权威结果以 [PR Checks](https://github.com/sogeryou/Le3eb_Club/pull/38/checks) 为准；最终交接另附精确状态，不能把旧提交检查当成新提交通过。记录时无评审意见，主人 CODEOWNERS 审核待完成，PR 持续保持 Draft。真实数据和脱敏副本从未上传 CI，CI 仅使用 synthetic fixture。
