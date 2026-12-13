# 端内界面简化 · 截图

拍摄方式：隔离的本地后端（`tests/helpers/isolatedApp`）和本地测试账号，手机宽 390px。脚本是 `scripts/ui-simplify/capture.spec.ts`：

```sh
SHOT_PHASE=before pnpm exec playwright test -c scripts/ui-simplify/playwright.config.ts   # 改前（在改动前的提交上跑）
SHOT_PHASE=after  pnpm exec playwright test -c scripts/ui-simplify/playwright.config.ts   # 改后
```

命名：`{条目}-{画面}-{语言}-{before|after}.png`，语言是 `en`、`ar`（从右到左）、`tr`。

| 条目 | 画面 | 看什么 |
|---|---|---|
| 01 | `login`、`reset-password`、`register-profile` | 没有语言下拉 |
| 02 | `password-rule` | 密码规则提示为 8–20 位 |
| 03 | `set-password` | 没有紫色说明框 |
| 04 | `settings`、`region-page` | 账户组里的「社区地区」行和子页面 |
| 05 | — | 地区审核不变，没有截图 |
| 06 | `wallet` | 可用金币 + 「购买 · 赠送」一行 |
| 07 | `wallet-debt` | 余额下一行欠款提示（含「新充值自动还款」），没有负数、徽章和红框。改前是 #53 合入前的 main；#53 合入时的钱包（红框 + 扣款顺序）见 `docs/testing/asset-ledger/screenshots` 在 main 7043a84 的版本 |
| 08 | `account-deletion` | 返回箭头 + 标题，验证码旁的文字按钮，三行平铺余额 |
| 08 | `account-deletion-debt` | 有退款欠款时：一行提示，末尾「联系客服」文字链接，没有提示框。改前取自 #53 合入时的实拍（main 7043a84 的 `docs/testing/asset-ledger/screenshots/deletion-blocked-debt-*.png`，欠额 80）；改后为 Omar Saleh，欠额 300。阿语「العملات المشتراة」一行的放大图 `08-account-deletion-debt-ar-after-amount-zoom.png`：显示 -300；脚本断言该值在 `bdi[dir=ltr]` 里、textContent 为 -300、字符从左到右排列 |
| 09 | `community-feed`、`post-comments` | 已注销账号的帖子和评论不出现，评论数不计入 |
| 10 | `feedback-list` | 平铺行：类别、摘要、状态、时间 |
| 11 | `ticket-detail` | 聊天式对话，底部一行字 + 「重新提交」 |
| 12 | `system-notifications` | 工单通知没有类别标签和「点击查看」 |
| 13 | `author-feed`、`system-notifications`、`removed-post-detail` | 动态流里没有下架框；通知中心有下架通知；点开是帖子详情和申诉入口 |
| 14 | `restored-post` | 申诉通过的帖子正常显示，没有徽章 |
| 15 | `community-header` | 「+」图标按钮 |

测试数据用的是普通人名（Layla Haddad、Omar Saleh、Yusuf Kaya、Mert Demir、Sara Nasser 等）。Sara Nasser 的账号被标为已注销，用来看第 9 条。
