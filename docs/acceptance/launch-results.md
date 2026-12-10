# 本地验证证据

基线：origin/main dc6afee。隔离工作区：launch-code-prep。日期：2026-12-11，Asia/Manila。

| 检查 | 结果 |
| --- | --- |
| pnpm run validate | 通过：money validation 与算法 golden 校验 |
| pnpm run lint | 通过，既有 529 条 warning，无 error，未提高阈值 |
| pnpm run test:unit | 通过，含新增备份、布尔环境解析、精确 CSP 来源测试 |
| pnpm exec vitest run tests/integration --maxWorkers=2 --minWorkers=1 | 21 文件、80 测试通过；完整原命令首轮 77/78，一项旧验证码测试等待异步日志超过默认 1 秒；单独重跑和限制并发全套通过，未放松功能断言 |
| pnpm run test:e2e --workers=1 | 20 测试通过，包含头像、注册、买家/陪玩/管理页面巡检和三语法律入口 |
| pnpm exec playwright test tests/e2e/legal-pages.spec.ts --workers=1 | 最新背景修复后 3 测试通过，直接 URL、刷新、三语与 RTL；截图重新生成并人工检查 |
| pnpm run build | 通过；保留仓库既有大 chunk 提示 |
| git diff --check | 通过 |

回归复现：新增 Google 重复 subject/不同邮箱测试先得到 HTTP 200（期望 409），修复后两项集成测试通过。法律背景断言先失败为透明背景，补独立深色背景后通过。新增 S3 测试用真实 SDK 对回环 HTTP 私有桶 mock 签名上传、认证恢复，验证匿名读取失败、头像路由不能读取备份；没有真实服务访问。

完整 E2E 初次命令误把参数分隔符传成文件过滤器，显示 No tests found，修正为表中命令后正常执行；不计入通过结果。

Docker 命令不可用，因此没有 MinIO/Docker 本机验证。真实 R2 所有公共域关闭情况、CORS、持久存储、Resend 域验证和真实收件、Google 实际授权/发布均未验证。上线操作未执行，主人待办见 LAUNCH.md。

GitHub PR/CI 结果在 PR checks 和本文件后续记录中核对。截图与复现步骤见 launch.md。
