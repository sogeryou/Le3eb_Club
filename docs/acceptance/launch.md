# PR #40 三语法律页复验

本卡仅 en/ar/tr，不修改 PR #45 的全局语言。正式生产构建没有草稿横幅；开发模式可显示预览提示。主体常量 Laeeb、邮箱 support@le3eb.club 和 VITE_LEGAL_EFFECTIVE_DATE 保留，不表示已注册新加坡公司或获法律/Google批准。

## 本地复现

运行 `pnpm build`，再运行 `pnpm exec playwright test tests/e2e/legal-pages.spec.ts tests/e2e/legal-production.spec.ts --workers=1`。开发入口测试使用临时隔离应用，生产测试使用真实构建产物的回环预览服务，不连接真实服务。

1. 375px 无登录直达 `/privacy` 和 `/terms`，三种语言逐一刷新，阿语 RTL、英土 LTR，无横向溢出；只显示三个语言选项。
2. 正式构建 `.legal-notice` 不存在；开发预览可见。土语标题为 `Hizmet Şartları`。确认主体/邮箱和日期配置或上线日说明。
3. 三语均含新加坡法律/法院、一个月消费与US$100较高赔偿上限及人伤/欺诈等不可限责例外和消费者强制权利；隐私为30天/1年/5年保留规则，未确认的地点/跨境实践仍需人工审核。
4. 注销7天冷静期、进行中/未结算订单及待处理款项阻止完成，封禁/风控账号按同一核验申请流程、不解除原限制。生效后全部剩余金币和未提现钻石作废，保留强制法律救济；隐私政策与服务条款均说明本人发过的帖子、评论、评价及已发聊天正文移除、对方显示删除提示。
5. #46 合入前设置注销仍不可用，正文保留注册邮箱申请途径，不写内部“计划/上线前必须”或声称已交付功能。独立注销卡须实现并验收受控账号路径、余额/订单、外部副本和帖子/评论/评价与聊天正文删除。
6. 改区清空赠送金币和未提现钻石、保留已购，钻石先结算或明确放弃；语言不改变账号区。#47 的注册即落区、测试国家回填与启动兼容/隔离验证单独验收，本卡没有执行真实迁移。
7. USDT提现当前未开通，显示的换算仅报价。代码默认值/覆盖项、503拒绝入口和待确定网络费见 LAUNCH；不要把地址输入框或TRC20前缀视作付款能力。
8. 欢迎/Google入口与拆分后的设置页都进入同一公开URL；返回页和页脚法律链接正常。

## 六张生产构建截图

`privacy-en.png`、`privacy-ar.png`、`privacy-tr.png`、`terms-en.png`、`terms-ar.png`、`terms-tr.png`。由 `legal-production.spec.ts` 从实际正式构建拍摄，无草稿横幅；中文截图已删除。

## 官方依据和人工审阅

- [Singapore UCTA §2](https://sso.agc.gov.sg/Act/UCTA1977?ProvIds=pr2-)：过失造成死亡/人伤不可排除；[§11](https://sso.agc.gov.sg/Act/UCTA1977?ProvIds=pr11-)的合理性要求仍须审阅，不能声称所选金额上限自动有效。
- [Misrepresentation Act §3](https://sso.agc.gov.sg/Act/MA1967?ProvIds=pr3-)与免责合理性相关，正文明确保留欺诈/欺诈性失实陈述及其他法定不可限责事项。
- [PDPC Key Concepts](https://www.pdpc.gov.sg/-/media/Files/PDPC/PDF-Files/Advisory-Guidelines/AG-on-Key-Concepts/Advisory-Guidelines-on-Key-Concepts-in-the-PDPA-17-May-2022.pdf)：按目的/法律需要停止保留；30天和1年是主人选择，非声称PDPA统一规定。跨境处理地点与保障需实际核对。
- [IRAS财务记录要求](https://www.iras.gov.sg/taxes/corporate-income-tax/basics-of-corporate-income-tax/record-keeping-requirements)：适用记录至少从相关课税年度起5年；实际主体义务/起算需核对，不能从选择新加坡法律推断注册或税务身份。
- [Google用户数据政策](https://developers.google.com/terms/api-services-user-data-policy)与[品牌验证](https://developers.google.com/identity/protocols/oauth2/production-readiness/brand-verification)：公开、准确、一致披露，不等于已批准。
- [Google Play退款规则](https://support.google.com/googleplay/answer/2479637)：按购买及地区等条件处理。注销余额作废、改区资产清理、退款和收益暂扣均保留强制消费者权利，并须主人CODEOWNERS与人工法律审阅。

来源本轮重新核对；不部署、不合并、不修改线上配置、不使用真实密钥。Railway部署前必须单独核对现有S3_FORCE_PATH_STYLE精确为true/false（R2 true），不能导出整组秘密；本卡未读取该线上字段实值。详细清单见 docs/LAUNCH.md，结果见 launch-results.md。
