# 用户落区、生态隔离与运营转区

**当前规则**见[区域产品说明](wiki/regions/product.md)。只有具备 `REGION_REVIEW` 权限的运营人员能预览并确认转区。转区会折算可用金币并清零钻石。旧的用户申请和后台审批入口已关闭，不能按旧截图办理。资金、权限和存储变更仍须按 CODEOWNERS 审核。

## 数据与权限边界

JSON 运行存储从 v12 升为 v13。新增用户 `nationality/region/regionDecision/regionStreak/regionReviewRequired/regionRevision/systemLanguage`，陪玩 `region/serviceLanguage`，`regionRequests` 集合，钱包 `giftedBalance`，订单 `coinSplit`，流水 `currency/giftedAmount/giftedBalanceAfter/REGION_CLEAR`。`balance` 始终是总金币，已购为 `balance - giftedBalance`。缺失赠送余额为 0。

`REGION_REVIEW` 只加入 SUPER_ADMIN 模板，旧超级管理员在 v13 迁移中补权限。内容、财务、风控管理员不默认获得改区权。审核、初次落区、关闭长期异常复核均强制原因；修改陪玩服务语言另需 `COMPANION_REVIEW`。

注册表单保持单一「国家」字段（en/ar/tr 标为 “Country”、“البلد”、“Ülke”，支持“其他国家” `ZZ`），不新增单独的国籍字段。所有注册入口（邮箱验证码注册、Google 注册补全、非生产密码/验证码注册）均由服务端通过同一套多信号打分规则在注册完成时分好区；若信号不足或平局，先落默认区（`en`，可通过 `REGION_POLICY_JSON.defaultRegion` 配置）并自动进入运营复核队列，不卡住注册。用户后续编辑个人资料中的 `country` 不会改区，也不能自行修改 `region`。测试账号与离线迁移按注册时填的国家直接补区。

## 后端判定与 App 第 2 阶段字段合同

`POST /api/auth/welcome/complete`（邮箱与 Google 新账号共用）接收单一 `country` 字段（ISO alpha-2 或 `ZZ`；同时兼容显式 `nationality` 别名），保留现有注册凭证、性别确认与成年校验，并在校验全部通过后再消费注册凭证。以下 `regionSignals` 也适用于 password/email-code/welcome email/Google 登录；网页从 `navigator.language` 与 `Intl.DateTimeFormat().resolvedOptions().timeZone` 采集，不从所选界面语言采集。

```json
{
  "nationality": "SY",
  "regionSignals": {
    "platform": "android",
    "systemLanguage": "tr-TR",
    "timezone": "Europe/Istanbul",
    "storeCountry": "TR",
    "simCountry": "TR"
  }
}
```

`platform` 为 web/android/ios；SIM 仅 android 可用，商店国家仅 App 可用；无权限、未验证或不可用就不发送。语言受 BCP47 形状/长度校验，时区必须可由 Intl 解析，国家必须在 ISO 表中。SIM 不得通过读取已安装 App 或新增短信权限推断。未知字段如 `ipCountry`、手机号、设备 ID、最终区域、得分在信号对象中会被拒绝；手机号国家码只由服务端已有号码提取。App 原生采集与原籍细分声明放在第 2 阶段，本 PR 没有修改 App 工作区或依赖未合并的 App 接口。

默认分值为国籍 30、系统语言 25（仅 ar/tr，其他中性）、已有号码国家码 20、安卓 SIM 10、商店国家 10、可信 IP 5。先计算原籍类；只有缺失或冲突时才补所在地类；明确国籍使用硬优先级，不能被多个所在地代理的总和推翻。时区配置表只处理正分平局。阿盟 22 国全部 ar，TR 为 tr，其他有效国家 en；country→region、分值、复核天数及最大观测间隔通过 `REGION_POLICY_JSON` 配置，每次判定保留策略版本、衍生信号、得分及原因。

