# PR #53 财务对账复验

[个人账本与平台汇总截图](screenshots/admin-user-ledger-zh.png)和[隔离源记录](screenshots/reconciliation.json)来自同一次 Playwright 运行。取数见 `tests/e2e/asset-ledger.spec.ts`，测试从实际后台请求读取 range、summary，从同一临时 JSON 存储摘取业务单、兼容流水和个人分录。旧截图未留源文件，以下编号与时间以复拍为准。

## 全平台近 30 天

`admin/AdminWorkbench.tsx` 传入 UTC 2026-11-12 10:39:38.716 至 2026-12-12 10:39:38.716，含首尾。以下为 2026 年 UTC 时间，截图为 UTC+8。A、B 分别代表 local_buyer_1 和 local_buyer_2。测试汇率每美元 50 金币。

| 时间 | 账号 | 源单 | 状态或类型 | 计入汇总 |
|---|---|---|---|---|
| 12-05 10:38:57.331 | A | purchase-0 | REFUNDED | 原充值 $2 / 100 金币，排除 |
| 12-05 10:38:57.331 | B | purchase-1 | REFUNDED | 原充值 $2 / 100 金币，排除 |
| 12-05 10:38:57.332 | A | completed-0 | COMPLETED | 订单 80 金币 |
| 12-05 10:38:57.332 | B | completed-1 | COMPLETED | 订单 80 金币 |
| 12-05 10:38:57.333 | local_player_pubg | completed-0、completed-1 | INCOME | 两笔各 80 钻石 |
| 12-12 10:39:26.331 | B | purchase-1 | REFUND | −100 金币，取绝对值 |
| 12-12 10:39:30.191 | A | purchase-0 | REFUND | −100 金币，取绝对值 |
| 12-12 10:39:35.279 | A | order_d4n8orxk3 | SUCCESS | $1 / 50 金币 |
| 12-12 10:39:36.797 | A | order_spa1880d6 | SUCCESS | $1 / 50 金币 |

`backend/routes/adminAccess.ts` 的 reconciliation 接口不接收个人账本筛选。充值按 rechargeOrders.timestamp 和当前 SUCCESS 状态累加 amount，合计 $2.00。退款按 walletTransactions.timestamp 累加 REFUND 与 STORE_REFUND 绝对值，合计 200 金币，其中商店通知 0。收入兼容字段 totalIncomeCoins 对应此批 INCOME 的 160 钻石，已纠正数值单位。当前欠额 1 人 80 金币来自 B 的钱包快照。

旧订单合计 0 是漏算。两条隔离订单都没有 completedAt 和 updatedAt，旧逻辑将时间替换成 0，均落在窗口外。改用与运营报表共用的 reportTime，依次取 completedAt、updatedAt、createdAt，两单按创建时间计入，合计 160 金币。回退时间只能近似缺失的完成时间。

## A 的完整个人账本

`backend/routes/assetLedger.ts` 按用户读取 assetLedgerEntries，截图未设置起止日期。退款保留原始入账。

- 序号 1、11、13 入账 100 + 50 + 50 = 200 金币。序号 2 订单扣 80，序号 4 赠送 30。
- 序号 10 退款 100，回收原批次 20，余下 80 转为欠额。序号 12、14 分别自动偿还 50、30。
- 可用已购 200 − 80 − 20 − 50 − 30 = 20，赠送 30，欠额 80 − 50 − 30 = 0。B 的订单、退款与陪玩收入均不在 A 的账本内。

## 注销与权限

普通会话从设置进入注销，英、阿、土三语点击客服按钮均打开工单表单，见同目录 screenshots 下的 deletion-support-ticket 图片。集成测试另验证欠额账号可创建并查看本人新工单。FROZEN 或 RISK_HOLD 重新登录仅得 10 分钟 request-deletion 凭证，工单列表、详情、新建及追问均为 401，客服入口为 mailto:support@le3eb.club，需要本机邮件客户端。更改账号状态后旧普通凭证失效，解除限制后需要重新登录。冷静期登录仅提供撤销能力，到期欠额进入冲突队列。移动端通过 Web 处理注销。

## 会话复验

`tests/integration/asset-ledger.spec.ts` 在两份独立临时存储上分别登录并获取 JWT 和旧版会话。初始可用 50 金币，含 20 已购、30 赠送。两个凭证各用新请求号发起一笔 7 金币订单。读请求包括会话、钱包、工单列表和注销预览。

| 场景 | 普通凭证读请求 | 下单 | 可用余额 / 新冻结 | 刷新 |
|---|---|---|---|---|
| 56f80b6 冻结 | 200 | 403 ORDER_ACTION_BLOCKED | 50 / 0 | 401 |
| 56f80b6 风控暂挂 | 200 | 两笔均 201 | 50 → 43 → 36 / 14 赠送 | 401 |
| 修复后冻结或风控暂挂 | 401 | 401 | 50 / 0 | 401 |

旧版暂挂账号发生的是订单预扣，未完单结算。修复后逐项比较钱包、钻石、订单、钱包流水、七科目分录、批次、分配边及欠额单，均无变化。重启载入未轮换版本的旧快照也拒绝普通凭证。解除限制不恢复旧会话或未使用过的旧刷新凭证，重新登录后可刷新并正常下单。两种受限状态的专用凭证均可走无欠额注销申请和冷静期撤销，撤销后仍保留原限制，见 `tests/integration/account-deletion.spec.ts`。

## 阿语金额

在 390 × 844 Chromium 上，56f80b6 的已购行原本使用行内 bdi，实测负号、8、0 的横坐标依次为 258.11、264.73、274.23 CSS 像素，本机未复现尾随负号。现由钱包、流水和注销页共用独立 LTR 行内块。E2E 用 Range 检查实际字符横坐标递增，并断言方向与隔离样式。参见[已购 −80](screenshots/purchased-debt-ledger-ar.png)、[还款后 −30](screenshots/purchased-repay-partial-ar.png)、[钱包全页](screenshots/wallet-debt-ledger-ar.png)和[注销预览](screenshots/deletion-blocked-debt-ar.png)。
