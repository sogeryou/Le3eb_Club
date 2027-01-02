import { AGENCY_NOTIFICATION_KINDS, AgencyNotificationPayloadSchema } from '../../shared/agency.js';
import { PLAYER_APPLICATION_NOTIFICATION_KINDS } from '../../shared/playerApplications.js';
import { z } from 'zod';
import { snapshotSchema } from '../../scripts/pg-snapshot-schema.js';
import { CountrySchema, RegionSchema } from '../../shared/regions.js';
import { moderationTakedownReasonCodes } from '../../shared/moderation.js';

// Reuse the strict pre-region snapshot contract without changing the PostgreSQL
// importer. Validate the original object; never write a stripped/defaulted parse.
const natural = z.number().int().nonnegative().safe();
const signed = z.number().int().safe();
const decision = z.object({
  region: RegionSchema.nullable(), reason: z.string(), conflict: z.boolean(),
  scores: z.object({ ar: z.number().finite(), tr: z.number().finite(), en: z.number().finite() }).strict(),
  policyVersion: z.string(), signals: z.record(z.union([z.string(), z.boolean()])).optional(),
  decidedAt: z.number().finite().optional(), source: z.enum(['registration', 'migration']).optional(),
}).strict();
const assets = z.object({ purchasedCoins: signed, giftedCoins: natural, diamonds: signed,
  activeOrders: z.array(z.string()), unsettledOrders: z.array(z.string()), pendingWithdrawals: z.array(z.string()),
  pendingRecharges: z.array(z.string()), revision: z.string().regex(/^[a-f0-9]{64}$/) }).strict();
