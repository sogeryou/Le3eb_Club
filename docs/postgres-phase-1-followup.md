# Postgres 第一阶段：main 同步与真实快照验收状态

记录时间：2026-12-11 Asia/Manila（只读平台查询约 2026-12-10 16:08–16:10 UTC）。分支 `sogeryou/postgres-phase-1`，延续 `d6faf15`；合并基线 `origin/main@dc6afee465fe0f45e773885c50b9803d17b10e66`，没有重写历史。**验收通过前不合并**，保持 Draft，钱、权限和存储格式须主人 CODEOWNERS 审核。

## 数据来源与访问限制

读取了 `railway.toml`、`Dockerfile.staging`、`scripts/start-staging.sh`、`backend/state/jsonState.ts` 和 `backend/state/snapshots.ts`，并通过已连接 Railway 的 list-projects/list-services/describe-service/list-service-backups 只读接口核实：

- 项目 `Laeeb-v0.1-Staging`（`96a6507d-224b-4486-8470-d7a7f57efd34`），唯一列出的环境 `staging`（`87e2a286-03ff-4c1c-8fbd-76ec9792a4d7`），服务 `laeeb-web`（`e12e740d-0db7-46bc-a24e-41a41d28c743`）。没有访问生产。
- 卷 `laeeb-test-data` 挂载 `/app/dist-server/backend/data`，单实例；变量名称列表没有 `STORAGE_DATA_DIR` 或 `STORAGE_SNAPSHOT_KEEP`。默认实际源路径因此为 `/app/dist-server/backend/data/storage.json`，每日快照目录为 `/app/dist-server/backend/data/snapshots`，文件名 `storage-YYYY-MM-DD.json`，UTC 日切，保留 14 份，启动及每小时检查。
- 平台报告最近部署 `2a87a02c-e7fa-4647-a431-242ff3ff1ae7` SUCCESS，创建时间 `2026-12-10T08:46:55.586Z`，source 配置指向 `main`、commitSha `fb1c2ff910c5e843e1ea26d0dddf3de5d1c6a035`。该 commit 的代码使用 schema v12 与每日快照；**代码版本不是文件版本或采集时间的证明**。
- 当前平台配置报告 RAILPACK；仓库 railway.toml 声明 Dockerfile.staging，存在配置差异，未修改平台。平台卷备份为 0、计划为空；卷内每日 JSON 快照不是平台卷备份。
- Railway 插件没有服务文件导出能力；使用现有 CLI 身份执行明确限定项目／环境／服务的只读 SSH 目录查询，返回 `No registered SSH keys found`。未注册／导入 key，未创建凭据，未更改源文件、卷、平台设置或业务运行。
- 主人完成本机 CLI 登录并再次授权只读快照后，用 `/opt/homebrew/bin/railway` 5.80.0 重试相同项目／环境／服务的只读元数据查询，仍退出 1、同一错误；未进入容器或读到快照内容。CLI 登录不能代替 SSH 公钥登记。主人需自行通过 `railway ssh keys add` 登记获准公钥，或自行选择 `railway ssh keys github` 导入公钥，然后通知重试；本卡明确禁止代理注册 key，因此未执行这两个命令。

**本轮没有取得任何真实快照。** 无法核实已完成每日快照的存在、实际版本、采集时间、非 seed 属性或真实行数。`/Users/soger/orca/Le3eb_Club/backend/data/storage.json` 已知为 seed-local 的 [LOCAL] 数据，本轮没有把它用于真实验收，也没有以 fixture 替代验收结论。以前的 [报告](postgres-phase-1-report.md) 和 [证据](postgres-phase-1-evidence.json) 是历史 synthetic/seed 机制验证，不代表真实数据验收。

## 后续只读导出与脱敏要求