北塞浦路斯没有足以安全把整个 CY 改为 tr 的默认信号。支持显式原籍细分 `regionSignals.originTerritory`，由配置 `territories` 精确匹配，例如 `north-cyprus → tr`，仅在国籍为 CY 或缺失时生效，不能覆盖明确的 SY 国籍。普通 CY 默认 en；仅居住在北塞或一个土耳其 SIM 都不会自动改写明确国籍。该原籍细分声明属于 App 第 2 阶段合同，网页当前不收集无法验证的设备地理信息。

产品冲突的已选行为：叙利亚籍住土耳其且土语系统/土耳其号码仍 ar；未选明确国家（如 `ZZ`）时按多信号打分判定，若 ar 语言 25 与 TR 号码 20 加可信 TR IP 5 平局或无可用信号，则先落默认区 `en` 并进入运营复核队列（不卡住注册）；双国籍需用户声明本次注册使用的国家，后台可复核，不猜测。记录冲突不等于自动改区。

IP 默认中性。只有 socket 的直接对端在 `REGION_TRUSTED_PROXY_IPS` 精确白名单，且配置了 `REGION_IP_COUNTRY_HEADER`，才读该基础设施设置的国别头；部署必须确保该代理覆盖客户端同名头且禁止绕过代理直连。`REGION_IP_ANONYMIZED_HEADER=true` 或 T1/XX/A1/A2 使 VPN/机房信号为 0。未配置、未验证及无可用分类均不读取客户端地理位置。新落区审计不存原始 IP、号码或设备标识。

登录不改区。IP 与系统语言同时指向同一外区才开始持续观测；默认连续 30 天、观测间隔不得超过 36 小时。乱序/重复观测不推进时间；缺失、冲突或超过间隔重置连续期。已排入的复核标记保留到运营处理，不因一次正常登录消失。没有可信 IP 时无法累计此复核，保持中性。

## 隔离入口与缺失区域

| 功能 | 服务端边界 |
| --- | --- |
| 陪玩列表、搜索、推荐/排行榜、游戏目录 | 排序/分页前筛区域，详情 ID 与下单再次校验 |
| 陪玩服务语言 | 只能属于一个区，服务语言对应已审批账号区；跨区需先完成账号转区，不能靠改陪玩池绕过 |
| 社区 feed、作者主页、动态 ID、图片、评论/互动 | 作者与访问者同区；关系、通知和评论可见性使用相同边界 |
| 私聊 | 新建时同区；已存在跨区会话仅参与者可读，服务器拒写，已有订单也不豁免 |
| 首页横幅 | 必须明确选 ar/tr/en；旧未标区横幅隐藏；图片 ID 与陪玩目标再次校验 |
| 后台用户/陪玩/订单/评价/提现/举报/工单 | 保留原权限，`region=ar/tr/en/unplaced` 在分页前过滤；不传筛选仍为全局 |
| 账号、钱包、订单历史 | 本人权限全局保留，不因改区抹去历史 |

已登录未落区用户不会根据浏览器语言/客户端 query 被塞进某个内容池，不得发起跨区消息或下单；保留自己的账号、钱包和历史只读访问，由运营复核落区。匿名浏览可以选择一个预览区，不会写入账号。待长期复核但仍有锁定区的用户继续留在锁定区，需要转区时由授权运营预览并确认。

目前没有活动业务后端；未新增假活动。后续活动合同必须有必填 `region`，发布/报名/详情 ID/媒体均由服务端校验当前用户区域；缓存键包含区域，分页与排序先过滤。此合同也是未来新增发现入口的要求。

## 运营转区流程

