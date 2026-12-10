# Laeeb 后端接手指南

Laeeb 的 H5、运营后台和 API 由同一个 Express 进程提供。业务数据由这个进程持有，并写入本地 JSON 文件。Prisma 有模型和迁移准备，当前 API 仍使用 JSON。接手时先核对部署实例数、实际挂载目录和备份恢复记录。

## 按现象找代码

| 现象 | 从哪里开始 | 定位顺序 |
| --- | --- | --- |
| 服务无法启动、健康检查异常 | [启动与路由注册](../backend/server.ts)、[配置校验](../backend/config/env.ts)、[运行手册](../RUNBOOK.md) | 先看启动日志，再区分端口、Redis、对象存储和业务数据问题。 |
| 用户无法登录或收不到验证码 | [认证路由](../backend/routes/auth.ts)、[注册及 Google 登录](../backend/routes/welcomeAuth.ts)、[邮件验证码](../backend/auth/emailCode.ts) | 用隔离账号检查本次认证分支、邮件服务配置和会话状态。 |
| 下单、退款、冻结金额或结算异常 | [业务路由](../backend/routes/business.ts)、[订单资金与状态](../backend/domain/orderFunding.ts)、[充值与提现](../backend/routes/finance.ts) | 用订单 ID 核对状态、钱包流水、计价快照和失败时是否能安全重试。 |
| 看不到帖子、回复或私信 | [社区](../backend/routes/community.ts)、[会话](../backend/routes/conversations.ts) | 先确认当前账号和资源，再区分读取、写入、附件与实时更新。 |
| 运营后台报表异常 | [报表接口](../backend/routes/adminReports.ts)、[排序分页](../backend/routes/listQuery.ts) | 对照日期区间、记录状态和分页游标。 |
| 后台审核、调账、提现审批异常 | [审核队列](../backend/routes/adminReview.ts)、[用户运营与提现](../backend/routes/adminOperations.ts)、[权限与审计](../backend/routes/adminAccess.ts)、[入参规则](../backend/routes/adminSchemas.ts) | 先看审计日志里该操作的记录，再对照路由的权限和入参规则。行为由 `tests/integration/admin-operations.spec.ts` 锁定。 |
| 数据文件读不出来 | [JSON 持久化](../backend/state/jsonState.ts)、[恢复步骤](../RUNBOOK.md#数据文件恢复) | 保留现有文件，检查进程的实际数据路径、挂载和权限，再从经过验证的备份恢复。 |

## 修改前应核对的行为

- 用户端请求由后台识别当前账号。修改订单和会话时，在对应路由检查资源归属和参与者身份。管理员操作还需检查具体权限，入口在 `server.ts` 的 `requireAdmin`。
- 改动计价、退款、钱包和订单状态时，对照 `shared/` 的接口定义、`backend/policy/` 的规则及支付、成交和并发测试，使用隔离数据运行验证。
- 配置名称从 [环境变量示例](../.env.example) 起查。日志和交接记录只保留配置名和故障线索。认证密钥、Redis 连接串、邮件服务密钥和对象存储凭据从部署环境取得。
- 在全新测试目录安装依赖后，可按 README 创建测试账号。集成测试的 [隔离环境](../tests/helpers/isolatedApp.ts) 自动复制代码并创建临时数据。CI 执行策略校验、类型检查、单元测试、集成测试和构建。

## 首批维护工作

| 优先级 | 代码现状及影响 | 下一步 |
| --- | --- | --- |
| 高 | [JSON 存储](../backend/state/jsonState.ts) 每次同步写整份状态。原子替换降低单次写入中断的风险；多个写入进程仍会各自持有一份状态。编译运行时数据目录跟着编译产物所在目录。 | 确认实际部署只有一个写入进程、数据目录持久化，做恢复演练。需要多实例或数据增长时，再按订单和钱包规则设计事务迁移。 |
| 中 | [就绪检查](../backend/observability/readiness.ts) 已区分缓存、可选对象存储和业务数据类型。Railway 的部署探针仍使用存活检查。 | 发布前在隔离站验证真实依赖，再决定是否将部署探针切换为就绪检查。 |
| 低 | [服务入口](../backend/server.ts) 约 620 行，剩下状态加载、认证与钱包辅助函数和服务生命周期；后台路由已全部拆到 `backend/routes/admin*.ts`。 | 钱包辅助函数（调账、加币）可移到 `backend/domain/`，与订单资金逻辑放在一起。 |
| 中 | [周任务](../backend/jobs/settlementCron.ts) 有调度与缓存锁，目前由入口传入的回调只记运行日志。订单超时另由入口的十秒定时器处理。 | 在运营文档和监控上分清两个任务；如果周结算要做业务写入，先定义输入、失败恢复和重复运行的规则。 |
| 中 | [CI](../.github/workflows/ci.yml) 执行接口和构建验收，浏览器测试有独立命令。真实邮件、支付、对象存储和恢复依赖目标环境。 | 给高风险外部链路建立隔离验收清单并留证，再补自动化。 |

本轮测试覆盖已有业务测试、损坏或不可读的数据文件、六个后台报表的基本响应。本地恢复演练还覆盖订单、冻结余额、交易流水和恢复后的退款。数据库迁移、线上配置健康和真实数据卷恢复需在对应环境独立验收。
