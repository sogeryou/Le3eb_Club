# 本人提现记录

`GET /api/wallet/withdraw-requests?limit=20&cursor=...` 需要登录，使用 `Authorization: Bearer <token>`。服务端只查询当前身份，即使管理员也只能通过这个接口查看本人记录。响应带 `Cache-Control: private, no-store`。

首次请求省略 cursor。limit 为 1 至 100 的十进制整数，默认 20。按 createdAt 降序，同一毫秒按 id 升序。将 nextCursor 原样传入下一页，末页为 null。无记录时 items 为空数组。游标绑定账号及上一页最后一条记录，切换账号后应清空列表与游标。

```json
{
  "items": [
    {
      "id": "wd_example",
      "diamondAmount": 3000,
      "payoutUsd": 20,
      "feeUsd": 0,
      "status": "REJECTED",
      "createdAt": 1790000000000,
      "reviewedAt": 1790000060000,
      "adminNote": "请核实收款信息"
    }
  ],
  "nextCursor": null
}
```

所有时间为 Unix 毫秒。状态为 PENDING、APPROVED、REJECTED、CANCELLED、IN_TRANSIT、FAILED_NOT_SENT、FAILED_RETURNED 或 PAID。reviewedAt、cancelledAt、sentAt、failedAt、paidAt 仅在有对应时间时返回。新流程拒绝时填写的 note 是向申请人展示的理由，映射为 adminNote，请勿在其中填写内部信息。两种失败状态也返回面向申请人的 adminNote。其余状态及无规则快照的旧拒绝单均省略 adminNote。不会返回付款凭证、操作人或规则快照。

未登录返回 401。参数不合法、传入 userId 或使用其他账号的游标均返回 400 WITHDRAWAL_PAGE_INVALID。
