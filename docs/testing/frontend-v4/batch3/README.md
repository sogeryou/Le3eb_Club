# 前端改版 v4 · 第 3 批（订单和消息）截图

拍摄方式：隔离的本地后端（`tests/helpers/isolatedApp`）和本地测试账号，手机宽 375px。脚本就是这批的端到端测试，带上开关即同时出图：

```sh
FRONTEND_V4_CAPTURE=1 pnpm exec playwright test tests/e2e/orders-redesign.spec.ts
```

命名：`{画面}-{语言}.png`，语言是 `en`、`ar`（从右到左）、`tr`。

| 画面 | 看什么 |
|---|---|
| `messages` | 消息页顶部两个等宽标签 Messages / Orders；会话行是头像、名字、时间、最后一条消息；未读时消息加粗、行尾和 Messages 标签上各有一个圆点 |
| `orders-tab` | 消息页的 Orders 标签：买家只有 My orders，不显示待接单；状态用 All / Ongoing / Disputing / Completed 筛选；时间是 `2026/12/15 01:07` |
| `customer-orders` | 陪玩从 Player Center 进入同一个列表的 Customer orders：每行有客户名字，待接单的带 Accept / Decline |
| `decline-confirm` | 点 Decline 先弹二次确认（只拍了英语） |
| `order-detail` | 订单详情：对方名字和 ID（可复制）、聊天入口、五步进度、明细从 Order ID 到 Order time / Service start / Service end，操作按钮固定在底部 |
| `order-detail-screenshot` | 同一页滚到底：完成截图排在最后 |
| `order-completed` | 已完成的订单：三个时间都有值，下面是评价 |
| `date-range` | Purchase History 的日期范围面板：Start Date / End Date、Reset / Apply |
| `date-range-reversed` | 开始日期晚于结束日期：日期滚轮里出现提示，Confirm 不可点 |
