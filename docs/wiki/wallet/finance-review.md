# 人工账务复核

调账、赠币和已完成交易的退款需两名有权管理员分别申请和复核。申请不改变余额。审批时再次检查身份、权限、关联交易和可用余额。拒绝和撤回不记账。需要核实的交易保持暂停。

## 接口

申请须带 Idempotency-Key，同一提交人重试使用原键。首次成功 202，重复请求 200，换内容复用键 409。旧按钮缺键会收到 400 REVIEW_KEY_REQUIRED，不能把 202 当作到账。旧页面须接申请编号、状态和第二人提示后再配套验收。

- POST /api/admin/operations/users/:id/wallet-adjust 传整数 coinDelta、diamondDelta 和必填 reason，至少一个非零。
- POST /api/admin/operations/users/:id/voucher 传正整数 coins 和可选 code。这里是赠币，不是模板优惠券。没有业务金额上限，输入和余额运算须满足安全整数边界。
- POST /api/admin/finance/reviews/refunds 传 kind（ORDER 或 GIFT）、sourceId（已完成订单 ID 或礼物支付 referenceId）、正整数 coins、reason。原单以账本支付与对应收益为准。
- GET /api/admin/finance/reviews 返回 items，包含 id、kind、status、userId、recipientId、sourceId、coinDelta、diamondDelta、reason、submittedBy、createdAt、needsSecondAdmin、canApprove 和适用的处理字段。
- POST /api/admin/finance/reviews/:id/decision 传 action（APPROVE、REJECT、WITHDRAW）和 reason。处理结果含 decidedBy、decidedAt、decisionReason、returnedDiamonds、returnedCouponId 或 holdReason。

仅持有 RECHARGE_MANUAL 的财务或超级管理员。提交人可撤回，复核人须不同且不得涉及本人。单人无法过审。状态 PENDING、VERIFY、APPROVED、REJECTED、WITHDRAWN。VERIFY 不可直接批准，可撤回或拒绝，补齐资料后重新申请并复核。401/403 未登录或无权，404 来源或申请不可见，400 输入无效，409 IDEMPOTENCY_CONFLICT、REVIEW_CLOSED、REVIEW_ON_HOLD、REFUND_LIMIT 或复核条件变化。

## 退款和账务

累计退款不得超过实付金币。冲回钻石为原收益乘累计退款除以实付向下取整，再减历史冲回，采用整数计算。平台承担其余，不追回已结公会佣金。复用调整账务并关联申请号及原单，退款、原批次扣回、审计、状态和退券在同一次持久化完成。全额退完才返还历史券，过期保持过期，不改变用券开关。商店退款和拒付路径独立。

账户限制、实付或收益来源不清、跨区、原收益部分或全部已提现、冻结或消费均暂停，不从其他批次补扣。涉及公会的复核人暂按回避处理。审批前重新核对权限、关系和余额。暂停不会产生部分账变。

## 存储与回退

JSON v18 新增可选 financeReviews，旧数据缺失按空集合读取。镜像迁移 20261230210000_finance_review 在 20261230200000_payout_accounts 后执行。停写、备份并核对申请和流水。仅未产生申请时可执行同目录 rollback.sql，并同步迁移记录。已有记录时保留兼容读写，暂停审批并核对，不回滚账本。多实例未验收，仅支持 JSON 单写，独立卷多实例不支持。

## 后台用户操作区

申请人在用户详情核对对象和金额，提交后保留申请编号。另一名有权管理员在同一操作区核对申请再决定。网络中断时先刷新核对，重试沿用原申请键。待核实申请不能直接通过。
任一方交易后转区，即使目前同区也暂停。会长对本公会交易回避，复核时重查双方身份。原批次已兑换或消费不替扣。原始支付或收益待核实的申请使用 POST /api/admin/finance/reviews/:id/evidence 登记内部凭证索引 reference，重复登记同一编号只记一次审计。不可提交账户、附件或金额。仍须核实原始账本后重新申请和异人复核，登记本身不划账。实际订单冲回按原入账日期从工作数据扣减，礼物和暂停申请不计。
