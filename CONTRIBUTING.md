# 参与开发

本文写给接手 Laeeb 的开发者：怎么搭环境、怎么提交、合并前要过哪些检查。业务和代码结构见 [README](README.md)，后端排障见[后端接手指南](docs/backend-maintenance.md)，部署见 [docs/STAGING.md](docs/STAGING.md) 和 [RUNBOOK.md](RUNBOOK.md)。

## 环境

- Node.js 22 或更高（CI 用 22）
- pnpm 9.15.0，通过 corepack 使用仓库 `packageManager` 固定的版本：

```bash
corepack enable
pnpm install --frozen-lockfile
```

本地启动和种子账号见 README「快速开始」。服务端不会自动读取 `.env` 文件；所有变量及默认值在 [.env.example](.env.example)，校验规则在 `backend/config/env.ts`。

## 常用命令

| 命令 | 作用 |
| --- | --- |
| `pnpm dev` | 启动 API 与 Vite 热更新（`http://localhost:3000`） |
| `pnpm lint` | `tsc --noEmit` + ESLint |
| `pnpm lint:fix` | ESLint 自动修复 |
| `pnpm test` | 单元、回归、golden 与集成测试（Vitest） |
| `pnpm test:e2e` | Playwright 端到端测试（首次需 `pnpm exec playwright install chromium`） |
| `pnpm validate` | 货币政策与 M5/M6 算法 golden 校验 |
| `pnpm build` | 构建前端（`client/dist`）和服务端（`dist-server`） |

## 提交流程

1. 从最新 `main` 拉分支，命名用 `feat/…`、`fix/…`、`chore/…`、`docs/…`。
2. 提交信息沿用现有风格：`类型(范围): 说明`，例如 `fix(admin): block role self-escalation`。正文写清楚为什么改。
3. 推送后开 PR，按模板填写验证方式。CI 通过且至少一人审过后合并，合并方式为 merge commit。
4. 不要直接推送 `main`。

## 文档

修改功能时，请在同一个 PR 中同步更新 `docs/wiki` 对应板块的 `product.md` 和 `tech.md`。具体规则见[项目 Wiki 的「怎么维护」](docs/wiki/README.md#怎么维护)。

## CI 检查

每个 PR 都会跑：策略校验、`pnpm lint`、单元测试、集成测试、构建、Playwright E2E，以及生产 Dockerfile 构建。任何一项失败都不能合并。E2E 失败时，在 Actions 页面下载 `playwright-results` 查看截图和 trace。

### ESLint 警告上限

历史代码里有约 530 条 ESLint 警告（未使用变量、显式 `any`、hook 依赖）。`package.json` 的 `lint` 脚本用 `--max-warnings` 卡住当前数量：

- 新代码不能增加警告，否则 CI 失败。
- 清理了警告的 PR，请把上限同步调低到 `pnpm exec eslint .` 报告的新数量。

## 写测试

- 修 bug 先写能复现它的测试，确认失败后再修。
- 集成测试用 `tests/helpers/isolatedApp.ts`：它把仓库复制到临时目录、按需种子数据、在独立端口启动服务，不会碰本地数据。
- 涉及钱包、订单资金、提现、权限的改动必须有集成测试覆盖成功和拒绝两条路径。

## 高风险区域

以下目录由 [CODEOWNERS](.github/CODEOWNERS) 指定的负责人审核：

- `backend/policy/`：货币、定价、结算规则
- `backend/payments/`：支付验单和提现
- `backend/state/`：JSON 存储格式与持久化
- `backend/domain/types.ts`：角色与权限模板

改动存储结构时要考虑已有数据：`storage.json` 带 schema 版本号和迁移逻辑，新增字段需要兼容旧文件。

## 数据安全

- 不要把 `backend/data/` 下的任何文件、真实账号或密钥提交到仓库；`.gitignore` 已覆盖常见路径。
- 本地种子账号只用于开发，不能部署到服务器。
- 不要在生产或预发环境开启 `ALLOW_DEMO_SEED`。
