# 注销数据到期清除

> 最后核对：2026-12-30。自动清除默认关闭，开关关着时每天只统计不清除。

注销页和隐私政策对用户的承诺（英 / 阿 / 土三语一致，`tests/unit/account-retention-copy.spec.ts` 校验）：

1. 个人资料在 30 天内删除。
2. 安全与反欺诈记录保留 1 年。
3. 交易与财务记录保留 5 年。

注销生效时（冷静期第 7 天）本人发的聊天、动态、评论、评价正文已替换为删除提示，个人资料字段已清空。本文说的是生效之后，各类剩余数据到期怎么处理。

## 起算日（主人定，2026-12-30）

| 期限 | 起算 | 说明 |
| --- | --- | --- |
| 30 天 | 申请日 + 30 天，且账号已生效 | 最晚期限 |
| 1 年（365 天） | 生效日，或记录自己的日期，取较晚者 | 保留期。生效后才写入的记录从它自己的日期算 |
| 5 年（1826 天） | 同上 | 保留期 |
| 设备封禁 | 封禁创建日 + 1 年 | 注销后封禁已对不上用户，按封禁自己的日期算 |

## 对照表

登记表在 `backend/domain/accountRetention.ts` 的 `RETENTION_CATEGORIES`，每类数据一行。

### 30 天：到期删除

| 编号 | 数据 | 位置 | 动作 |
| --- | --- | --- | --- |
| `profile-identity` | 用户名、邮箱、密码、手机号、生日、国家、头像地址、简介、第三方登录绑定、设备号等 | `users[]` | 复查并删除残留字段，只留编号、注册时间、区、注销记录 |
| `profile-images` | 头像、陪玩封面、游戏截图、本人上传的公会封面 | 本地与对象存储 `uploads/<用户>/…` | 删除文件。仍在使用的公会封面保留 |
| `profile-companion` | 陪玩简介、服务名称和说明、游戏账号、段位 / 区服 / 平台 / 风格、封面、语音问候、拒绝或停用原因 | `companions[]`、`companionGames[]`、`companionServices[]` | 清空资料字段。行留下，因为对方的订单引用这些编号 |
| `profile-applications` | 陪玩申请表、草稿、幂等缓存 | `playerApplications[]`、`playerDrafts[]`、`playerIdempotencyRecords[]` | 删除行 |
| `profile-sessions` | 登录会话、推送设备登记、每日充值额度计数 | `sessions`、`pushDevices[]`、`dailyRechargeLimits` | 删除行 |
| `social-relationships` | 本人发起的关注和拉黑 | `relationships[]` | 删除行。别人对该账号的关注 / 拉黑属于对方，不动 |
| `social-notifications` | 本人收件箱里的社交通知和系统通知 | `socialNotifications[]`、`systemNotifications[]` | 删除行。别人收件箱里的不动 |
| `agency-history` | 公会成员记录（含请假）、申请、收到的邀请、幂等缓存 | `agencyMemberships[]`、`agencyApplications[]`、`agencyInvitations[]`、`agencyWrites[]` | 删除行。公会本身、发给别人的邀请不动 |
| `region-requests` | 改区申请 | `regionRequests[]` | 删除行 |
| `exposure-logs` | 本人的浏览记录，以及本人陪玩主页的曝光记录 | `exposureLogs[]` | 删除行 |

### 1 年：到期删除（审计日志为封存）

| 编号 | 数据 | 位置 | 动作 |
| --- | --- | --- | --- |
| `security-risk-events` | 指向该账号、其充值单、提现单、订单的已处理风险事件 | `riskEvents[]` | 删除行。订单事件在对方账号仍有效时不删 |
| `security-device-bans` | 该账号设备的封禁 | `deviceBans[]` | 删除行。仍有有效账号在用这台设备的不删 |
| `security-moderation` | 本人提交的举报及图片、本人的申诉 | `moderationReports[]`、`moderationAppeals[]`、`uploads/<用户>/reports` | 删除行和文件。别人对该账号的举报属于对方，不动。未结的暂缓 |
| `support-tickets` | 工单、回复、附件图（含客服回复里的图） | `tickets[]`、工单附件目录 | 删除行和文件。未结的暂缓 |
| `security-upload-leftovers` | 上传后没有挂到任何工单或举报上的图 | `uploads/<用户>/tickets`、`uploads/<用户>/reports` | 该账号的工单和举报都清完后删除整个目录 |
| `security-audit-logs` | 与该账号有关、满 1 年的审计日志 | `auditLogs[]` | 封存：日志本身不删不改，校验链不变；只有超级管理员能在后台看到 |

