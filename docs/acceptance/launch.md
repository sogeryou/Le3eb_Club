# Claude / Antigravity 验收复现

本分支仅本地，勿连接真实平台。运行 `pnpm install --frozen-lockfile` 后 `pnpm exec playwright test tests/e2e/legal-pages.spec.ts --workers=1` 会启动独立临时应用、使用空数据，结束清理；无需手动 seed 或凭证。

1. 无登录状态直接打开 `/privacy`、`/terms`，刷新均保留页面；不会跳转注册或要求登录。
2. 页面语言选择 English、简体中文、العربية、Türkçe；标题、段落、列表与顶部草稿提示都切换。阿语方向 RTL、土耳其语 LTR。四语都显示运营主体 Laeeb、可点击的 support@le3eb.club，以及生效日期：未配置 `VITE_LEGAL_EFFECTIVE_DATE` 时显示该语言的「正式上线之日起生效」；阿语、土耳其语、英语页面没有任何中文或「待填」，正文不出现 Redis、S3、Sentry、JSON 等技术名。隐私政策含收集信息、用途、共享对象（服务类别）、保存期限、用户权利、18 岁以下不得使用、跨境传输、政策变更、联系我们；服务条款含账号、陪玩规则、金币与充值、禁止行为、封禁、免责、法律适用。
3. 返回首页，欢迎页和进入邮箱/Google 登录后均有同名法律链接。已有登录用户从设置 Privacy Policy / Terms of Service 进入同一个 URL；浏览器后退回原页面。
4. 移动宽度 375 像素，长段落与邮箱占位不横向溢出，语言选择可键盘操作且焦点可见。桌面长文宽度受限。
5. `privacy-{en,zh,ar,tr}.png`、`terms-{en,zh,ar,tr}.png` 共 8 张是隔离本地浏览器截图（未配置生效日期状态），可与上述运行结果比对。
6. 头像沿用现有注册裁切和设置上传 UI。`pnpm exec vitest run tests/integration/s3-avatars.spec.ts tests/integration/confirm-google.spec.ts tests/unit/snapshot-backup.spec.ts` 验证私有 S3、认证/键归属、备份隔离及 Google 关联；不代表真实服务验收。生产配置步骤和主人待填项见 `docs/LAUNCH.md`。

主人需审阅法律文本与 Google/头像读取权限变更，Claude / Antigravity 的验收不替代该审阅。

## 四语正文复审：主人最终决定

基线为 Claude 已提交的 `0a5ceb5`，保留 Laeeb 可替换显示常量、support@le3eb.club、VITE_LEGAL_EFFECTIVE_DATE 和顶部草稿提示；不表示已注册新加坡公司。

- 四语逐段核对：新加坡法律和新加坡法院，保留当地强制消费者保护及依法向其他有权法院起诉的权利；赔偿上限取索赔前一个月消费与 100 美元较高者；平台过失致死亡/人伤、欺诈/欺诈性失实陈述和其他依法不得限责事项不受该上限或免责限制。
- 隐私政策：账号资料注销后 30 天内删除，安全/反欺诈记录 1 年，交易/财务记录 5 年；法定延长只限必要记录。设置内注销是独立卡且当前版本尚不可用，须上线前交付；当前可用说明为注册邮箱发送申请至联系邮箱，设置入口可用后仍保留邮件备选。注销生效后移除该用户本人发出的聊天正文，在对方会话中显示删除提示；此行为同样依赖独立注销 PR 上线。
- 金币不能兑现；仅在应用商店购买发生时适用相应商店退款规则和强制法律权利，不宣称当前网页已提供商店付款。余额更正、金币退款及陪玩收益调查期间暂扣均须主人 CODEOWNERS 审阅，本文变更不实现新的财务行为。
- 页面主文无 Redis/S3/Sentry/JSON 等工程术语；四语各 11 个隐私章节、11 个条款章节。375px 直达、每种语言刷新、方向、无横向溢出和关键条款由法律页 E2E 检查，八张截图按本次正文重新生成。

复核此前报出的 E2E：`pnpm exec playwright test tests/e2e/order-funding.spec.ts:95 tests/e2e/page-patrol.spec.ts:99 --workers=1`。此轮阿语订单/钱包与买家、陪玩巡检均通过；未复现真实回归，未修改这些测试或业务逻辑。

### 官方依据与上线法律审定

本次文字是主人确认的产品政策，**不是已获法律合规批准**；须上线前由适当法律审阅者审定责任上限的合理性、跨境消费者权利、保留起算点、法定例外和实际执行能力。

- [Singapore Unfair Contract Terms Act，第 2 条](https://sso.agc.gov.sg/Act/UCTA1977?ProvIds=pr2-)：过失造成死亡或人伤的责任不得排除；[第 11 条](https://sso.agc.gov.sg/Act/UCTA1977?ProvIds=pr11-)涉及合理性审查。不能仅凭保留条款便声称 100 美元/一个月上限当然有效。
- [Singapore Misrepresentation Act，第 3 条](https://sso.agc.gov.sg/Act/MA1967?ProvIds=pr3-)涉及排除失实陈述责任的合理性；本稿明确把欺诈与欺诈性失实陈述排除在上限之外。
- [PDPC 官方 Key Concepts 指南，保留与跨境章节](https://www.pdpc.gov.sg/-/media/Files/PDPC/PDF-Files/Advisory-Guidelines/AG-on-Key-Concepts/Advisory-Guidelines-on-Key-Concepts-in-the-PDPA-17-May-2022.pdf)：按目的及法律/业务需要停止保留，并遵守跨境保护要求；30 天和 1 年是主人政策选择，并非声称 PDPA 统一规定的期限。
- [IRAS Record Keeping Requirements](https://www.iras.gov.sg/taxes/corporate-income-tax/basics-of-corporate-income-tax/record-keeping-requirements)：适用公司的特定财务记录至少从相关课税年度起保留 5 年。不能据此推断 Laeeb 的注册地或税务身份；实际义务、起算及需更长保留的记录须法律/财务核对。
- [Google 用户数据政策](https://developers.google.com/terms/api-services-user-data-policy)要求准确、易找到的数据访问/使用/存储/共享说明；[品牌发布要求](https://developers.google.com/identity/protocols/oauth2/production-readiness/brand-verification)要求公开页面与真实身份一致。本 PR 不等于 Google 审核或正式发布。
- [Google Play 退款政策](https://support.google.com/googleplay/answer/2479637)按购买类型、时间及地区等区分处理；文案只作适用商店规则与强制法律权利的条件说明。

来源核对：2026-12-11。部分 SSO 页面直接抓取受限，条文由其官方索引结果交叉核对；保留法律审阅要求。

### 注销功能上线依赖（本卡不实现）

独立注销卡须交付设置入口、身份核验、待结订单/余额/收益处理、注销生效后本人聊天正文移除与对方删除提示、30 天删除任务、财务与安全记录分离、合法保留例外、头像/云端副本及备份删除/恢复防回填、供应商请求与可审计的执行证据；实际支持邮箱须能受理请求。上线前不能把当前邮件申请说明当作已经交付自助注销或自动删除能力。
