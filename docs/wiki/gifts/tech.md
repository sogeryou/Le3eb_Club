# 礼物 · 技术说明

> 最后核对：单余额与运营转区分支（2026-12-14，待审核）

`GET /api/gifts/catalog` 读取 `shared/gifts.ts` 中启用的项目。每项有稳定 ID、三语名称、图标和正整数金币价。改价或下架随代码发布。

`POST /api/gifts/send` 使用普通登录令牌。以下是一次请求体。

```json
{"requestId":"3e4d5400-b36b-4b56-9492-81a19186637c","companionId":"local_cp_pubg","giftId":"star","unitPrice":20,"quantity":2}
```

- 首次提交返回 201 和 `referenceId`，同一用户相同请求重放返回 200 和原 ID，换参数返回 409。重试先查已提交的付款凭据，避免目录变化导致重复扣款。
- 严格拒绝额外字段、数量非整数或超范围、下架礼物及旧报价。服务器按目录计算总额和钻石数，客户端不能传结算金额或收款账号。
- 普通会话中间件拒绝注销、冻结和风控。送礼再检查所有模块禁令。收礼资格由 `backend/domain/gifts.ts` 校验，账户和陪玩区必须都匹配。不可用收礼人统一返回 404。欠款与余额不足复用钱包 409 错误。

## 余额不足的前端处理

只有 `WALLET_INSUFFICIENT_BALANCE` 会将发送按钮替换成打开钱包的充值按钮。没有额外行内链接。客户端只用已知可用余额显示正数差额，使用 `bdi dir="ltr"` 隔离数字。英语区分单复数，阿语按数词类别选择文案，土耳其语数字后使用单数。余额未知或差额非正时仅显示通用不足提示。金额校验和扣款仍由服务端执行。

改数量或礼物会清除错误和原请求号。网络故障重试保留同一请求号，欠款、封禁与风控继续沿用原限制。

## 一致性与追溯

单进程 JSON 写入模型下，查重至提交无异步间隙。每次成交有独立的 referenceId，同一交易组写 GIFT_SEND 和 GIFT_INCOME。账本从全部金币批次 FIFO 扣减，SPEND_GIFT 和 MINT_DIAMOND 边记录资金来源和钻石批次。按当时 orderDiamondsPerCoin 结算，保留 policyId。充值追溯可按来源批次查看送礼金额和衍生钻石。

`WalletTransaction.gift` 保存成交名称、图标、目录 ID、数量、单价、陪玩 ID、钻石及按当时 diamondsPerUsd 折算的 giftIncomeUsd。仅 GIFT_PAY 的 payment 有请求 ID 和金币总额 coins。收款沿用 DIAMOND / INCOME。业务面板汇总本人全部历史 giftIncomeUsd，周结算仍沿用仓库原有占位任务，未启用自动升级。

账本验证双方余额后通过 beforePersist 追加结构化私信，复用会话未读提醒。普通消息接口不能写 gift。注销时沿用消息脱敏。单次原子替换 JSON 文件失败时，账本还原双方钱包、分录、资金边、批次和流水，rollbackExternal 还原消息和本次新建会话。

## 存储及回滚

JSON v16 使用可选字段，旧记录无需补写。PG 镜像增加可空 WalletTransaction.gift JSONB，会话内消息仍为 JSON。严格导入校验同步支持两种快照。只提交迁移文件，未连接实际数据库。多实例写入需先引入数据库事务和唯一约束。

回滚先停送礼写入、备份并核对两条流水和分配边，再回退代码。保留全部已提交流水、批次和可空列，旧页面可显示私信回退文本。旧版严格导入器不认识新字段，导入新快照时需保留新版校验器和镜像。禁止用历史余额覆盖现有资金。

[产品说明](product.md) · [隔离测试与实拍](../../testing/gifts/README.md)
