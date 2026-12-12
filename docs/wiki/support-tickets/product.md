# 客服工单与站内通知 · 产品文档

> 状态：用户端已上线代码；客服后台只有接口、没有页面 · 最后核对：main a8062f7（2026-12-12）

## 一句话说明

用户在「反馈与支持」里选问题类型、写描述、附截图提交工单；客服回复或把工单标记已解决时，用户会在通知中心的「SYSTEM」标签收到站内通知，点进去直接看到这张工单。

## 给谁用

- 所有登录用户（玩家、陪玩）：提交问题、跟进回复。
- 客服 / 运营：查看工单、分配、回复、标记已解决（目前只能通过接口操作，后台页面待做）。

## 用户能做什么（按场景）

1. **进入**：底部「Me（我的）」→「Feedback」，打开「Feedback & Support（反馈与支持）」页，有两个标签：「Submit Feedback（提交反馈）」和「My Feedback（我的反馈）」。
2. **提交反馈**：
   - 选反馈类型（必选）：充值、提现、订单、注册、私信、送礼、卡顿/性能。
   - 选发生日期（可选）。
   - 写问题描述（必填，最多 5000 字，有字数计数）。
   - 加截图（可选，最多 3 张，JPEG/PNG/WebP，每张 ≤5 MB）。
   - 提交后自动跳到「我的反馈」，提示「Feedback submitted」。
3. **我的反馈**：列表按最近更新排序，显示类型、状态（待处理 / 处理中 / 已解决）、回复数、图片数。可刷新。
4. **工单详情**：看自己的原始描述和截图、客服回复（标「Support」）、自己的追加回复（标「You」）。点图片可放大预览。
5. **追加回复**：工单未解决时，可在详情底部继续写文字和/或附最多 3 张图，「Send Reply」。
6. **已解决**：详情顶部显示「This ticket has been resolved」，不能再回复；如还需要帮助，点「Submit New Feedback」重新提交。
7. **通知中心**：顶部铃铛（有未读系统通知时显示红点）→ 通知页，三个标签「ORDER / SOCIAL / SYSTEM」。「SYSTEM」里是工单通知：
   - 「Support replied to your ticket」（客服回复了，附回复内容前 140 字预览）
   - 「Your support ticket was resolved」（工单已解决）
   - 点一条：标为已读并跳到对应工单详情；右上角可「全部已读」。

## 业务规则

1. 工单状态只有三种：**待处理（OPEN）→ 处理中（ASSIGNED）→ 已解决（RESOLVED）**。客服第一次回复时，工单自动变成处理中。
2. 已解决的工单不能再回复、不能重新分配、不能重复解决；没有「重新打开」。用户需要时提交新工单。
3. 用户只能看到、回复自己的工单；附件也只有工单本人和客服能看。
4. 用户追加回复**不会**给客服发通知（客服侧没有通知机制）；只有客服回复、客服标记解决会通知用户。
5. 客服标记解决时可以附一段说明和图片，这段说明会作为一条客服回复显示在工单里。
6. 每张上传的图片只能用一次（不能挪到别的工单）。
7. 反馈类型在系统里存为固定代码（如 RECHARGE），显示时按用户当前语言翻译；发生日期会附在描述末尾一并保存。
8. 客服后台的工单列表可以按区（阿语 / 土耳其语 / 英语 / 未落区）和状态筛选。
9. 截图存储需要配置私有存储；如果存储没配好，上传会失败并提示「图片上传暂不可用」。

## 三种语言 / 三个区的差异

- 页面、类型名、状态名、通知标题全部有英语、阿语、土耳其语三套（`ticketCopy`），阿语右到左；验收截图三语齐全。
- 工单内容（用户和客服写的文字）不翻译。
- 工单本身不按区隔离，用户在任何区都能提交；只有客服后台列表可以按区筛选。

## 异常和边界情况

| 情况 | 用户看到什么 |
| --- | --- |
| 图片格式或大小不对 | 「Choose JPEG, PNG, or WebP images up to 5 MB each.」 |
| 超过 3 张 | 「You can attach up to 3 images.」 |
| 图片存储没配置 | 「Image uploads are currently unavailable. Please try again later.」 |
| 上传失败 | 「Could not upload the image. Try again.」 |
| 回复时工单刚好被解决 | 「This ticket is already resolved and cannot receive new replies.」 |
| 列表加载失败 | 「Could not load your feedback. Try again.」+ Retry |
| 详情加载失败 | 「Could not load ticket details. Try again.」 |
| 还没有工单 | 「No feedback tickets yet」 |
| 还没有客服回复 | 「No support replies yet. We will notify you once support responds.」 |
| 没有系统通知 | 「No system notifications yet.」 |
| 其他失败 | 「Could not complete the request. Try again.」 |

## 还没做 / 已知限制

- **客服后台没有工单页面**：分配、回复、解决只能调接口（主人定：后台管理页以后统一再做，2026-12-11/12）。
- 通知只有站内，没有邮件 / App 推送。
- 系统通知目前只有两种（工单回复、工单解决）；审核下架、申诉结果等不会进系统通知。
- 通知页「ORDER」标签暂时是空的（订单通知没有接入）。
- 铃铛红点只看系统通知，社区通知（点赞、评论）未读不会点亮红点。
- 没有工单评价（满意度）、没有自动关闭、没有 SLA 提醒。
- 用户不能撤回或删除工单。

## 相关文档

- 验收截图：`docs/testing/tickets/screenshots/`（提交、我的反馈、详情回复、已解决、通知，三语）
- [后台](../admin/product.md)、[社区与关系（社区通知）](../community/product.md)、[审核与举报](../moderation/product.md)
- 技术文档：[tech.md](tech.md)