### 5 年：财务行去标识，证据和优惠券删除

金额、编号、时间、状态一律不动，对方用户的订单和流水不受影响。

| 编号 | 数据 | 位置 | 动作 |
| --- | --- | --- | --- |
| `finance-wallet-transactions` | 钱包流水 | `walletTransactions[]` | 说明文字换成固定占位 |
| `finance-recharges` | 充值单 | `rechargeOrders[]` | 清空风控原因 |
| `finance-withdrawals` | 提现单 | `withdrawalRequests[]` | 清空后台备注和打款参考号 |
| `finance-orders` | 本人下的订单 | `orders[]` | 清空下单请求号和签名 |
| `finance-order-evidence` | 本人写的争议理由和异常说明、本人上传的争议附件、本人提交的完成证明图 | `orders[]`、订单证据目录 | 删除文字和文件。对方写的和传的不动 |
| `finance-coupons` | 发给该账号的优惠券 | `couponGrants[]` | 删除行 |

### 长期保留（不含个人信息）

| 编号 | 数据 | 说明 |
| --- | --- | --- |
| `content-placeholders` | 聊天、动态、评论、评价的占位行 | 正文在注销生效时已清。预演报告里这一行若不为 0，说明有正文残留，需要排查 |
| `account-tombstone` | 账号空壳行 | 只有随机编号、注册时间、区、注销记录 |
| `finance-ledger` | 资产账本、批次、分配边、欠款、余额 | 账本只追加、不可改，本功能不碰 |

### 待接

| 编号 | 数据 | 状态 |
| --- | --- | --- |
| `payout-account-saved` | 用户记住的提现收款账户 | 登记位已留，等字段确定后填期限和动作 |
| `payout-account-withdrawal-snapshot` | 提现单里保存的收款账户快照 | 同上 |

接入方法：在 `RETENTION_CATEGORIES` 里把对应行的 `plan` 填上（数出到期条数、给出清除动作），`status` 改为 `ACTIVE`。预演、暂缓、重跑、汇总都自动覆盖。

## 暂缓

出现下列任一情况，该账号本轮所有类别都不清。原因记在账号的注销记录上（`deletion.retention.hold`）并写一条审计；情况消失后下一轮自动继续。

| 原因代码 | 含义 |
| --- | --- |
| `OPEN_DISPUTE` | 作为买家或陪玩有争议中的订单 |
| `UNSETTLED_ORDER` | 有未完成、未结算或资金仍冻结的订单 |
| `OUTSTANDING_DEBT` | 有未还清的退款欠款，或余额为负 |
| `UNPAID_WITHDRAWAL` | 有待审核或已批准未打款的提现 |
| `PENDING_PAYMENT` | 有待确认的充值 |
| `OPEN_RISK_EVENT` | 有未处理的风险事件或注销冲突 |
| `ADMIN_RETAIN` | 管理员标了保留 |

未结的举报、申诉、工单只暂缓它们自己，不拦其他类别，在汇总里计入 `deferredItems`。

## 运行

- 服务启动时和之后每 24 小时跑一轮。
- 开关 `ACCOUNT_RETENTION_PURGE_ENABLED` 默认 `false`：只统计（预演），不改任何数据和文件。设为 `true` 后才清除。
- 顺序：先删文件，再在一次原子写入里改状态。文件删除失败时对应的行不动，下一轮重试。中断后重跑是安全的：每一类都重新按当前数据计算，已清的不会再算。
- 每轮写一条汇总到数据目录的 `retention-runs.json`（保留最近 200 条）。汇总只有数量：账号数、各类到期条数、已清条数、暂缓原因计数、最旧快照天数。没有账号编号、名字、文字或文件名。
- 每个被清的账号写一条审计 `ACCOUNT_RETENTION_PURGED`（只含请求号和各类条数）。

打开开关前：先看几天预演汇总（`GET /api/admin/account-deletion/retention` 的 `runs`，或调用预览接口），确认各类数量合理、没有意外的暂缓，再由主人决定开启。后台页面还没有做，目前只有接口。

接口、字段和错误码见[账号注销技术文档](wiki/account-deletion/tech.md#到期清除)。

## 已知限制

- 注销生效后才被封禁的设备，无法再和该账号对上（设备号已清），这类封禁不会被本功能清除。
- 本功能上线前就已生效的注销账号，没有保留设备封禁的对应关系，其设备封禁同样不会被清除。
- 30 天时已删除的记录（如公会申请），其审计日志若不带账号编号，1 年后不会被封存。
- 备份、快照、对象存储历史版本不由本功能改写，需要按运营说明另行处理。
