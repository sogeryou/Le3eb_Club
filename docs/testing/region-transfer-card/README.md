# 运营转区卡片验收（文案与排版）

仅使用隔离环境和本地种子账号。为了让汇率有内容可看，测试给土语区配了不同的区价（`REGION_PRICES_JSON`：2 美元扣渠道费后到账 127 金币），阿语区用全局价（1 美元到账 100 金币），所以阿语区 → 土语区是 100 → 63。

卡片语言：界面语言为阿语 / 土语时跟随界面语言；否则浏览器首选语言是中文显示中文，其余显示英文。

| 场景 | English | العربية · RTL | Türkçe | 中文 |
| --- | --- | --- | --- | --- |
| 预览成功（汇率 + 两区单价依据） | [EN](preview-en.png) | [AR](preview-ar.png) | [TR](preview-tr.png) | [中文](preview-zh.png) |
| 失败：有退款欠款 | [EN](failed-debt-en.png) | [AR](failed-debt-ar.png) | [TR](failed-debt-tr.png) | [中文](failed-debt-zh.png) |
| 失败：有未完成订单 | [EN](failed-pending-en.png) | [AR](failed-pending-ar.png) | [TR](failed-pending-tr.png) | [中文](failed-pending-zh.png) |
| 失败：预览后数据变了 | [EN](failed-changed-en.png) | [AR](failed-changed-ar.png) | [TR](failed-changed-tr.png) | [中文](failed-changed-zh.png) |
| 失败：预览过期 | [EN](failed-expired-en.png) | [AR](failed-expired-ar.png) | [TR](failed-expired-tr.png) | [中文](failed-expired-zh.png) |

阿语手机宽度（390px）：[预览](mobile-ar-preview.png) · [用户下拉里看得到用户名](mobile-ar-user-field.png) · [失败提示](mobile-ar-failed-debt.png)

四种失败都是服务端真实返回的：欠款用户是充值后送礼再被拒付；未完成订单是一笔待接单订单；数据变化是预览后后台加了 1 个金币；过期是把浏览器拿到的有效期改成过去的时间后再确认，由服务端拒绝。

本目录取代 [单余额验收](../unified-coins/README.md) 里的三张 `transfer-*.png`（那三张是改版前的卡片）。

复现命令为 `REGION_CAPTURE_EVIDENCE=1 pnpm test:e2e tests/e2e/region-transfer-card.spec.ts --workers=1`。
