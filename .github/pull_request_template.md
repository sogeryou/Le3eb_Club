## 改了什么，为什么

<!-- 一两句说明动机；关联的 issue / 需求卡片 -->

## 怎么验证的

- [ ] `pnpm lint`（tsc + ESLint；警告数不能超过 package.json 里的上限）
- [ ] `pnpm test`
- [ ] `pnpm build`
- [ ] `pnpm test:e2e`（改了前端或接口时）
- [ ] 手动验证：<!-- 页面 / 接口 / 账号 -->
- [ ] 改了功能：已同步更新 docs/wiki 对应板块的 product.md / tech.md

## 需要注意

<!-- 涉及钱包、提现、权限、存储格式的改动请写清楚影响和回滚方式；没有就删掉本节 -->
