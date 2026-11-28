# Schema v11 persistent field inventory

Sources: backend/domain/types.ts, backend/routes/ops.ts, shared/types.ts, shared/directMessages.ts, shared/money.ts; shared/schemas.ts contains request validation, not the persisted snapshot schema. README data/storage describes JSON as the sole business store.

| Collection | PG model | Primary key | Persisted fields |
|---|---|---|---|
| conversations | Conversation | id | id, participants, messages, readThrough, createdAt |
| rechargeOrders | RechargeOrder | id | id, userId, packageId, amount, coins, paymentMethod, status, transactionId, timestamp, riskFlag, riskReason, grossCoins, channelFeeUsd, moneyPolicy, sandboxOnly |
| wallets | Wallet | userId (map key) | userId, balance, lastUpdated |
| walletTransactions | WalletTransaction | id | id, userId, type, amount, balanceAfter, referenceId, timestamp, description |
| diamondWallets | DiamondWallet | userId (map key) | userId, balance, lastUpdated |
| dailyRechargeLimits | DailyRechargeLimit | userId (map key) | amount, lastReset |
| users | User | id | id, username, avatarUrl, email, passwordHash, password, role, adminRoleTemplate, permissions, createdAt, gender, phone, country, birthDate, googleSubject, emailVerifiedAt, lastLoginAt, accountStatus, followCount, deviceId, deviceModel, banModules |
| sessions | Session | token (map key) | token, userId, expiresAt |
| companions | Companion | id | id, userId, gameName, intro, hourlyRate, status, rejectionReason, availability, createdAt, updatedAt, services |
| orders | Order | id | id, userId, companionId, serviceName, quantity, unitPrice, totalPrice, moneyPolicy, settlementDiamonds, status, createdAt, acceptedAt, startedAt, completedAt, cancelledAt, disputeReason, settlementDone, updatedAt |
| reviews | Review | id | id, orderId, userId, companionId, rating, content, status, moderationReason, createdAt, updatedAt |
| riskEvents | RiskEvent | id | id, type, relatedEntityId, severity, status, description, createdAt, resolvedAt, resolvedBy |
| auditLogs | AuditLog | id | id, actorUserId, action, targetType, targetId, metadata, timestamp, prevHash, hash |
| withdrawalRequests | WithdrawalRequest | id | id, userId, diamondAmount, feeUsd, payoutUsd, channel, status, createdAt, reviewedAt, reviewedBy, adminNote, orderRef |
| moderationReports | ModerationReport | id | id, reporterUserId, targetType, targetId, reason, status, createdAt, resolutionNote |
| couponTemplates | CouponTemplate | id | id, name, type, value, minSpend, validityDays, maxIssue, scope, createdAt |
| couponGrants | CouponGrant | id | id, templateId, userId, status, issuedAt, expiresAt, usedAt, orderId |
| deviceBans | DeviceBan | deviceId | deviceId, reason, createdAt, createdBy |
| exposureLogs | CompanionExposureLog | id | id, companionId, viewerId, eventType, createdAt |
| tickets | SupportTicket | id | id, userId, subject, body, status, assignee, createdAt, resolvedAt, responses |

Every scalar union is a PG enum. Nested services, conversations (participants/messages/readThrough), ticket responses, permission arrays, banModules, moneyPolicy snapshots and audit metadata are JSON with recursive strict import validation (metadata intentionally accepts unknown values). No client-only mocks are imported. Session map keys must equal token; wallet map keys must equal userId; daily limits acquire userId from their map key.

Numeric epoch milliseconds and day reset values retain their source units as Float; money uses Decimal(30,12). The importer reads actual scalar and JSON columns back and compares them to the validated source for exact retry/conflict checks; numeric amounts with more than 12 fractional digits are rejected before commit rather than rounded. Absent optional fields map to SQL NULL. Source files are never modified.

Core users/companions/orders/reviews/coupons/wallet ownership uses restrictive FKs. Audit/risk/transaction references are polymorphic or may be historical/system IDs and are intentionally scalar. Exposure viewer/companion, withdrawal reviewer, device-ban creator and ticket assignee IDs remain historical scalar references. Recharge transactionId is not globally unique: failed attempts can share a provider reference in current JSON semantics. Review orderId, user email and optional Google subject are unique.

PaymentIdempotency and SettlementJob are reserved infrastructure tables with no persisted JSON collection. schemaVersion and localSeedOnly are snapshot metadata. No original storage.json was available; field coverage derives from the type definitions and synthetic validation, not a real snapshot inspection.
