# 前端改版 v4 第 5 批截图

钱包 / 我的 / 设置 / 注销 / 确认下单。手机宽度 390px，英语（en）、阿语 RTL（ar）、土耳其语（tr）各一套。

生成方式（一次性本地后端 + 本地种子账号，不碰任何真实数据）：

```
pnpm exec playwright test -c scripts/frontend-v4-b5/playwright.config.ts
```

| 文件 | 内容 |
| --- | --- |
| `01-me-*.png` | 「我的」页，Settings 行是标准齿轮图标 |
| `02-wallet-*.png` | 钱包：只有余额数字（没有 Available coins 标签），金币包直接在本页，没有 Recharge Coins 入口 |
| `03-settings-*.png` | 设置页，通知下面新增 My reports |
| `04-my-reports-*.png` | 点 My reports 弹出的举报记录 |
| `05-account-deletion-*.png` | 注销页：金币一个总数 + Diamond balance |
| `06-order-confirm-*.png` | 确认下单：价格摘要没有 Discount 行 |
| `07-wallet-recharge-closed-*.png` | 充值关闭（线上状态）的钱包：金币包置灰、点不动，下面一行「真实充值暂不可用」 |
| `08-my-reports-long-*.png` | 举报记录很多时：列表在弹层里滚动，关闭按钮一直看得见 |
