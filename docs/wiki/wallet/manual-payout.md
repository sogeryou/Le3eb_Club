# 人工提现登记

服务不连接转账渠道，不发起付款。审批与付款分离。审批通过后钻石仍冻结，操作员须先核对账户和原单，再在付款前执行检查。付款前检查既不预留资金，也不具备外部付款互斥能力。由同一名操作员跟进一笔外部转账，状态不明时先核对渠道记录。

## 后台接口

以下均为 `POST /api/admin/operations/withdrawals/:id/` 下的动作，仅非收款人本人且具备 SUPER_ADMIN 身份的管理员可执行。时间为 Unix 毫秒。每次生效写操作日志。

| 动作 | 请求 | 前置状态 | 结果 |
| --- | --- | --- | --- |
| payout-check | 空对象 | APPROVED | 检查预扣、审批、欠款和风控，不改变状态 |
| mark-paid | orderRef、paidAt（原请求字段，保存为 sentAt） | APPROVED | IN_TRANSIT，登记已经发出的转账，保留冻结 |
| confirm-paid | orderRef、confirmation 为 RECEIVED 或 CHAIN_SUCCESS | IN_TRANSIT | PAID，扣除冻结钻石，记录 paidAt、paidBy 和确认方式 |
| fail-unsent | confirmation 为 NOT_SENT、reason | APPROVED，未发出且无凭证 | FAILED_NOT_SENT，原额退钻 |
| confirm-return | 原 orderRef、confirmation 为 RETURNED、reason | IN_TRANSIT，确认全额退回 | FAILED_RETURNED，原额退钻 |

转账单号或链上交易号去除首尾空白后为 1 至 128 个英数字或下划线、点、冒号、连字符。记录 sentBy 和 sentAt，时间不得早于审批或晚于当前时间。跨单查重同时检查原文和 orderRefFingerprint（去除首尾空白后的 UTF-8 SHA-256 小写十六进制）。存量单无指纹时仍比较旧单号。保留凭证去重，不在日志重复存凭证。失败记录 failedAt 和 failedBy，reason 去空白后 1 至 500 字，作为 adminNote 向申请人展示，并同写 WITHDRAWAL_FAILED 站内通知。不得填写内部信息。失败不计入滚动七天次数，待到账和已付均计入。已付不可退钻。

同参数重复登记当前结果不重复记账。无权限或本人操作返回 403，单据不存在 404，参数不合法 422，状态、凭证冲突或历史账目需核对返回 409。网络中断后先查状态和渠道，禁止重复转账。

风控或欠款期间禁止新审批通过和新打款，已发生的转账、到账和退回仍应据实登记。风控不因退钻解除。退款和拒付只触发人工复核提示，不自动改变提现状态。后台列表按当前区域返回 overdueCount、manualReviewCount，独立于筛选和分页。待到账超过10 天（严格大于 240 小时）时 overdue 为真。manualReview 表示需核查限制、欠款、退款或拒付。列表刷新时重新计算。本人提现记录显示状态、sentAt、failedAt 和失败原因，不返回凭证和操作员。

## 迁移与回退

业务存储保持 JSON v17，新增状态和可选字段，不改写历史凭证或既有已付记录。仅支持单写，先停旧服务、备份并核对冻结与账本，再启动新服务。多实例未验收。

PostgreSQL 镜像先应用 20261230170000_manual_payout，再使用配套导入工具。回退前停写并核对在途转账，已产生新数据时保留兼容读写的版本和字段，暂停登记，禁止覆盖账本或仅改状态。仅当未产生新状态、通知和字段时可回退旧服务，在维护窗口执行同目录 rollback.sql 并同步迁移记录。

同一位有权操作的非收款人超级管理员可以分步登记与确认。后台须配套展示中间状态和独立确认动作后再一并发布。

## 收款资料核对

网页申请需在提交前再次确认收款账户。后台列表仅显示掩码，操作员点击查看详情后核对收款方式与单号，离开时关闭详情。
