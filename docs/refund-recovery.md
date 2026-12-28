# 商店全额退款与拒付追偿

仅由已获权限的后台人员确认已发生的全额事件。接口会扣除金币并可能产生欠款，不调用支付渠道。部分退款或不确定是否全额的通知交人工核对，不得省略金额后当全额提交。

- `POST /api/admin/finance/store-refunds` 要求 FINANCE_RECON。请求示例 `{"transactionId":"example","channel":"APPLE_PAY","eventId":"example-event","executed":true,"fullRefund":true}`。渠道也可为 GOOGLE_PAY。缺少全额确认、部分标记或附加金额字段返回 422 STORE_REFUND_INVALID。旧客户端须升级后再提交。
- `POST /api/recharge/chargeback` 要求 RECHARGE_MANUAL，沿用仅交易号代表整单拒付的约定，例如 `{"transactionId":"example"}`。任何额外字段均返回 422 CHARGEBACK_INVALID。已关闭订单重复拒付仍返回 404。已匿名化账号沿用 409 DELETION_FUNDS_FROZEN。
- 商店首次成功 201，拒付成功 200。返回 status=REFUNDED、ledgerId、balanceEffect=POSTED、alreadyRecorded=false、reviewRequired=false、recoveryCoins（本区应追）、reclaimed（实际可用扣减）、debtCreated（本次新增欠款）。拒付另含 currentBalance 和 recoverableDebt。兑换后为零时也结案，不加扣最低一币。
- 商店同渠道同事件不可跨单，冲突返回 409。相同订单重复通知及拒付后的商店通知仅关联，返回 200、alreadyRecorded=true、balanceEffect=NONE。既有仅登记的历史通知不补扣，返回 202、reviewRequired=true。存在多个成功订单或没有可追溯凭证的历史已退款单，返回 409，须人工对账。
- 无法可靠证明到账批次、转区历史或先后顺序时，首次登记返回 202、status=REFUNDED、reviewRequired=true、balanceEffect=NONE。此时 ledgerId 指向复核审计，外部事件已登记，未执行追偿。用充值单号查询 `GET /api/admin/finance/refunds/:lookupId/trace` 的 MANUAL_REVIEW，核对 REFUND_REVIEW_REQUIRED 审计、渠道凭证与原始账本。禁止重放事件补扣。

按 RECHARGE 实际入账时刻起算，核对充值批次、账号区域版本、REGION_TRANSFER 审计以及有差额的 REGION_CLEAR 分录。每次按审计锁定的分数汇率用整数除法向下取整，包括同价、零差额及往返，不读当前价格。无转区按原入账数追回。先扣原充值批次，再扣其他可用金币，缺口沿用待追偿欠款和 NEGATIVE_BALANCE 人工复核，后续入账优先抵债。不会扣陪玩钻石。

实际追回只产生一条 REFUND 流水及一条 REFUND_CLAWBACK 分录。STORE_REFUND_RECOVERED 或 RECHARGE_CHARGEBACK 审计保留到账分录和每步折算，商店事件另记 STORE_REFUND_EVENT_RECORDED。历史 STORE_REFUND 通知仍可读。沿用单写者 JSON 事务，订单、事件、账本、欠款和审计同步保存，失败回滚。无需新表或迁移。
