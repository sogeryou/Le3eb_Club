# 前端 v4 · 第 4 批：申请陪玩和服务表单 · 390 × 844 实拍

Playwright Chromium，临时 JSON 数据目录，每种语言新注册一个测试账号。重新生成：

```
pnpm exec playwright test -c scripts/frontend-v4-b4/playwright.config.ts
```

| 页面 | English | العربية (RTL) | Türkçe |
|---|---|---|---|
| 第 1 步：选择游戏 | [en](01-apply-step1-game-en.png) | [ar](01-apply-step1-game-ar.png) | [tr](01-apply-step1-game-tr.png) |
| 第 2 步：游戏配置（Platform 一行、Play style 自行输入） | [en](02-apply-step2-config-en.png) | [ar](02-apply-step2-config-ar.png) | [tr](02-apply-step2-config-tr.png) |
| Platform 底部弹层 | [en](03-apply-platform-sheet-en.png) | [ar](03-apply-platform-sheet-ar.png) | [tr](03-apply-platform-sheet-tr.png) |
| 第 3 步：录音一行、封面铺满 | [en](04-apply-step3-voice-cover-en.png) | [ar](04-apply-step3-voice-cover-ar.png) | [tr](04-apply-step3-voice-cover-tr.png) |
| 服务表单（空） | [en](05-service-form-new-en.png) | [ar](05-service-form-new-ar.png) | [tr](05-service-form-new-tr.png) |
| 服务表单（已填） | [en](06-service-form-filled-en.png) | [ar](06-service-form-filled-ar.png) | [tr](06-service-form-filled-tr.png) |
| 第 4 步：服务行（铅笔编辑图标、单位） | [en](07-apply-step4-services-en.png) | [ar](07-apply-step4-services-ar.png) | [tr](07-apply-step4-services-tr.png) |
| 删除服务二次确认 | [en](08-apply-delete-service-en.png) | [ar](08-apply-delete-service-ar.png) | [tr](08-apply-delete-service-tr.png) |
| 申请审核中 | [en](09-apply-pending-en.png) | [ar](09-apply-pending-ar.png) | [tr](09-apply-pending-tr.png) |

独立验收后修的几处（同一条命令生成）：

| 页面 | English | العربية (RTL) | Türkçe |
|---|---|---|---|
| 第 1 步：搜索无结果时有提示，不再是空白 | [en](10-apply-step1-no-results-en.png) | [ar](10-apply-step1-no-results-ar.png) | [tr](10-apply-step1-no-results-tr.png) |
| Play style：输入 3 个家庭组合表情（21 个码点），保留完整的 2 个，不切坏 | [en](11-apply-play-style-emoji-en.png) | [ar](11-apply-play-style-emoji-ar.png) | [tr](11-apply-play-style-emoji-tr.png) |
| 必填提示：在上一条提示快到时出现，2 秒后仍在显示 | [en](12-service-form-required-toast-en.png) | [ar](12-service-form-required-toast-ar.png) | [tr](12-service-form-required-toast-tr.png) |
| Player Center：返回按钮 44×44 | [en](13-player-center-en.png) | [ar](13-player-center-ar.png) | [tr](13-player-center-tr.png) |
| Game Services：排序、试听、开关、设置、删除都不小于 44×44 | [en](14-game-services-en.png) | [ar](14-game-services-ar.png) | [tr](14-game-services-tr.png) |

服务表单的单位下拉见上表「服务表单（空）」「服务表单（已填）」，现在是 76×44 左右的整块可点区域。

没有做、需要后端的两项：价格单位 `/ match`（申请接口只存一个每小时价格）和 Playlink 详情里的 Play style 自行输入（保存接口只接受游戏预设选项）。
