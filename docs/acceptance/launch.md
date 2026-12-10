# Claude / Antigravity 验收复现

本分支仅本地，勿连接真实平台。运行 `pnpm install --frozen-lockfile` 后 `pnpm exec playwright test tests/e2e/legal-pages.spec.ts --workers=1` 会启动独立临时应用、使用空数据，结束清理；无需手动 seed 或凭证。

1. 无登录状态直接打开 `/privacy`、`/terms`，刷新均保留页面；不会跳转注册或要求登录。
2. 页面语言选择 English、简体中文、العربية、Türkçe；标题、段落、列表与顶部草稿提示都切换。阿语方向 RTL、土耳其语 LTR。四语都显示运营主体 Laeeb、可点击的 support@le3eb.club，以及生效日期：未配置 `VITE_LEGAL_EFFECTIVE_DATE` 时显示该语言的「正式上线之日起生效」；阿语、土耳其语、英语页面没有任何中文或「待填」，正文不出现 Redis、S3、Sentry、JSON 等技术名。隐私政策含收集信息、用途、共享对象（服务类别）、保存期限、用户权利、18 岁以下不得使用、跨境传输、政策变更、联系我们；服务条款含账号、陪玩规则、金币与充值、禁止行为、封禁、免责、法律适用。
3. 返回首页，欢迎页和进入邮箱/Google 登录后均有同名法律链接。已有登录用户从设置 Privacy Policy / Terms of Service 进入同一个 URL；浏览器后退回原页面。
4. 移动宽度 375 像素，长段落与邮箱占位不横向溢出，语言选择可键盘操作且焦点可见。桌面长文宽度受限。
5. `privacy-{en,zh,ar,tr}.png`、`terms-{en,zh,ar,tr}.png` 共 8 张是隔离本地浏览器截图（未配置生效日期状态），可与上述运行结果比对。
6. 头像沿用现有注册裁切和设置上传 UI。`pnpm exec vitest run tests/integration/s3-avatars.spec.ts tests/integration/confirm-google.spec.ts tests/unit/snapshot-backup.spec.ts` 验证私有 S3、认证/键归属、备份隔离及 Google 关联；不代表真实服务验收。生产配置步骤和主人待填项见 `docs/LAUNCH.md`。

主人需审阅法律文本与 Google/头像读取权限变更，Claude / Antigravity 的验收不替代该审阅。
