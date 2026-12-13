# 卡 E · 隔离验收

2026-12-13。基线 7043a84。使用一次性 JSON 服务和本地种子，未使用线上数据、真实支付或数据库迁移。

## 390 × 844 浏览器实拍

Playwright Chromium 访问真实页面和 API。每种语言先从陪玩主页送 2 朵玫瑰，再从聊天送 1 朵，随后分别打开买家金币流水和陪玩钻石流水。三语复用同一组账户，余额从 50 降至 41。阿语检查 RTL、返回箭头和金额顺序。未连接外部图片服务，头像使用默认图。

| 界面 | English | العربية | Türkçe |
| --- | --- | --- | --- |
| 主页送礼 | [en](en-profile.png) | [ar](ar-profile.png) | [tr](tr-profile.png) |
| 聊天送礼 | [en](en-chat.png) | [ar](ar-chat.png) | [tr](tr-chat.png) |
| 消息 | [en](en-messages.png) | [ar](ar-messages.png) | [tr](tr-messages.png) |
| 金币支出 | [en](en-payment.png) | [ar](ar-payment.png) | [tr](tr-payment.png) |
| 钻石收入 | [en](en-income.png) | [ar](ar-income.png) | [tr](tr-income.png) |

## 复现

```sh
pnpm exec vitest run tests/integration/gifts.spec.ts
GIFT_CAPTURE=1 pnpm exec playwright test tests/e2e/gifts.spec.ts
```

- 无登录、普通用户收礼、自送、异区、拒审、拉黑、封禁、冻结、风控、注销及退款欠款均应被拒绝。禁止改价、额外金额字段、未知商品、超范围及非整数数量。
- 集成用例向临时存储路径放置同名目录，触发真实落盘失败，确认余额仍为 50、收礼人会话为空。恢复路径后三次并发发送同一请求，预期一次 201 和两次 200，只有一条新消息和两条资金流水。
- 2 颗星共 40 金币，扣赠送 30、已购 10，收礼 40 钻。按充值单追溯已购来源 10 金币、衍生 10 钻，校验七科目。重启后重试返回同一凭据，换参数冲突，后续拒付产生欠款并阻止新消费。
- 人工验收关注三语文本、两个入口、返回关闭、收礼人的未读提醒、零值桶与流水清晰度。Claude 界面验收、Antigravity QA 和主人审核由协调者安排。
