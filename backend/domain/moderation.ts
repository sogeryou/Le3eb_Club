import { randomBytes } from 'node:crypto';
import type express from 'express';
import { z } from 'zod';
import {
  REPORT_MAX_ATTACHMENTS,
  type ContentModerationView,
  type ModerationTakedownReasonCode,
  type ModerationTargetType,
  type MyReportView,
  type ReportAttachmentView,
} from '../../shared/moderation.js';
import type { SendError } from '../app/context.js';
import type {
  ModerationAppeal,
  ModerationReport,
  StoredCommunityComment,
  StoredCommunityPost,
  StoredContentModeration,
  StoredReportAttachment,
} from './types.js';
import {
  isOwnedReportAttachmentKey,
  readStoredReportAttachment,
  sanitizeReportAttachmentName,
  verifyStoredReportAttachment,
} from '../storage/reportAttachment.js';

export const reportAttachmentsInputSchema = z.array(
  z.object({
    key: z.string().min(1).max(256),
    name: z.string().max(200).optional(),
  }).strict(),
).max(REPORT_MAX_ATTACHMENTS);

export function isContentTakenDown(item: { moderation?: StoredContentModeration } | undefined): boolean {
  return item?.moderation?.status === 'TAKEN_DOWN';
}

export function isContentVisibleToViewer(
  item: { userId: string; deletedAt?: number; moderation?: StoredContentModeration },
  viewerId: string,
): boolean {
  if (item.deletedAt) return false;
  if (isContentTakenDown(item)) return item.userId === viewerId;
  return true;
}

export function findLatestAppealForTarget(
  appeals: ModerationAppeal[],
  targetType: ModerationTargetType,
  targetId: string,
  moderation?: StoredContentModeration,
): ModerationAppeal | undefined {
  if (moderation?.latestAppealId) {
    const linked = appeals.find(item => item.id === moderation.latestAppealId);
    if (linked) return linked;
  }
  const matching = appeals
    .filter(item => item.targetType === targetType && item.targetId === targetId)
    .sort((a, b) => b.createdAt - a.createdAt || b.id.localeCompare(a.id));
  return matching[0];
}

export function deriveTakedownReasonCode(reportReason?: string): ModerationTakedownReasonCode {
  const prefix = (reportReason ?? '').split(':')[0].trim().toUpperCase();
  if (prefix === 'SPAM' || prefix === 'ADVERTISING') return 'SPAM';
  if (prefix === 'INAPPROPRIATE' || prefix === 'PORNOGRAPHY' || prefix === 'NSFW') return 'NSFW';
  if (prefix === 'HARASSMENT' || prefix === 'FLAMEBAITING') return 'HARASSMENT';
  if (prefix === 'FRAUD' || prefix === 'SCAM' || prefix === 'OFFLINE_TRANSACTION') return 'SCAM';
  if (prefix === 'COPYRIGHT') return 'COPYRIGHT';
  return 'OTHER';
}

/**
 * Returns author-only moderation state. Never returned to other viewers, and
 * strictly orthogonal to PR #46 accountDeletedAt (deleted-account tombstones
 * take precedence and do not expose moderation/appeal actions).
 */
export function buildAuthorModerationView(
  item: {
    id: string;
    userId: string;
    accountDeletedAt?: number;
    moderation?: StoredContentModeration;
  },
  targetType: ModerationTargetType,
  viewerId: string,
  appeals: ModerationAppeal[],
): ContentModerationView | undefined {
  if (viewerId !== item.userId) return undefined;
  if (item.accountDeletedAt) return undefined;
  const mod = item.moderation;
  if (!mod) return undefined;

  const latest = findLatestAppealForTarget(appeals, targetType, item.id, mod);
  const appealView = latest && (mod.status === 'TAKEN_DOWN' ? latest.takedownAt === mod.takenDownAt : true)
    ? {
        id: latest.id,
        status: latest.status,
        reason: latest.reason,
        createdAt: latest.createdAt,
        ...(latest.reviewedAt !== undefined ? { reviewedAt: latest.reviewedAt } : {}),
        ...(latest.reviewNote ? { reviewNote: latest.reviewNote } : {}),
      }
    : undefined;

  if (mod.status === 'TAKEN_DOWN') {
    const supportNote = (mod.supportNote ?? mod.reason)?.trim();
    return {
      status: 'TAKEN_DOWN',
      reasonCode: mod.reasonCode ?? 'OTHER',
      ...(supportNote ? { supportNote } : {}),
      ...(mod.takenDownAt !== undefined ? { takenDownAt: mod.takenDownAt } : {}),
      ...(appealView ? { appeal: appealView } : {}),
    };
  }

  if (mod.restoredAt !== undefined) {
    return {
      status: 'RESTORED',
      ...(mod.restoredAt !== undefined ? { restoredAt: mod.restoredAt } : {}),
      ...(appealView ? { appeal: appealView } : {}),
    };
  }

  return undefined;
}

