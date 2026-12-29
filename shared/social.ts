import type { Playlink } from './types.js';
import type { ReportAttachmentView } from './moderation.js';

export type SocialPerson = {
  id: string;
  name: string;
  avatarUrl: string | null;
  companionId?: string;
};

export type ProfilePerson = SocialPerson & { canChat: boolean; followers: number; following: number; bio: string | null; playlinks: Playlink[] };

export type RelationshipSnapshot = {
  following: SocialPerson[];
  followers: SocialPerson[];
  friends: SocialPerson[];
  blocked: SocialPerson[];
};

export type RelationshipAction = 'follow' | 'unfollow' | 'block' | 'unblock';
export type SocialNotificationKind = 'FOLLOW' | 'POST_LIKE' | 'COMMENT' | 'REPLY' | 'COMMENT_LIKE';
export type SocialNotification = {
  id: string;
  kind: SocialNotificationKind;
  actor?: SocialPerson;
  timestamp: number;
  read: boolean;
  postId?: string;
  commentId?: string;
};

export const communityReportReasons = ['SPAM', 'HARASSMENT', 'INAPPROPRIATE', 'OTHER'] as const;
export type CommunityReportReason = typeof communityReportReasons[number];
export type CommunityReport = {
  id: string;
  targetType: 'COMMUNITY_POST' | 'COMMUNITY_COMMENT' | 'USER';
  targetId: string;
  targetPostId?: string;
  reason: string;
  status: 'PENDING' | 'RESOLVED' | 'DISMISSED';
  createdAt: number;
  attachments?: ReportAttachmentView[];
};