const contentModeration = z.object({
  status: z.enum(['ACTIVE', 'TAKEN_DOWN']),
  reasonCode: z.enum(['SPAM', 'NSFW', 'HARASSMENT', 'SCAM', 'COPYRIGHT', 'OTHER']).optional(),
  supportNote: z.string().optional(),
  reason: z.string().optional(),
  takenDownAt: z.number().finite().optional(),
  takenDownBy: z.string().optional(),
  restoredAt: z.number().finite().optional(),
  restoredBy: z.string().optional(),
  reportId: z.string().optional(),
  latestAppealId: z.string().optional(),
}).strict();
const reportAttachment = z.object({
  id: z.string(),
  key: z.string(),
  mime: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  name: z.string().optional(),
}).strict();
const moderationAppeal = z.object({
  id: z.string(),
  targetType: z.enum(['COMMUNITY_POST', 'COMMUNITY_COMMENT']),
  targetId: z.string(),
  postId: z.string(),
  authorUserId: z.string(),
  reason: z.string(),
  status: z.enum(['PENDING', 'APPROVED', 'REJECTED']),
  createdAt: z.number().finite(),
  reviewedAt: z.number().finite().optional(),
  reviewedBy: z.string().optional(),
  reviewNote: z.string().optional(),
  takedownAt: z.number().finite(),
}).strict();
const schema = snapshotSchema.extend({
  schemaVersion: z.union([z.literal(11), z.literal(12), z.literal(13), z.literal(14), z.literal(15), z.literal(16), z.literal(17), z.literal(18)]),
  communityPosts: z.array(snapshotSchema.shape.communityPosts.removeDefault().element.extend({
    accountDeletedAt: z.number().finite().optional(),
    moderation: contentModeration.optional(),
    comments: z.array(snapshotSchema.shape.communityPosts.removeDefault().element.shape.comments.element.extend({
      accountDeletedAt: z.number().finite().optional(),
      moderation: contentModeration.optional(),
    })),
  })).optional(),
  moderationReports: z.array(snapshotSchema.shape.moderationReports.element.extend({
    targetPostId: z.string().optional(),
    actionTaken: z.enum(['NONE', 'TAKEDOWN', 'RESTORE']).optional(),
    resolvedBy: z.string().optional(),
    resolvedAt: z.number().finite().optional(),
    attachments: z.array(reportAttachment).optional(),
  })),
  moderationAppeals: z.array(moderationAppeal).optional(),
  users: z.array(snapshotSchema.shape.users.element.extend({
    nationality: CountrySchema.optional(), region: RegionSchema.optional(), regionDecision: decision.optional(),
    regionStreak: z.object({ candidate: RegionSchema.nullable(), since: z.number().finite(), lastAt: z.number().finite(), reviewRequired: z.boolean() }).strict().optional(),
    regionReviewRequired: z.boolean().optional(), regionRevision: natural.optional(), systemLanguage: z.string().optional(),
    permissions: z.array(z.union([snapshotSchema.shape.users.element.shape.permissions.unwrap().element, z.literal('REGION_REVIEW')])).optional(),
  })),
  companions: z.array(snapshotSchema.shape.companions.element.extend({ region: RegionSchema.optional(), serviceLanguage: z.string().optional() })),
  wallets: z.record(snapshotSchema.shape.wallets.valueSchema.extend({ balance: signed, giftedBalance: natural.optional() })),
  orders: z.array(snapshotSchema.shape.orders.element.extend({ coinSplit: z.object({ purchased: natural, gifted: natural }).strict().optional() })
    .refine(o => !o.coinSplit || o.coinSplit.purchased + o.coinSplit.gifted === o.totalPrice)),
  walletTransactions: z.array(snapshotSchema.shape.walletTransactions.element.extend({
    type: z.union([snapshotSchema.shape.walletTransactions.element.shape.type, z.literal('REGION_CLEAR')]),
    currency: z.enum(['COIN', 'DIAMOND']).optional(), giftedAmount: signed.optional(), giftedBalanceAfter: natural.optional(),
  })),
  homeBanners: z.array(snapshotSchema.shape.homeBanners.removeDefault().element.extend({ region: RegionSchema.optional() })).optional(),
  regionRequests: z.array(z.object({ id: z.string(), userId: z.string(), from: RegionSchema.nullable(), target: RegionSchema,
    reason: z.string(), waiveDiamonds: z.boolean(), acknowledgedAssetLoss: z.literal(true), snapshot: assets,
    status: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'EXPIRED']), createdAt: z.number().finite(), expiresAt: z.number().finite(),
    reviewedAt: z.number().finite().optional(), reviewedBy: z.string().optional(), reviewReason: z.string().optional(),
    expectedRevision: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  }).strict()).optional(),
  auditLogs: z.array(snapshotSchema.shape.auditLogs.element.extend({
    targetType: z.union([
      snapshotSchema.shape.auditLogs.element.shape.targetType,
      z.literal('ticket'),
      z.literal('community_post'),
      z.literal('community_comment'),
      z.literal('appeal'),
    ]),
  })),
  tickets: z.array(snapshotSchema.shape.tickets.element.extend({
    updatedAt: z.number().finite().optional(),
    attachments: z.array(z.object({
      id: z.string(), key: z.string(), mime: z.enum(['image/jpeg', 'image/png', 'image/webp']), name: z.string().optional(),
    }).strict()).optional(),
    responses: z.array(z.object({
      id: z.string().optional(), authorId: z.string(), authorRole: z.enum(['USER', 'ADMIN']).optional(),
      body: z.string(), createdAt: z.number().finite(),
      attachments: z.array(z.object({
        id: z.string(), key: z.string(), mime: z.enum(['image/jpeg', 'image/png', 'image/webp']), name: z.string().optional(),
      }).strict()).optional(),
    }).strict()),
  })),
  systemNotifications: z.array(z.object({
    id: z.string(), recipientId: z.string(),
    kind: z.enum(['WITHDRAWAL_FAILED', 'INCOME_RECOVERED', 'INCOME_RELEASED', 'TICKET_REPLY', 'TICKET_RESOLVED', 'CONTENT_REMOVED', 'APPEAL_APPROVED', 'APPEAL_REJECTED', 'PLAYER_VOICE_REMOVED', 'ORDER_CHANGED',
      ...AGENCY_NOTIFICATION_KINDS, ...PLAYER_APPLICATION_NOTIFICATION_KINDS]),
    agency: AgencyNotificationPayloadSchema.optional(),
    playerApplication: z.object({ applicationId: z.string(), version: z.number().int().positive(),
      agencyId: z.string().optional(), dedupeKey: z.string() }).strict().optional(),
    orderId: z.string().optional(), orderEvent: z.enum(['CREATED', 'ACCEPTED', 'BUYER_READY', 'COMPANION_READY', 'IN_SERVICE', 'AWAITING_COMPLETION', 'COMPLETION_REMINDER', 'COMPLETED', 'CANCELLED', 'DISPUTED']).optional(),
    ticketId: z.string().optional(), ticketSubject: z.string().optional(), preview: z.string().optional(),
    targetType: z.enum(['COMMUNITY_POST', 'COMMUNITY_COMMENT']).optional(), targetId: z.string().optional(),
    postId: z.string().optional(), reasonCode: z.enum(moderationTakedownReasonCodes).optional(),
    timestamp: z.number().finite(), readAt: z.number().finite().optional(),
  }).strict()).optional(),
});

export function validateRegionMigrationSource(raw: unknown): void {
  if (!schema.safeParse(raw).success) throw new Error('MIGRATION_STRUCTURE_INVALID');
  const source = raw as z.infer<typeof schema>;
  for (const key of ['users', 'companions', 'orders', 'regionRequests'] as const) {
    const rows = source[key] ?? [];
    if (new Set(rows.map(row => row.id)).size !== rows.length) throw new Error('MIGRATION_IDENTITY_INVALID');
  }
  for (const [key, wallet] of Object.entries(source.wallets)) {
    if (wallet.userId !== key) throw new Error('MIGRATION_IDENTITY_INVALID');
  }
}
