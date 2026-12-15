# 单余额与运营转区验收

仅使用隔离环境和本地种子账号。阿语页面使用 RTL。后台预览中原区和目标区均采用全局价，确认后金币不变，钻石清零。

| 场景 | English | العربية · RTL | Türkçe |
| --- | --- | --- | --- |
| 钱包 | [EN](wallet-en.png) | [AR](wallet-ar.png) | [TR](wallet-tr.png) |
| 退款欠款 | [EN](wallet-debt-en.png) | [AR](wallet-debt-ar.png) | [TR](wallet-debt-tr.png) |
| 欠款阻止下单 | [EN](order-debt-blocked-en.png) | [AR](order-debt-blocked-ar.png) | [TR](order-debt-blocked-tr.png) |
| 运营预览 | [EN](transfer-en.png) | [AR](transfer-ar.png) | [TR](transfer-tr.png) |
| 注册落区 | [EN](registration-en.png) | [AR](registration-ar.png) | [TR](registration-tr.png) |

[后台欠款记录](admin-debt-zh.png) · [区域规则](../../wiki/regions/tech.md) · [迁移与回滚](../../wiki/data-storage/tech.md)

复现命令为 `REGION_CAPTURE_EVIDENCE=1 pnpm test:e2e tests/e2e/regions.spec.ts --workers=1`。