/**
 * Applies violation takedown without touching deletedAt or accountDeletedAt.
 */
export function applyContentTakedown<T extends { moderation?: StoredContentModeration }>(
  target: T,
  input: { reasonCode: ModerationTakedownReasonCode; supportNote?: string; adminId: string; now: number; reportId?: string },
): StoredContentModeration {
  const cleanNote = input.supportNote?.trim();
  const next: StoredContentModeration = {
    status: 'TAKEN_DOWN',
    reasonCode: input.reasonCode,
    ...(cleanNote ? { supportNote: cleanNote } : {}),
    takenDownAt: input.now,
    takenDownBy: input.adminId,
    ...(input.reportId ? { reportId: input.reportId } : {}),
  };
  target.moderation = next;
  return next;
}

/**
 * Restores content visibility without touching deletedAt or accountDeletedAt.
 */
export function applyContentRestore<T extends { moderation?: StoredContentModeration }>(
  target: T,
  input: { adminId: string; now: number; latestAppealId?: string },
): StoredContentModeration {
  const prev = target.moderation;
  const next: StoredContentModeration = {
    ...(prev ?? {}),
    status: 'ACTIVE',
    restoredAt: input.now,
    restoredBy: input.adminId,
    ...(input.latestAppealId ? { latestAppealId: input.latestAppealId } : {}),
  };
  target.moderation = next;
  return next;
}

export function findModerationTarget(
  posts: StoredCommunityPost[],
  targetType: ModerationTargetType,
  targetId: string,
  postId?: string,
):
  | { kind: 'COMMUNITY_POST'; post: StoredCommunityPost; comment?: undefined }
  | { kind: 'COMMUNITY_COMMENT'; post: StoredCommunityPost; comment: StoredCommunityComment }
  | null {
  if (targetType === 'COMMUNITY_POST') {
    const post = posts.find(row => row.id === targetId);
    return post ? { kind: 'COMMUNITY_POST', post } : null;
  }
  if (postId) {
    const post = posts.find(row => row.id === postId);
    const comment = post?.comments.find(row => row.id === targetId);
    return post && comment ? { kind: 'COMMUNITY_COMMENT', post, comment } : null;
  }
  for (const post of posts) {
    const comment = post.comments.find(row => row.id === targetId);
    if (comment) return { kind: 'COMMUNITY_COMMENT', post, comment };
  }
  return null;
}

export function serializeReportAttachments(
  reportId: string,
  attachments: StoredReportAttachment[] | undefined,
  scope: 'user' | 'admin',
): ReportAttachmentView[] | undefined {
  if (!attachments?.length) return undefined;
  const base = scope === 'admin'
    ? `/api/admin/operations/reports/${encodeURIComponent(reportId)}/attachments`
    : `/api/moderation/reports/${encodeURIComponent(reportId)}/attachments`;
  return attachments.map(att => ({
    id: att.id,
    mime: att.mime,
    ...(att.name ? { name: att.name } : {}),
    url: `${base}/${encodeURIComponent(att.id)}`,
  }));
}

export function serializeModerationReport(report: ModerationReport, scope: 'user' | 'admin') {
  const { attachments, ...rest } = report;
  const safeAttachments = serializeReportAttachments(report.id, attachments, scope);
  return {
    ...rest,
    ...(safeAttachments ? { attachments: safeAttachments } : {}),
  };
}

