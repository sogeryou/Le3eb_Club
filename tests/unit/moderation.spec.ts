import { describe, expect, it } from 'vitest';
import {
  applyContentRestore,
  applyContentTakedown,
  buildAuthorModerationView,
  deriveTakedownReasonCode,
  isContentTakenDown,
  isContentVisibleToViewer,
  serializeModerationReport,
} from '../../backend/domain/moderation.js';
import type { ModerationAppeal, ModerationReport, StoredCommunityPost } from '../../backend/domain/types.js';
import {
  isOwnedReportAttachmentKey,
  isValidReportAttachmentKey,
  reportAttachmentKey,
  sanitizeReportAttachmentName,
} from '../../backend/storage/reportAttachment.js';

describe('report attachment keys and filename sanitization', () => {
  it('generates valid per-user keys and rejects foreign or traversal keys', () => {
    const key = reportAttachmentKey('user_123', 'image/png');
    expect(key).toMatch(/^uploads\/user_123\/reports\/[a-f0-9]{32}\.png$/);
    expect(isOwnedReportAttachmentKey(key, 'user_123')).toBe(true);
    expect(isValidReportAttachmentKey(key)).toBe(true);
    expect(isOwnedReportAttachmentKey(key, 'user_999')).toBe(false);
    expect(isOwnedReportAttachmentKey('uploads/user_123/reports/../../secret.png', 'user_123')).toBe(false);
    expect(isOwnedReportAttachmentKey('uploads/user_123/avatars/' + 'a'.repeat(32) + '.png', 'user_123')).toBe(false);
    expect(isValidReportAttachmentKey('backups/storage.json')).toBe(false);
  });

  it('strips control and bidi override characters from attachment names', () => {
    expect(sanitizeReportAttachmentName('  evidence\u202e\x00shot.png  ')).toBe('evidenceshot.png');
    expect(sanitizeReportAttachmentName('   ')).toBeUndefined();
    expect(sanitizeReportAttachmentName(undefined)).toBeUndefined();
  });
});

