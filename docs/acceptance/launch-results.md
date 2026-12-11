# 本地验证证据

基线：origin/main dc6afee。隔离工作区：launch-code-prep。日期：2026-12-11，Asia/Manila。

| 检查 | 结果 |
| --- | --- |
| pnpm run validate | 通过：money validation 与算法 golden 校验 |
| pnpm run lint | 通过，既有 529 条 warning，无 error，未提高阈值 |
| pnpm run test:unit | 25 文件、99 测试通过，含新增备份、布尔环境解析、精确 CSP 来源测试 |
| pnpm exec vitest run tests/integration --maxWorkers=2 --minWorkers=1 | 21 文件、80 测试通过；完整原命令首轮 77/78，一项旧验证码测试等待异步日志超过默认 1 秒；单独重跑和限制并发全套通过，未放松功能断言 |
| pnpm run test:e2e --workers=1 | 20 测试通过，包含头像、注册、买家/陪玩/管理页面巡检和四语法律入口 |
| pnpm exec playwright test tests/e2e/legal-pages.spec.ts --workers=1 | 追加土耳其语后最新 5 测试通过，直接 URL、刷新、四语与 RTL；英阿土截图重新生成，阿语背景与排版已人工检查 |
| pnpm run build | 通过；保留仓库既有大 chunk 提示 |
| git diff --check | 通过 |

回归复现：新增 Google 重复 subject/不同邮箱测试先得到 HTTP 200（期望 409），修复后两项集成测试通过。法律背景断言先失败为透明背景，补独立深色背景后通过。新增 S3 测试用真实 SDK 对回环 HTTP 私有桶 mock 签名上传、认证恢复，验证匿名读取失败、头像路由不能读取备份；没有真实服务访问。

完整 E2E 初次命令误把参数分隔符传成文件过滤器，显示 No tests found，修正为表中命令后正常执行；不计入通过结果。

Docker 命令不可用，因此没有 MinIO/Docker 本机验证。真实 R2 所有公共域关闭情况、CORS、持久存储、Resend 域验证和真实收件、Google 实际授权/发布均未验证。上线操作未执行，主人待办见 LAUNCH.md。

PR：https://github.com/sogeryou/Le3eb_Club/pull/40 。CI 结果在 PR checks 和本文件后续记录中核对。

另用生产构建与白名单假配置/临时数据目录启动本地 NODE_ENV=production 服务，重复 GET /privacy 和 /terms 都是无认证 HTTP 200 HTML，CSP 包含精确的假 R2 HTTPS endpoint；未调用真实对象存储。截图与复现步骤见 launch.md。

## 四语正文复审（以此轮结果为准）

主人确认以 `0a5ceb5` 为基线，保留已授权主体/邮箱/可配置日期，不恢复旧占位模板；新增新加坡法律/法院、一个月消费与 US$100 较高赔偿上限及不可限责例外、30天/1年/5年保留政策、设置注销未就绪的上线依赖与当前邮件申请路径。只改法律文案及对应验收，未实现注销、退款或收益暂扣业务逻辑。

指定失败复核：`pnpm exec playwright test tests/e2e/order-funding.spec.ts:95 tests/e2e/page-patrol.spec.ts:99 --workers=1` **3 passed（2.2m）**，含阿语订单/钱包、买家和陪玩巡检；未复现真实回归，未放松断言或改这些测试。

最新法律页 E2E：**3 passed**，四语各11个隐私/条款章节、所有语言375宽度直接访问/刷新、RTL/LTR、无横向溢出、主人确认的保留/责任条款及注销状态；八张截图重新生成。法律内容单测验证法定例外、上限取较高值、无工程术语、四语篇章一致和日期行为；完整单元/回归/golden 26 文件、109 项通过，lint 通过（529 条既有警告，无错误），build 通过（既有大 chunk 提示）。

官方依据、法律审定和注销上线依赖见 [launch.md](launch.md#四语正文复审主人最终决定)。不得据本文认为已经部署、实现自助注销或通过法律/Google 审批。

### 与已合并主分支同步

主分支在本卡期间已合并 Postgres、页面拆分和测试进程清理修改，PR 因 Dockerfile 与原设置页产生冲突而不能触发新 CI；同步 origin/main `b95468d`，保留主分支 Prisma 先生成后构建的顺序和拆分页面，将原法律链接搬到 `client/original/pages/SettingsPage.tsx`，保留日期构建参数。没有改动已合并的 Postgres 或其他业务实现。

同步后完整单元 28 文件、116 测试通过；lint 通过（主分支现有432条警告上限，未放宽）；build 通过。新增设置页法律链接验证通过：最新法律页 E2E **4 passed**，包括八张截图、四语刷新及从设置进入同一公开 URL。

本机同时运行多套验证的高负载下，默认并发集成首次出现旧 core-journey 六次登录用例超过5秒；限制两 worker 后该用例2.5秒通过，未改超时/断言或业务逻辑。Postgres 专用3项集成因本机没有提供其隔离数据库而跳过；最终完整集成/E2E及专用CI结果以最新 PR checks 为准。

### 聊天正文删除策略补充

主人后续确认：账号注销生效后移除该用户本人发出的聊天正文，对方会话显示删除提示。四语隐私政策在同一条注销说明内同步此条件，并继续明确设置注销在当前版本不可用、独立 PR 负责实现；没有改聊天/注销业务代码。单测及四语浏览器文本断言核对删除提示与未可用状态同时存在，八张截图再次更新。

上一代码提交 `833c40f` 的 [CI 48644526784](https://github.com/sogeryou/Le3eb_Club/actions/runs/48644526784) 已全绿：116 单元/回归/golden、80 集成（另3项由独立 Postgres job 全部通过）、21 E2E、生产/测试镜像和 build。同步后的本地完整 E2E 20项通过；另有新增设置链接专项4项通过。本地恢复演练在并行高负载下首次启动超时，单独复跑仍超过30秒；不将本地集成套件标为全过，最终验收以最新 CI 并结合该本地限制记录。未放宽断言、重试或超时来隐藏问题。

本次聊天策略补充后，本地完整单元/回归/golden **117 passed**（28文件），lint **432 warning / 0 error**，法律页和设置链接 E2E **4 passed**；仍保留上述本地恢复演练超时记录。
