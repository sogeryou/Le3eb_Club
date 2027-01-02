# Schema v11-v18 persistent field inventory

Sources: backend/domain/types.ts, backend/routes/ops.ts, shared/regions.ts, shared/types.ts, shared/directMessages.ts, shared/money.ts, shared/tickets.ts, shared/moderation.ts; shared/schemas.ts contains request validation, not the persisted snapshot schema. README data/storage describes JSON as the sole business store.

| Collection | PG model | Primary key | Persisted fields |
|---|---|---|---|
| regionRequests | RegionChangeRequest | id | id, userId, from, target, reason, waiveDiamonds, acknowledgedAssetLoss, snapshot, status, createdAt, expiresAt, reviewedAt, reviewedBy, reviewReason |
| communityPosts | CommunityPost | id | accountDeletedAt, moderation, id, clientId, userId, content, gameId, timestamp, editedAt, deletedAt, imageMimes, likedBy, favoritedBy, comments |
| relationships | Relationship | id | actorId, userId, type, createdAt |
| socialNotifications | SocialNotification | id | id, actorId, recipientId, kind, timestamp, readAt, postId, commentId |
| greetings | Greeting | id | id, senderId, recipientId, textId, day, conversationId, createdAt, repliedAt |
| pushDevices | PushDevice | id | id, userId, provider, installationHash, tokenHash, epoch, authVersion, expiresAt |
| systemNotifications | SystemNotification | id | id, recipientId, kind, agency, playerApplication, orderId, orderEvent, ticketId, ticketSubject, preview, targetType, targetId, postId, reasonCode, timestamp, readAt |
| conversations | Conversation | id | id, participants, messages, readThrough, createdAt |
| homeBanners | HomeBanner | id | id, published, revision, title, order, target, startsAt, endsAt, region, imageKey, mime |
| rechargeOrders | RechargeOrder | id | bonus, storeRefundEvents, id, userId, packageId, amount, coins, paymentMethod, status, transactionId, timestamp, riskFlag, riskReason, grossCoins, channelFeeUsd, moneyPolicy, sandboxOnly |
| wallets | Wallet | userId (map key) | userId, balance, availableCoins, giftedBalance, purchasedAvailable, recoverableDebt, frozenPurchased, frozenGifted, purchasedBalance, purchasedDebt, spendingBlockedByDebt, frozenCoins, lastUpdated |
| walletTransactions | WalletTransaction | id | gift, id, userId, type, balanceEffect, currency, amount, balanceSource, giftedAmount, giftedBalanceAfter, balanceAfter, repaidDebtAmount, remainingDebtAfter, referenceId, timestamp, description |
| diamondWallets | DiamondWallet | userId (map key) | userId, balance, frozenBalance, lastUpdated |
| assetLedgerEntries | AssetLedgerEntry | id | id, seq, txGroupId, idempotencyKey, userId, category, balanceEffect, currency, deltas, snapshotsAfter, referenceType, referenceId, reversalOfEntryId, description, actorId, timestamp |
| assetLots | AssetLot | id | id, seq, userId, assetType, bucket, sourceType, sourceRefId, originLedgerEntryId, initialAmount, remainingAmount, heldAmount, createdAt, refundedAt |
| assetAllocationEdges | AssetAllocationEdge | id | id, seq, txGroupId, ledgerEntryId, edgeType, fromLotId, toLotId, targetType, targetId, amount, derivedAmount, policyId, createdAt |
| debtObligations | DebtObligation | id | id, userId, originRefundEntryId, rechargeOrderId, originLotId, principalAmount, repaidAmount, remainingAmount, status, createdAt, settledAt |
| dailyRechargeLimits | DailyRechargeLimit | userId (map key) | amount, lastReset |
| users | User | id | id, username, authVersion, deletionReview, deletion, avatarUrl, email, passwordHash, password, passwordUpdatedAt, tokenEpoch, role, adminRoleTemplate, permissions, createdAt, gender, phone, country, nationality, region, regionDecision, regionStreak, regionReviewRequired, regionRevision, systemLanguage, birthDate, profileBio, playlinks, googleSubject, emailLoginVerifiedAt, appleSubject, emailVerifiedAt, lastLoginAt, accountStatus, followCount, deviceId, deviceModel, banModules, notificationPreferences, greetingsOff |
| sessions | Session | token (map key) | token, userId, expiresAt, authVersion |
| companions | Companion | id | id, userId, region, serviceLanguage, gameName, intro, hourlyRate, serviceUnit, status, rejectionReason, availability, firstApprovedAt, suspended, suspendedReason, createdAt, updatedAt, services |
| companionGames | CompanionGame | id | id, companionId, userId, gameId, gameName, status, approvedProfileVersion, gameAccountId, rank, role, server, platform, style, introduction, coverImageKey, coverUrl, coverIntro, voiceGreeting, pendingApplicationId, pendingApplicationVersion, latestRejectionReason, createdAt, updatedAt, removedAt |
| companionServices | CompanionService | id | id, companionId, companionGameId, userId, gameId, name, description, unit, unitPrice, listed, legacyServiceId, deletedAt, createdAt, updatedAt |
| gamePolicies | GameServicePolicy | id | id, gameId, policyVersion, enabled, screenshotRequired, maxServicesPerGame, priceRanges, updatedAt, updatedBy |
| agencies | Agency | id | id, publicId, ownerId, region, status, profileChanges, pendingCover, profile, createdAt, version |
| agencyOrderAttributions | AgencyOrderAttribution | id | id, incomeEntryId, recipientId, settledAt, diamonds, agencyId, membershipId, ownerId, ownerOrder |
| agencyMemberships | AgencyMembership | id | id, agencyId, userId, joinedAt, leaveRequests, leftAt, leaveMethod, cooldownUntil |
| agencyApplications | AgencyApplication | id | id, userId, region, type, agencyId, profile, version, status, submittedAt, expiresAt, decision, reviewerId, history |
| agencyInvitations | AgencyInvitation | id | id, agencyId, userId, senderId, sentAt, expiresAt, version, status, closureReason, respondedAt |
| agencyCooldowns | AgencyCooldown | id | id, userId, leaveCooldownDays, reason, updatedAt |
| agencyWrites | AgencyWrite | id | id, scope, userId, requestKey, requestHash, statusCode, responseBody, createdAt |
| playerApplications | PlayerApplication | id | id, userId, version, status, gameName, region, submittedAt, membershipId, agencyId, form, decision, reviewerId, draftId |
| playerDrafts | PlayerDraft | id | id, userId, draftId, version, savedAt, form |
| playerIdempotencyRecords | PlayerIdempotencyRecord | id | id, scope, userId, requestKey, requestHash, statusCode, responseBody, createdAt |
| companionLevels | CompanionLevel | id | id, companionId, userId, level, score, justLeveledUpThisWeek, weeksWithoutOrder, consecutiveL1Weeks, lastSettledWeekKey, lastSettledAt, latestBreakdown, latestWeeklyStats, createdAt, updatedAt |
| companionLevelSettlements | CompanionLevelSettlement | id | id, weekKey, weekStartAt, weekEndAt, companionId, userId, previousLevel, previousScore, newLevel, newScore, leveledUp, previousWeeksWithoutOrder, newWeeksWithoutOrder, breakdown, stats, settledAt |
| companionLoginDays | CompanionLoginDay | id | id, userId, day, firstSeenAt |
| companionSettlementRuns | CompanionSettlementRun | id | id, weekKey, weekStartAt, weekEndAt, status, startedAt, completedAt, processedCount, skippedCount, totalCompanions, lastError, failures |
| companionLevelConfigs | CompanionLevelConfig | id | id, launchedAt, exposureMultipliers, createdAt, updatedAt |
| orders | Order | id | id, userId, companionId, gameId, serviceId, serviceName, gameName, serviceUnit, quantity, unitPrice, totalPrice, moneyPolicy, settlementDiamonds, status, createdAt, acceptedAt, startBy, buyerStartConfirmedAt, companionStartConfirmedAt, startTimedOutFor, startException, startedAt, serviceEndedAt, completedAt, cancelledAt, disputeReason, serviceDisputedAt, disputeAttachments, autoConfirmAt, completionReminderSentAt, completionProof, settlementDone, fundingStatus, coinSplit, acceptBy, cancellationReason, createRequestId, createRequestSignature, updatedAt |
| reviews | Review | id | accountDeletedAt, id, orderId, userId, companionId, rating, content, status, moderationReason, createdAt, updatedAt |
| riskEvents | RiskEvent | id | id, type, relatedEntityId, severity, status, description, createdAt, resolvedAt, resolvedBy |
| auditLogs | AuditLog | id | id, actorUserId, action, targetType, targetId, metadata, timestamp, prevHash, hash |
| diamondPolicies | DiamondPolicy | id | id, version, rules, actorId, createdAt |
| financeReviews | FinanceReview | id | id, submittedBy, createdAt, signature, kind, status, userId, recipientId, sourceId, reason, coinDelta, diamondDelta, returnedDiamonds, returnedCouponId, decidedBy, decidedAt, decisionReason, holdReason |
| savedPayoutAccounts | SavedPayoutAccount | id | id, userId, envelope |
| withdrawalRequests | WithdrawalRequest | id | id, userId, diamondAmount, feeUsd, payoutUsd, channel, status, rules, policyId, paidAt, paidBy, cancelledAt, createdAt, reviewedAt, reviewedBy, adminNote, orderRef, accountSnapshot, sealedReference, sentAt, sentBy, orderRefFingerprint, failedAt, failedBy, confirmation |
| moderationReports | ModerationReport | id | id, reporterUserId, targetType, targetId, targetPostId, reason, status, createdAt, resolutionNote, actionTaken, resolvedBy, resolvedAt, attachments |
| moderationAppeals | ModerationAppeal | id | id, targetType, targetId, postId, authorUserId, reason, status, createdAt, reviewedAt, reviewedBy, reviewNote, takedownAt |
| couponTemplates | CouponTemplate | id | id, name, type, value, minSpend, validityDays, maxIssue, scope, createdAt |
| couponGrants | CouponGrant | id | id, templateId, userId, status, issuedAt, expiresAt, usedAt, orderId |
| deviceBans | DeviceBan | deviceId | deviceId, reason, createdAt, createdBy |
| exposureLogs | CompanionExposureLog | id | id, companionId, viewerId, eventType, surface, position, action, createdAt |
| tickets | SupportTicket | id | id, userId, subject, body, status, assignee, createdAt, updatedAt, resolvedAt, attachments, responses |