需要主人提供已有且获准使用的 staging SSH 身份，或通过获准渠道提供一份已完成每日快照及项目／环境／服务、源路径、文件完成时间、源版本和非 seed 核实记录。当前账号缺少已注册 SSH key；新增权限不在本轮操作范围。

获准后只读列举上述 snapshots 目录，选择已完成的最近文件，读取 stat 和文件哈希；再次 stat／哈希确认导出期间未变。优先读取不可变的每日文件，不启动业务进程加载该文件（loadState 会保存迁移结果）。若每日文件缺失，先报告，不能自行在服务端生成快照或写源文件。只在内存中解析完整数据，输出有限的版本、数量和非 seed 检查布尔值，禁止记录行内容或原始错误。

建议仓库外本机目录 `~/.local/share/le3eb-private/postgres-phase-1-20261211/`，目录 0700，脱敏副本及证据 0600。**原始数据不得落盘或出现在终端输出／日志；SSH 数据流直接进入经审查的本机内存脱敏程序，脱敏成功后才写副本。** 不上传原始数据，不放入 repo、PR 或 CI。

脱敏应采用有密钥、确定性且无碰撞的映射，统一处理实体 ID、引用、session map key 与 token、唯一 email／Google subject／设备号；邮箱、密码／哈希、token、支付引用和凭证须替换。自由文本、URL、图片路径、Playlinks、聊天、工单、争议附件和任意 audit metadata 需按字段白名单审查，无法安全分类则停止。保留类型、枚举、唯一性、引用、金额、毫秒时间及相对时序；若选择时间平移，必须统一并记录范围。先在内存核实原始 hash 链，再脱敏；改写 metadata 后必须记录原 hash 链与脱敏链不可直接比对。

证据只记录规则版本、来源核实方式、已处理字段类别、计数、关系／唯一性检查和源未变的结论。脱敏后的敏感字符串及 hash 不可与原始字段做字面值相等验收；金额／时间若保留则可精确比对，改写字段只能验证映射一致、类型、唯一性和引用。当前没有原始数据，因此没有脱敏执行记录，不能声称脱敏已完成。

## 实现与独立机制验证

main 的 #23 DATA_DIR／每日快照及 #14 JSON 启动保护保持原实现；业务读写仍用 JSON。合并仅解决 server 导入／readiness 和 isolatedApp 选项冲突，保留 main 的端口重试、对象存储探针、快照轮转与拒绝损坏文件的行为。

旧镜像只接受 v11、20 个集合，与当前 v12、24 个集合不兼容。追加 migration 保留原始 v11 migration，补齐新字段、枚举以及 homeBanners/communityPosts/relationships/socialNotifications，导入支持 11/12、严格拒绝未知字段。四个新集合缺失时按当前 JSON loader 规则补空；不修改源版本，不执行业务密码或权限迁移。Relationship 用 `[actorId,userId,type]` 的 JSON 编码生成唯一主键，避免拼接分隔符碰撞。嵌套 JSON 保留；MIME 用字符串列加严格导入枚举校验。字段清单见 [inventory](postgres-field-inventory.md)。

使用新建原生 PostgreSQL 17.7 集群 `/tmp/le3eb-pg-phase1-dec11/cluster`，仅监听 127.0.0.1:55438，受限目录 0700；没有 Docker、共享库重置或业务库连接。每轮需要空库的测试新建独立库；两个 migration deploy 成功，migrate diff 无差异。二进制来自 `@embedded-postgres/darwin-arm64@17.7.0-beta.16`，恢复其动态库符号链接后运行。验收结束停止集群，隔离证据保留于 `/tmp/le3eb-pg-phase1-dec11`。

当前 v12 synthetic 填充全部 24 集合及可选字段，共 25 条；首次导入、逐字段读回、计数和重复零新增由真实 PG 测试验证。另由 d6faf15 原始 schema／fixture 生成器创建 synthetic v11（20 集合、21 条），在另一个空库导入两次，新增 21／0。源内容仅为合成值；不是 staging 数据。v12 synthetic 源文件导入前后 SHA-256 相同。机器可读计数见 [followup evidence](postgres-phase-1-followup-evidence.json)。

