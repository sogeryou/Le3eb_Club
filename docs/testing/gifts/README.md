# 卡 E · 隔离验收

2026-12-13。基线 7043a84。使用一次性 JSON 服务和本地种子，未使用线上数据、真实支付或数据库迁移。

## 390 × 844 浏览器实拍

Playwright Chromium 访问真实页面和 API。每个用例使用独立临时服务和虚构昵称 Sami、Noor。正常送礼流程初始 30 赠送、20 已购。先通过接口送 29 朵玫瑰，再从陪玩主页送 2 朵，最后从聊天送 1 朵。余额从 50 降至 18。金币支出截图从上到下为纯已购 1、赠送 1 · 已购 1、纯赠送 29。收礼人的钻石流水不展示付款来源。阿语检查 RTL、返回箭头和金额顺序。未连接外部图片服务，头像使用默认图。

| 界面 | English | العربية | Türkçe |
| --- | --- | --- | --- |
| 主页送礼 | [en](en-profile.png) | [ar](ar-profile.png) | [tr](tr-profile.png) |
| 聊天送礼 | [en](en-chat.png) | [ar](ar-chat.png) | [tr](tr-chat.png) |
| 消息 | [en](en-messages.png) | [ar](ar-messages.png) | [tr](tr-messages.png) |
| 金币支出 | [en](en-payment.png) | [ar](ar-payment.png) | [tr](tr-payment.png) |
| 钻石收入 | [en](en-income.png) | [ar](ar-income.png) | [tr](tr-income.png) |
| 余额不足 | [en](en-shortfall.png) | [ar](ar-shortfall.png) | [tr](tr-shortfall.png) |

余额不足用例以 50 金币选 7 颗星，总价 140，显示还差 90。差额数字独立按从左到右排版。点击主按钮进入钱包，再打开充值套餐，送礼请求数仍为 1，余额仍为 50，未产生支出。测试不购买套餐。

再次打开面板后，调整数量恢复发送。改选 6 朵玫瑰后模拟服务端成功、客户端没有收到响应，重试沿用同一个请求号。最终只有一笔 6 金币的送礼支出，余额 44。

## 复现

```sh
pnpm exec vitest run tests/unit/gift-shortfall.spec.ts tests/integration/gifts.spec.ts
GIFT_CAPTURE=1 pnpm exec playwright test tests/e2e/gifts.spec.ts
```

- 无登录、普通用户收礼、自送、异区、拒审、拉黑、封禁、冻结、风控、注销及退款欠款均应被拒绝。禁止改价、额外金额字段、未知商品、超范围及非整数数量。
- 集成用例向临时存储路径放置同名目录，触发真实落盘失败，确认余额仍为 50、收礼人会话为空。恢复路径后三次并发发送同一请求，预期一次 201 和两次 200，只有一条新消息和两条资金流水。
- 2 颗星共 40 金币，扣赠送 30、已购 10，收礼 40 钻。按充值单追溯已购来源 10 金币、衍生 10 钻，校验七科目。重启后重试返回同一凭据，换参数冲突，后续拒付产生欠款并阻止新消费。
- 三语 E2E 检查两处面板的返回按钮具有本地化名称、透明背景和 44 × 44 像素触控区，能关闭并重新打开。扣款顺序只在钱包说明。流水逐行断言三种扣款来源、隐藏零额和不换行。
- 阿语数词由 QA 跟进母语复核。