1. 在后台查找用户，选择目标区并填写原因。调用 `POST /api/admin/regions/users/:id/transfer/preview`，传入 `target`、`reason`。核对原区、目标区、金币折算结果和即将清零的钻石。金币按两区最低美元面额套餐的实际到账单价折算，最后向下取整。
2. 确认时调用同一路径下的 `transfer/confirm`，提交相同的目标和原因、预览返回的 `token`、`expiresAt` 及 `confirmed: true`。预览过期或资产有变化时重新预览。成功后核对账号区、陪玩服务语言、资产流水及 `REGION_TRANSFER` 审计。
3. 两步都检查当前会籍及资产。会长和在会成员须先正式结束会籍，待退会仍受限。注销或注销复核中、有未结订单、待处理提现、未到账充值（`PENDING` 或 `PAID`）、冻结资产或追偿欠款时不能转区。全额退款和拒付依照[追偿规则](refund-recovery.md)处理。

旧 `/api/regions/change-requests` 及后台对应的队列和决定接口对具备原访问权限的请求返回 403 `REGION_REQUEST_DISABLED`。验收请参考 `tests/unit/region-transfer.spec.ts`、`tests/integration/regions.spec.ts` 及 `tests/integration/agency-card8-region.spec.ts`。

## 历史附录 · v13 迁移

以下记录只描述当时的迁移与存储限制。不要作为当前版本的操作手册或部署指令。

### 当时的离线迁移、回滚与部署前置

`scripts/region-migration.ts` 默认 dry-run；仅接受 OS 临时目录下显式副本和 `--confirm-isolated`，拒绝 production、数据库/Redis连接，不覆盖输入或已有输出。示例路径必须是测试/离线副本，不能指向工作树或服务数据目录：

```sh
NODE_ENV=test pnpm exec tsx scripts/region-migration.ts --source /tmp/disposable-fixture.json --confirm-isolated
NODE_ENV=test pnpm exec tsx scripts/region-migration.ts --source /tmp/disposable-fixture.json --confirm-isolated --apply
NODE_ENV=test pnpm exec tsx scripts/region-migration.ts --source /tmp/disposable-fixture.json.regions.json --manifest /tmp/disposable-fixture.json.manifest.json --confirm-isolated --rollback
```

`--apply --rollback` 也只生成新 rollback 副本。回填前严格校验完整 v11/v12/v13 结构、区域字段、赠送桶和订单拆分，拒绝未知字段、重复身份及钱包键不匹配，不剥字段或覆盖源数据。manifest 保存变更前/后记录及源摘要；回滚先核对全部变更记录和完整数据摘要，任何运行中更新都会拒绝，不会覆盖新资产或新业务数据。迁移可重复，已判定记录不再写入；模糊国家/语言进入复核，不靠 IP 或所在地自动落区；无法解释的余额全部已购。退款造成的已购负债原样保留，审批时拒绝负余额；只给现有 SUPER_ADMIN 补 REGION_REVIEW，该权限变更也可精确回滚。

开始时基线 dc6afee，已 rebase b95468d。#38、#39、#41、#43 现已合入 main；没有读取或修改它们的活动工作区。前端按 #41 的页面拆分接入 SettingsPage/WalletView，未恢复旧大文件。

**PostgreSQL #38 的镜像仍只接受严格 v11/v12，v13 明确拒绝，防止 regionRequests、分桶或拆分订单被静默丢失。** 运行业务仍是 JSON，本 PR 不切库。任何 v13 PostgreSQL 导入/切换必须先由后续迁移增加相应列、请求集合、分桶与订单拆分，并补同一事务/幂等比对；不可通过剥掉字段或降版本绕过。回退旧应用也必须先做安全的离线版本回滚或恢复经审查快照，旧版本启动会拒绝 v13。

部署前必须：主人完成资金/权限/存储审批，停止业务写入后对离线副本 dry-run 并审查复核队列数量，验证备份及回滚，明确单进程 JSON 写入约束，确认可信代理信号配置；本次没有执行这些线上操作。当前真实 payout 不可用、活动后端不存在、App 原生采集第 2 阶段，均保留此限制，不承诺已上线。
