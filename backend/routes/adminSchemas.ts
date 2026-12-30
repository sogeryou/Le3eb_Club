import type express from 'express';
import { z } from 'zod';
import { businessRoles } from '../../shared/adminAccounts.js';
import { profileCountries } from '../../shared/personalProfile.js';
import { isValidNickname, normalizeNickname } from '../../shared/registration.js';
import { MODERATION_REASON_MAX_LENGTH, moderationTakedownReasonCodes } from '../../shared/moderation.js';
import type { SendError } from '../app/context.js';

// Request bodies for admin write routes. Each route keeps its own error code
// so existing clients see the same codes as before; these schemas only make
// sure the shape, type and size of every field are checked before use.

const note = z.string().max(1000);
const banModuleKeys = ['ORDER', 'ACCEPT_ORDER', 'RECHARGE', 'WITHDRAW', 'PRIVATE_CHAT', 'GROUP_CHAT', 'POST'] as const;

const adminCandidate = z.object({ email: z.string().trim().email().max(254) }).strict();

export const adminBodies = {
  adminCandidate,
  grantAdmin: adminCandidate.extend({ roleTemplate: z.enum(businessRoles) }),
  companionReview: z.object({
    action: z.enum(['APPROVE', 'REJECT']),
    reason: z.string().max(1000).optional(),
    expectedUpdatedAt: z.number().optional(),
  }),
  reviewModerate: z.object({
    action: z.enum(['APPROVE', 'REJECT']),
    reason: note.optional(),
  }),
  // The deltas keep their dedicated whole-number check (ADMIN_WALLET_DELTA_INVALID).
  walletAdjust: z.object({
    coinDelta: z.unknown(),
    diamondDelta: z.unknown(),
    reason: z.string().max(500).optional(),
  }).strict(),
  voucher: z.object({
    coins: z.number().int().positive().max(1_000_000),
    code: z.string().max(64).optional(),
  }),
  accountStatus: z.object({
    accountStatus: z.enum(['ACTIVE', 'FROZEN', 'RISK_HOLD']),
    banModules: z.record(z.enum(banModuleKeys), z.boolean()).optional(),
  }).refine(body => !body.banModules || Object.keys(body.banModules).every(key => (banModuleKeys as readonly string[]).includes(key))),
  profile: z.object({
    username: z.string().max(128).refine(isValidNickname).transform(normalizeNickname).optional(),
    gender: z.enum(['M', 'F', 'U']).optional(),
    phone: z.string().max(32).optional(),
    country: z.string().refine(value => profileCountries.includes(value)).optional(),
  }),
  withdrawalReview: z.object({
    decision: z.enum(['APPROVE', 'REJECT']),
    note: note.optional(),
  }),
  reportResolve: z.object({
    status: z.enum(['RESOLVED', 'DISMISSED']),
    note: note.optional(),
    action: z.enum(['NONE', 'TAKEDOWN', 'RESTORE']).optional(),
    reasonCode: z.enum(moderationTakedownReasonCodes).optional(),
    supportNote: z.string().trim().max(MODERATION_REASON_MAX_LENGTH).optional(),
  }),
  contentTakedown: z.object({
    reasonCode: z.enum(moderationTakedownReasonCodes),
    supportNote: z.string().trim().max(MODERATION_REASON_MAX_LENGTH).optional(),
    reportId: z.string().min(1).max(128).optional(),
  }),
  contentRestore: z.object({
    note: note.optional(),
  }),
  appealDecision: z.object({
    decision: z.enum(['APPROVE_RESTORE', 'REJECT']),
    note: note.optional(),
  }),
};

/** Parses req.body with `schema`; on failure sends `status`/`code` and returns null. */
export function parseAdminBody<T extends z.ZodTypeAny>(
  schema: T, req: express.Request, res: express.Response, sendError: SendError,
  code: string, message: string, status = 400,
): z.infer<T> | null {
  const parsed = schema.safeParse(req.body ?? {});
  if (parsed.success) return parsed.data;
  sendError(res, status, code, message, { issues: parsed.error.issues.map(issue => ({ path: issue.path.join('.'), message: issue.message })) });
  return null;
}
