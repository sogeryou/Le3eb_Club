export const REPORT_MAX_ATTACHMENTS = 3;
export const REPORT_ATTACHMENT_MAX_BYTES = 5 * 1024 * 1024;
export const APPEAL_REASON_MAX_LENGTH = 1000;
export const MODERATION_REASON_MAX_LENGTH = 500;

export const CONTENT_WORDLIST_BLOCKED_CODE = 'CONTENT_WORDLIST_BLOCKED' as const;
export const contentWordlistFields = [
  'content',
  'username',
  'bio',
  'intro',
  'introduction',
  'coverIntro',
  'nickname',
  'style',
  'name',
  'description',
] as const;
export type ContentWordlistField = typeof contentWordlistFields[number];

export const reportAttachmentMimes = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type ReportAttachmentMime = typeof reportAttachmentMimes[number];

export const moderationTakedownReasonCodes = [
  'SPAM',
  'NSFW',
  'HARASSMENT',
  'SCAM',
  'COPYRIGHT',
  'OTHER',
] as const;
export type ModerationTakedownReasonCode = typeof moderationTakedownReasonCodes[number];

export interface ReportAttachmentInput {
  key: string;
  name?: string;
}

export interface ReportAttachmentView {
  id: string;
  mime: ReportAttachmentMime;
  name?: string;
  url: string;
}

/** One row of GET /api/moderation/reports: a report the signed-in user filed. */
export interface MyReportView {
  id: string;
  targetType: 'USER' | 'ORDER' | 'COMPANION' | 'COMMUNITY_POST' | 'COMMUNITY_COMMENT';
  targetId: string;
  /** Present for a reported comment: the post it belongs to. */
  targetPostId?: string;
  reason: string;
  status: 'PENDING' | 'RESOLVED' | 'DISMISSED';
  createdAt: number;
  resolvedAt: number | null;
  attachments?: ReportAttachmentView[];
}

export type ModerationTargetType = 'COMMUNITY_POST' | 'COMMUNITY_COMMENT';
export type ModerationAppealStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface ContentModerationAppealView {
  id: string;
  status: ModerationAppealStatus;
  reason: string;
  createdAt: number;
  reviewedAt?: number;
  reviewNote?: string;
}

export interface ContentModerationView {
  status: 'TAKEN_DOWN' | 'RESTORED';
  reasonCode?: ModerationTakedownReasonCode;
  supportNote?: string;
  takenDownAt?: number;
  restoredAt?: number;
  appeal?: ContentModerationAppealView;
}

export interface ModerationAppealView {
  id: string;
  targetType: ModerationTargetType;
  targetId: string;
  postId: string;
  authorUserId: string;
  reason: string;
  status: ModerationAppealStatus;
  createdAt: number;
  reviewedAt?: number;
  reviewedBy?: string;
  reviewNote?: string;
  takedownAt: number;
}
