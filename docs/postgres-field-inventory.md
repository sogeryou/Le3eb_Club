# Schema v11/v12 persistent field inventory

Sources: backend/domain/types.ts, backend/routes/ops.ts, shared/types.ts, shared/directMessages.ts, shared/money.ts; shared/schemas.ts contains request validation, not the persisted snapshot schema. README data/storage describes JSON as the sole business store.

| Collection | PG model | Primary key | Persisted fields |
|---|---|---|---|
| communityPosts | CommunityPost | id | id, clientId, userId, content, gameId, timestamp, editedAt, deletedAt, imageMimes, likedBy, comments |
| relationships | Relationship | id | actorId, userId, type, createdAt |
| socialNotifications | SocialNotification | id | id, actorId, recipientId, kind, timestamp, readAt, postId, commentId |
| conversations | Conversation | id | id, participants, messages, readThrough, createdAt |
| homeBanners | HomeBanner | id | id, published, revision, title, order, target, startsAt, endsAt, imageKey, mime |
| rechargeOrders | RechargeOrder | id | id, userId, packageId, amount, coins, paymentMethod, status, transactionId, timestamp, riskFlag, riskReason, grossCoins, channelFeeUsd, moneyPolicy, sandboxOnly |
| wallets | Wallet | userId (map key) | userId, balance, frozenCoins, lastUpdated |
| walletTransactions | WalletTransaction | id | id, userId, type, amount, balanceSource, balanceAfter, referenceId, timestamp, description |
| diamondWallets | DiamondWallet | userId (map key) | userId, balance, lastUpdated |
| dailyRechargeLimits | DailyRechargeLimit | userId (map key) | amount, lastReset |
| users | User | id | id, username, avatarUrl, email, passwordHash, password, role, adminRoleTemplate, permissions, createdAt, gender, phone, country, birthDate, profileBio, playlinks, googleSubject, appleSubject, emailVerifiedAt, lastLoginAt, accountStatus, followCount, deviceId, deviceModel, banModules |
| sessions | Session | token (map key) | token, userId, expiresAt |
| companions | Companion | id | id, userId, gameName, intro, hourlyRate, status, rejectionReason, availability, createdAt, updatedAt, services |
| orders | Order | id | id, userId, companionId, serviceName, gameName, serviceUnit, quantity, unitPrice, totalPrice, moneyPolicy, settlementDiamonds, status, createdAt, acceptedAt, startBy, buyerStartConfirmedAt, companionStartConfirmedAt, startTimedOutFor, startException, startedAt, completedAt, cancelledAt, disputeReason, serviceDisputedAt, disputeAttachments, completionProof, settlementDone, fundingStatus, acceptBy, cancellationReason, createRequestId, createRequestSignature, updatedAt |
| reviews | Review | id | id, orderId, userId, companionId, rating, content, status, moderationReason, createdAt, updatedAt |
| riskEvents | RiskEvent | id | id, type, relatedEntityId, severity, status, description, createdAt, resolvedAt, resolvedBy |
| auditLogs | AuditLog | id | id, actorUserId, action, targetType, targetId, metadata, timestamp, prevHash, hash |
| withdrawalRequests | WithdrawalRequest | id | id, userId, diamondAmount, feeUsd, payoutUsd, channel, status, createdAt, reviewedAt, reviewedBy, adminNote, orderRef |
| moderationReports | ModerationReport | id | id, reporterUserId, targetType, targetId, reason, status, createdAt, resolutionNote |
| couponTemplates | CouponTemplate | id | id, name, type, value, minSpend, validityDays, maxIssue, scope, createdAt |
| couponGrants | CouponGrant | id | id, templateId, userId, status, issuedAt, expiresAt, usedAt, orderId |
| deviceBans | DeviceBan | deviceId | deviceId, reason, createdAt, createdBy |
| exposureLogs | CompanionExposureLog | id | id, companionId, viewerId, eventType, surface, position, action, createdAt |
| tickets | SupportTicket | id | id, userId, subject, body, status, assignee, createdAt, resolvedAt, responses |

Identifier-safe scalar string unions are PG enums; MIME values remain String columns with strict enum validation at import. Nested services, conversations (participants/messages/readThrough), ticket responses, permission arrays, banModules, moneyPolicy snapshots and audit metadata are JSON with recursive strict import validation (metadata intentionally accepts unknown values). No client-only mocks are imported. Session map keys must equal token; wallet map keys must equal userId; daily limits acquire userId from their map key.

Numeric epoch milliseconds and day reset values retain their source units as Float; money uses Decimal(30,12). The importer reads actual scalar and JSON columns back and compares them to the validated source for exact retry/conflict checks; numeric amounts with more than 12 fractional digits are rejected before commit rather than rounded. Absent optional fields map to SQL NULL. Source files are never modified.

Core users/companions/orders/reviews/coupons/wallet ownership uses restrictive FKs. Audit/risk/transaction references are polymorphic or may be historical/system IDs and are intentionally scalar. Exposure viewer/companion, withdrawal reviewer, device-ban creator and ticket assignee IDs remain historical scalar references. Recharge transactionId is not globally unique: failed attempts can share a provider reference in current JSON semantics. Review orderId, user email and optional Google and Apple subjects are unique.

PaymentIdempotency and SettlementJob are reserved infrastructure tables with no persisted JSON collection. schemaVersion and localSeedOnly are snapshot metadata. Field coverage derives from the type definitions; the authorized real staging v12 daily snapshot passed isolated sanitized acceptance as recorded in postgres-phase-1-followup.md. Real historical v11 data remains unavailable; v11 compatibility has synthetic evidence only.

Current main compatibility: all 24 collections are mirrored. Relationship id is derived from JSON.stringify([actorId, userId, type]); repeated natural keys are rejected. Absent newer collections default to empty as in the JSON loader. Both v11 and v12 retain their source version; importer never runs runtime password/permission migration. New social references and nested references remain scalar/JSON and require explicit orphan checks during real-snapshot acceptance.