Identifier-safe scalar string unions are PG enums; MIME values remain String columns with strict enum validation at import. Nested services, game policy price ranges, optional voice greeting metadata, conversations (participants/messages/readThrough), ticket attachments/responses, report attachments, content moderation metadata, permission arrays, banModules, moneyPolicy snapshots, region decisions/streaks/snapshots, account deletion/review metadata, store refund event receipts, idempotency response snapshots and audit metadata are JSON with recursive strict import validation (metadata and idempotency responseBody intentionally accept unknown record values). No client-only mocks are imported. Session map keys must equal token; wallet map keys must equal userId; daily limits acquire userId from their map key.

Numeric epoch milliseconds and day reset values retain their source units as Float; money uses Decimal(30,12). The importer reads actual scalar and JSON columns back and compares them to the validated source for exact retry/conflict checks; numeric amounts with more than 12 fractional digits are rejected before commit rather than rounded. Absent optional fields map to SQL NULL. Source files are never modified.

Core users/companions/companion-games/companion-services/orders/reviews/coupons/wallet/region-request/moderation ownership uses restrictive FKs. Audit/risk/transaction references are polymorphic or may be historical/system IDs and are intentionally scalar. Exposure viewer/companion, withdrawal reviewer, device-ban creator and ticket assignee IDs remain historical scalar references. Recharge transactionId is not globally unique: failed attempts can share a provider reference in current JSON semantics. Review orderId, GameServicePolicy gameId, user email and optional Google and Apple subjects are unique.

PaymentIdempotency and SettlementJob are reserved infrastructure tables with no persisted JSON collection. schemaVersion and localSeedOnly are snapshot metadata. Relationship edges acquire a deterministic id from the JSON encoding of [actorId, userId, type], without modifying the source. The newer optional collections default to empty when absent, matching the current JSON loader; source schemaVersion (11-18) is retained and no runtime permission/password/region migration is run. Field coverage derives from the type definitions; the authorized real staging v12 daily snapshot passed isolated sanitized acceptance as recorded in postgres-phase-1-followup.md. Real historical v11 data remains unavailable; v11 compatibility has synthetic evidence only.
