# 聊天 · 产品文档

> 状态：已上线代码 · 最后核对：main f190b10（2026-12-15）

## 一句话说明

用户和陪玩、或互相关注的好友之间一对一发文字私信；聊天页里同时显示双方之间的订单进度和订单操作。

## 给谁用

- 玩家：下单前咨询陪玩、下单后和陪玩沟通。
- 陪玩：接单、和买家沟通。
- 互相关注的好友：直接私聊。

## 用户能做什么（按场景）

1. **看会话列表**：底部导航「Messages」页顶部有两个等宽标签：Messages / Orders。Messages 每行显示对方头像、昵称、最后一条消息的时间和内容；有未读时行尾有一个圆点、最后一条消息加粗（不显示未读数字和订单状态徽章）。有未读或新订单时 Messages 标签上有红点。没有会话时显示「No messages yet」。
2. **好友**：消息页不再有 Friends 标签（主人定，2026-12-15，原型 v4）。互相关注的人在右上角「Contacts」页的 Friends 标签里。
3. **订单列表**：「Messages」→「Orders」标签，就是订单列表（见[订单](../orders/product.md)）。
4. **从陪玩主页发起聊天**：陪玩主页底部的聊天按钮。
5. **从订单发起聊天**：订单列表或下单成功页里的「聊天」，直接进入与对方的会话。
6. **发消息**：输入框最多 2000 字，回车发送，Shift+回车换行。只支持文字。
7. **看历史**：进入会话默认显示最近 50 条，往上有「Load older messages」加载更早的。
8. **订单进度**：会话里会插入系统行，如「Order placed / Order accepted / Service started / Order completed / Order cancelled」等；顶部订单面板可以直接做订单操作（接单、开始、确认完成等），或跳到订单详情。
9. **拉黑 / 解除拉黑**：会话顶部菜单里可拉黑对方（会先弹确认，说明拉黑后果）。

## 业务规则

1. 会话总是一对一，同一对用户只有一个会话（不管从陪玩主页、订单还是好友列表进入，都是同一个）。
2. 能新建会话的情况：对方是已审核通过的陪玩；或双方有订单；或双方**互相关注**。
3. 不能和自己聊；对方已注销或不存在时不能新建。
4. **只能和同区的人新建会话**。分区前已经存在的跨区会话：双方都还能看，但不能再发消息（就算有进行中的订单也不行）。未落区的账号不能发消息。（见[分区](../regions/product.md)）
5. **拉黑后**：双方都不能再发消息，会话变成只读，输入框换成「Messaging is unavailable.」。拉黑状态下不能通过陪玩主页/好友新建会话，但可以从订单进入查看。
6. 被后台封禁私聊能力（PRIVATE_CHAT）、账号冻结、或正在注销冷静期的用户不能发消息、不能新建会话。
7. **注销用户的消息处理**（主人确认，见注销设计文档，2026-12-11）：注销执行时，该用户发过的所有消息正文被清除，只保留「消息已删除」标记、顺序和时间；对方发的消息保留。对方看到的是「Deleted account」和「Message removed after account deletion」。会话变为只读。注销申请被取消时聊天数据不做任何改动。
8. 已读：打开会话并且页面在前台时，自动把读到的位置上报；未读数只算对方发来的消息。
9. 网络重发不会产生重复消息（每条消息带客户端编号，重试返回原消息）。

## 三种语言 / 三个区的差异

- 界面文案英语、阿语、土耳其语三套，阿语右到左；消息内容原样显示（按内容自动判断方向），不翻译。
- 时间分隔标签按当前语言格式化。
- 注销提示「Deleted account / Message removed after account deletion」三语都有。
- 区的影响见规则 4：只能同区新建会话。

## 异常和边界情况

| 情况 | 用户看到什么 |
| --- | --- |
| 会话列表加载失败 | 「Could not load conversations.」+ Retry |
| 会话打开/刷新失败 | 「Could not open or refresh the conversation.」+ Retry |
| 发送失败 | 「Could not send. Your draft is kept; try again.」（草稿保留） |
| 加载更早消息失败 | 「Could not load older messages.」 |
| 被拉黑 / 对方注销 / 跨区旧会话 | 输入框位置显示「Messaging is unavailable.」 |
| 空会话 | 「Start the conversation with a message.」 |
| 订单操作失败 | 「Could not update the order. Check its status and try again.」 |

## 还没做 / 已知限制

- 只有文字：不支持图片、语音、表情包、文件。
- 没有实时推送：列表和会话每 4 秒轮询一次；App 推送通知未做。
- 不能撤回或删除单条消息。
- 没有群聊（后台有 GROUP_CHAT 封禁项，但群聊功能不存在）。
- 没有消息搜索、置顶、免打扰。
- 拉黑时从订单进入的会话也不能发消息，只能通过订单面板处理订单。

## 相关文档

- [分区说明](../../user-regions.md)、[分区板块](../regions/product.md)
- [注销设计（含聊天处理）](../../superpowers/specs/2026-12-11-account-deletion-design.md)、[账号注销](../account-deletion/product.md)
- [社区与关系（关注/好友/拉黑）](../community/product.md)、[订单](../orders/product.md)
- 技术文档：[tech.md](tech.md)
