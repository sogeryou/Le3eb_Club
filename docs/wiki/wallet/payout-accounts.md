# 人工提现收款账户

本服务仅登记人工操作，不接转账网络。保留规则待主人确认，清除开关默认关闭。多实例未验收，独立卷多实例不支持。

## 申请和查看

- GET /api/wallet/payout-account 返回本人记住的 account 或 null，以及 options.wise、options.usdtNetworks。DELETE 同路径只删本人常用账户，重复操作仍为 204。
- POST /api/wallet/withdraw-requests 保留原金额、政策和 Idempotency-Key。每次必传 account、confirmed=true，可选 remember=true 替换本人的常用账户。页面须展示实际收款信息并让用户二次确认。即使已保存，也必须重传本次确认的账户。变更收款信息时取消待审单再提交，新请求使用新键；同键换账户返回 409。
- Wise 传 method=WISE、email、name。姓名仅供内部核对。USDT 传 method=USDT、network=TRC20、address，服务使用 bs58check 验证地址、网络前缀及校验位。格式校验不证明账户归属。依据 [TRON 地址说明](https://developers.tron.network/docs/account)。
- PAYOUT_WISE_ENABLED 和 PAYOUT_USDT_ENABLED 默认为 true，分别设置 false 关闭接受申请与新付款检查。PAYOUT_USDT_NETWORKS 为逗号分隔白名单，首版仅取与 TRC20 的交集。关闭后仍可据实处理已发生的交易。
- 本人记录显示 payoutMethod，Wise 待到账返回 checkEmail=true，提醒查邮件领取。后台列表显示 accountMask、payoutMethod、network、accountRequired、accountUnavailable，交易号只显示掩码。旧待审单缺账户时驳回后重新提交，不可直接审批或登记打款。
- GET /api/admin/operations/withdrawals/:id/account 仅 FINANCE_ADMIN 或 SUPER_ADMIN 且有 FINANCE_RECON，按区核对。每次读详情先持久化 WITHDRAW_ACCOUNT_READ 审计。返回 id、完整 account（网络与地址一起）、已登记的 orderRef。禁止缓存，禁止将详情写入日志、通知、导出或自由文本。
- [人工登记](manual-payout.md) 的 mark-paid 仍只登记发出，进入 IN_TRANSIT 并保持冻结。confirm-paid 对 Wise 要求 RECEIVED，对 USDT 要求 CHAIN_SUCCESS。已发出仅在核实全额退回后使用 confirm-return。超过 240 小时只提示核对，绝不据此自动退钻。
- 缺项、未确认、格式错误返回 422 PAYOUT_ACCOUNT_INVALID，确认方式与渠道不符为 422 WITHDRAWAL_RECEIPT_INVALID。权限拒绝为 401/403，区域或单号不可见为 404。渠道关闭、缺账户、幂等冲突分别为 409 PAYOUT_METHOD_DISABLED、PAYOUT_ACCOUNT_REQUIRED、IDEMPOTENCY_CONFLICT。密钥不可用或读取失败为 503 PAYOUT_KEYS_UNAVAILABLE 或 PAYOUT_DATA_UNAVAILABLE。

## Wise 人工核对

按 [Wise 官方邮件收款说明](https://wise.com/help/articles/2932105/how-can-i-send-money-to-an-email-address)，付款前在网站检查目标路线是否提供 Pay by email。BRL、INR 转出不适用，LKR、BDT、COP、CNY、UAH、BWP、GHS 和全球 Swift 美元转入不适用，也不支持 Swift 收款资料或超过一百万日元。不要从平台的美元报价推定具体路线受支持。

Wise 收到汇款后通知收款人提供资料，未注册者需使用同一邮箱开户，企业账户仅所有者可领取。Wise 的十日期限从平台收到汇款算，本站提醒从人工记录的发出时间算。领取成功才确认到账。Wise 取消后还需核对退款实际到账。

## 存储、轮换和回退

JSON v18 可选字段。常用账户在 savedPayoutAccounts[]（id、userId、envelope），随单快照在 withdrawalRequests[].accountSnapshot。两者分别用 AES-256-GCM 和独立随机 IV 加密，以密钥标识、用途和归属绑定。转账原号另存 sealedReference，查重使用 orderRefFingerprint，兼容历史原号及原 SHA-256 指纹。

密钥管理系统提供 PAYOUT_KEYRING，按顺序存放 JSON 数组，元素包含唯一 id 以及 encryption、fingerprint 两个不同的随机 32 字节密钥，各编码为 64 位十六进制；不得写入仓库或日志。首项写入，其余读旧记录并参与查重。轮换先备份和验证恢复，在首位增加新密钥组，保留历史组和标识。逐笔核验旧密文可读、旧指纹仍可查重。不可复用标识或删除历史指纹密钥，原号清除后不能重算。缺密钥时暂停提交或相关登记，先恢复正确密钥配置。

暂定常用账户从申请注销起 30 天、随单快照和转账原号从注销生效起 1826 天。沿用注销清理的预演、暂缓和重跑。到期清理原号前生成带密钥的 HMAC-SHA256 指纹，长期保留查重。密钥不可用则交人工复核。保留金额、日期、状态和账本。

镜像在 20261230190000_player_voice_removed_notification 后应用 20261230200000_payout_accounts。先停写备份。仅空扩展可执行同目录 rollback.sql 并同步迁移记录；已有新记录时保持兼容读取、保留密钥及账本，暂停新操作，不回写旧快照。

## 网页联调

在提现弹层选择 Wise 或 USDT · TRC20。填写账户后先核对账户与报价，再次点击才提交。保存为常用账户须单独勾选，删除常用账户不改变已提交的记录。

后台列表保留掩码。财务或超级管理员点击查看，或打开需要核对账户的打款、到账或退回表单时，页面调用审计详情。换单、关闭、筛选或退出后清空详情。Wise 只允许确认领取，TRC20 只允许确认链上成功。退回仍需人工输入原单号核对。

Playwright 使用模拟数据真实填写和确认，不拦截申请补字段。仅组合 PR 送审，不单独合入后端依赖。