/** What a reporter sees of their own report: no staff identity and no internal resolution note. */
export function serializeOwnReport(report: ModerationReport): MyReportView {
  const attachments = serializeReportAttachments(report.id, report.attachments, 'user');
  return {
    id: report.id,
    targetType: report.targetType,
    targetId: report.targetId,
    ...(report.targetPostId ? { targetPostId: report.targetPostId } : {}),
    reason: report.reason,
    status: report.status,
    createdAt: report.createdAt,
    resolvedAt: report.resolvedAt ?? null,
    ...(attachments ? { attachments } : {}),
  };
}

export async function verifyReportAttachmentInputs(
  ownerId: string,
  inputs: ReadonlyArray<{ key?: string; name?: string }> | undefined,
  existingReports: ModerationReport[],
  sendError: SendError,
  res: express.Response,
): Promise<StoredReportAttachment[] | null> {
  if (!inputs?.length) return [];
  if (inputs.length > REPORT_MAX_ATTACHMENTS) {
    sendError(res, 400, 'REPORT_ATTACHMENTS_INVALID', `Up to ${REPORT_MAX_ATTACHMENTS} image attachments are allowed`);
    return null;
  }
  const seenKeys = new Set<string>();
  const usedKeys = new Set<string>();
  for (const report of existingReports) {
    for (const att of report.attachments ?? []) usedKeys.add(att.key);
  }
  const verified: StoredReportAttachment[] = [];
  for (const item of inputs) {
    const key = typeof item.key === 'string' ? item.key : '';
    if (!key) {
      sendError(res, 400, 'REPORT_ATTACHMENTS_INVALID', 'Invalid report attachment key');
      return null;
    }
    if (!isOwnedReportAttachmentKey(key, ownerId)) {
      sendError(res, 403, 'REPORT_ATTACHMENT_FORBIDDEN', 'Attachment does not belong to this account');
      return null;
    }
    if (seenKeys.has(key) || usedKeys.has(key)) {
      sendError(res, 409, 'REPORT_ATTACHMENT_DUPLICATE', 'Each uploaded image can only be attached once');
      return null;
    }
    seenKeys.add(key);
    const check = await verifyStoredReportAttachment(ownerId, key);
    if (!check.ok) {
      if (check.reason === 'forbidden') {
        sendError(res, 403, 'REPORT_ATTACHMENT_FORBIDDEN', 'Attachment does not belong to this account');
      } else if (check.reason === 'unavailable') {
        sendError(res, 503, 'REPORT_STORAGE_UNAVAILABLE', 'Report attachment storage is not configured');
      } else {
        sendError(res, 422, 'REPORT_ATTACHMENT_UNVERIFIED', 'Upload a valid JPEG, PNG or WebP image before submitting');
      }
      return null;
    }
    const cleanName = sanitizeReportAttachmentName(item.name);
    verified.push({
      id: `ratt_${randomBytes(6).toString('hex')}`,
      key,
      mime: check.mime,
      ...(cleanName ? { name: cleanName } : {}),
    });
  }
  return verified;
}

// Verification awaits storage I/O. Recheck immediately before the synchronous insert
// so concurrent requests across community and general reports cannot reuse a key.
export function reportAttachmentConflict(existing: ModerationReport[], attachments: StoredReportAttachment[]) {
  return attachments.length > 0 && existing.some(report =>
    report.attachments?.some(saved => attachments.some(item => item.key === saved.key)));
}

export async function serveReportAttachment(
  report: ModerationReport,
  attachmentId: string,
  sendError: SendError,
  res: express.Response,
) {
  const att = report.attachments?.find(item => item.id === attachmentId);
  if (!att || !isOwnedReportAttachmentKey(att.key, report.reporterUserId)) {
    return sendError(res, 404, 'REPORT_ATTACHMENT_NOT_FOUND', 'Attachment not found');
  }
  const file = await readStoredReportAttachment(att.key, att.mime);
  if (!file) {
    return sendError(res, 404, 'REPORT_ATTACHMENT_NOT_FOUND', 'Attachment not found');
  }
  return res
    .set('Cache-Control', 'private, no-store')
    .set('X-Content-Type-Options', 'nosniff')
    .set('Content-Security-Policy', "default-src 'none'")
    .set('Content-Disposition', 'inline')
    .type(file.mime)
    .send(file.bytes);
}