describe('content moderation state transitions and PR #46 compatibility', () => {
  const makePost = (overrides: Partial<StoredCommunityPost> = {}): StoredCommunityPost => ({
    id: 'post_1',
    clientId: 'client_1',
    userId: 'author_1',
    content: 'Original post text',
    gameId: 'pubg',
    timestamp: 1000,
    imageMimes: ['image/png'],
    likedBy: [],
    comments: [],
    ...overrides,
  });

  it('hides taken-down content from other viewers while keeping reasonCode and optional supportNote visible to the author', () => {
    const post = makePost();
    applyContentTakedown(post, { reasonCode: 'SPAM', supportNote: 'Repeated links', adminId: 'admin_1', now: 2000, reportId: 'rep_1' });

    expect(isContentTakenDown(post)).toBe(true);
    expect(isContentVisibleToViewer(post, 'other_user')).toBe(false);
    expect(isContentVisibleToViewer(post, 'author_1')).toBe(true);

    expect(buildAuthorModerationView(post, 'COMMUNITY_POST', 'other_user', [])).toBeUndefined();
    expect(buildAuthorModerationView(post, 'COMMUNITY_POST', 'author_1', [])).toEqual({
      status: 'TAKEN_DOWN',
      reasonCode: 'SPAM',
      supportNote: 'Repeated links',
      takenDownAt: 2000,
    });

    expect(deriveTakedownReasonCode('SPAM: ads')).toBe('SPAM');
    expect(deriveTakedownReasonCode('INAPPROPRIATE: bad')).toBe('NSFW');
    expect(deriveTakedownReasonCode('HARASSMENT: abuse')).toBe('HARASSMENT');
    expect(deriveTakedownReasonCode('FRAUD: scam')).toBe('SCAM');
    expect(deriveTakedownReasonCode('COPYRIGHT: dmca')).toBe('COPYRIGHT');
    expect(deriveTakedownReasonCode('UNKNOWN')).toBe('OTHER');
  });

  it('surfaces appeal status and restored status only to the content author', () => {
    const post = makePost();
    applyContentTakedown(post, { reasonCode: 'HARASSMENT', adminId: 'admin_1', now: 2000 });
    const appeal: ModerationAppeal = {
      id: 'apl_1',
      targetType: 'COMMUNITY_POST',
      targetId: post.id,
      postId: post.id,
      authorUserId: 'author_1',
      reason: 'Context was misunderstood',
      status: 'PENDING',
      createdAt: 2500,
      takedownAt: 2000,
    };
    post.moderation!.latestAppealId = appeal.id;

    expect(buildAuthorModerationView(post, 'COMMUNITY_POST', 'author_1', [appeal])).toMatchObject({
      status: 'TAKEN_DOWN',
      appeal: { id: 'apl_1', status: 'PENDING', reason: 'Context was misunderstood' },
    });

    appeal.status = 'APPROVED';
    appeal.reviewedAt = 3000;
    appeal.reviewNote = 'Confirmed benign';
    applyContentRestore(post, { adminId: 'admin_1', now: 3000, latestAppealId: appeal.id });

    expect(isContentTakenDown(post)).toBe(false);
    expect(isContentVisibleToViewer(post, 'other_user')).toBe(true);
    expect(buildAuthorModerationView(post, 'COMMUNITY_POST', 'other_user', [appeal])).toBeUndefined();
    expect(buildAuthorModerationView(post, 'COMMUNITY_POST', 'author_1', [appeal])).toEqual({
      status: 'RESTORED',
      restoredAt: 3000,
      appeal: {
        id: 'apl_1',
        status: 'APPROVED',
        reason: 'Context was misunderstood',
        createdAt: 2500,
        reviewedAt: 3000,
        reviewNote: 'Confirmed benign',
      },
    });
  });

  it('keeps moderation fields strictly orthogonal to PR #46 accountDeletedAt and deletedAt', () => {
    const post = makePost({ accountDeletedAt: 1500 });
    applyContentTakedown(post, { reasonCode: 'OTHER', supportNote: 'Compliance removal', adminId: 'admin_1', now: 2000 });
    expect(post.accountDeletedAt).toBe(1500);
    expect(post.deletedAt).toBeUndefined();
    expect(buildAuthorModerationView(post, 'COMMUNITY_POST', 'author_1', [])).toBeUndefined();

    applyContentRestore(post, { adminId: 'admin_1', now: 3000 });
    expect(post.accountDeletedAt).toBe(1500);
    expect(post.moderation?.status).toBe('ACTIVE');
    expect(buildAuthorModerationView(post, 'COMMUNITY_POST', 'author_1', [])).toBeUndefined();

    const authorDeleted = makePost({ deletedAt: 1800 });
    expect(isContentVisibleToViewer(authorDeleted, 'author_1')).toBe(false);
    expect(isContentVisibleToViewer(authorDeleted, 'other_user')).toBe(false);
  });

  it('serializes report attachments with scoped URLs and never leaks raw storage keys', () => {
    const report: ModerationReport = {
      id: 'rep_1',
      reporterUserId: 'user_1',
      targetType: 'COMMUNITY_POST',
      targetId: 'post_1',
      targetPostId: 'post_1',
      reason: 'SPAM',
      status: 'PENDING',
      createdAt: 1000,
      attachments: [
        { id: 'ratt_1', key: 'uploads/user_1/reports/' + 'a'.repeat(32) + '.png', mime: 'image/png', name: 'proof.png' },
      ],
    };

    const userView = serializeModerationReport(report, 'user');
    expect(userView.attachments).toEqual([
      { id: 'ratt_1', mime: 'image/png', name: 'proof.png', url: '/api/moderation/reports/rep_1/attachments/ratt_1' },
    ]);
    expect(JSON.stringify(userView)).not.toContain('uploads/user_1/reports/');

    const adminView = serializeModerationReport(report, 'admin');
    expect(adminView.attachments).toEqual([
      { id: 'ratt_1', mime: 'image/png', name: 'proof.png', url: '/api/admin/operations/reports/rep_1/attachments/ratt_1' },
    ]);
    expect(JSON.stringify(adminView)).not.toContain('uploads/user_1/reports/');
  });
});