## 七项验收

| 项目 | 本轮机制结果 | 真实 staging 快照验收 |
|---|---|---|
| 1. 独立原生 PG migration 成功 | 通过：两份迁移、空库 deploy、schema diff 零差异 | 待验收：未取得真实源 |
| 2. 源／目标逐集合行数 | 通过：v11 synthetic 21 条，v12 synthetic 25 条 | 待验收 |
| 3. 全字段与金额／时间内容 | 通过：导入事务逐字段读回比对、嵌套与 nullable 回归 | 待验收：脱敏字段字面值比对存在上述限制 |
| 4. 关联关系 | 通过：既有核心 FK，末尾工单孤儿引用使事务失败 | 待验收：所有真实引用／嵌套／历史引用 |
| 5. 完整性／一致性 | 通过：重复 ID／映射键冲突／非法枚举／字段冲突／超精度拒绝 | 待验收：真实业务余额、流水、审计 hash 链和历史异常 |
| 6. 重复迁移 0 新增 | 通过：v11 与 v12 synthetic 第二轮新增 0 | 待验收 |
| 7. 失败回滚 | 通过：隔离 synthetic 副本外键失败和精度失败，users／exposure 保持 0 | 待验收：真实脱敏副本故障注入 |

七项真实数据验收均没有通过结论；没有发现真实数据失败项，因为根本未取得真实源。

## 仓库门禁与风险

- validate 通过；lint 通过（0 error，main 既有 529 warning）；unit/golden/regression 24 文件、92 测试通过。
- 全量 vitest 在新空库设置 PG_IMPORT_TEST_URL、PG_READY_TEST_URL：45 文件、168 测试通过，无跳过；独立 integration 常规运行 73 通过、3 项 PG 测试明确跳过，已由上述全量原生 PG 运行覆盖。
- E2E 17 通过；build 通过，保留既有大 chunk 提示；git diff --check 通过。
- main 更新依赖后按 pnpm-lock 用 pnpm 9.15.0 frozen install。遗留未跟踪 pnpm-workspace.yaml 的无效 packages 配置阻断 pnpm，临时移至受限任务目录以运行门禁，结束原样恢复，不提交该文件。未修改 package.json 或 lockfile。
- CI 新增独立原生 PG 作业，执行 migration 与三项实际 PG 测试；生产／staging Docker 构建都先生成 Prisma client。仅 CI 构建镜像，没有部署。

待完成：真实快照七项验收、CODEOWNERS 主人评审；CI 和 Draft PR 状态见本报告后续状态记录。新增社区／社交引用、嵌套及多态历史引用没有全部改成外键，真实数据需显式审计；未做压力／并发导入和业务存储切换。下一阶段须先取得合规真实源、脱敏并跑齐七项，确认 CI 全绿和主人评审后才讨论 repository 与切换／回退方案。本卡不推 main、不合并、不部署生产、不切业务读写。

## PR 与持续检查

[Draft PR #38](https://github.com/sogeryou/Le3eb_Club/pull/38) 已创建，卡片分支普通推送，无强推。实现提交 `fe363f3`，SQL 末尾空行清理提交 `e76eae9`；同步 main 基线仍为 `dc6afee`。PR 描述包含本报告和「验收通过前不合并」。

首轮 [CI run 48591299477](https://github.com/sogeryou/Le3eb_Club/actions/runs/48591299477) 的独立 native postgres 作业已经通过。最新分支提交的权威结果以 [PR Checks](https://github.com/sogeryou/Le3eb_Club/pull/38/checks) 为准；最终交接另附精确状态，不能把旧提交检查当成新提交通过。记录时无评审意见，主人 CODEOWNERS 审核及真实快照仍待完成，PR 持续保持 Draft。
