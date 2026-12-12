import { randomBytes } from 'node:crypto';
import type { ModerationTakedownReasonCode, ModerationTargetType } from '../../shared/moderation.js';
import type { ContentNotificationKind } from '../../shared/tickets.js';
import type { StoredSystemNotification } from '../routes/ops.js';

/**
 * Tells a content author, in the notification center (System tab), that their post or comment
 * was taken down, or how their appeal was decided. Uses the same systemNotifications list as
 * support tickets. Returns an undo function for callers that roll back on a failed persist.
 */
export function pushContentNotification(
  list: StoredSystemNotification[],
  input: {
    recipientId: string;
    kind: ContentNotificationKind;
    targetType: ModerationTargetType;
    targetId: string;
    postId: string;
    reasonCode?: ModerationTakedownReasonCode;
  },
  timestamp = Date.now(),
): () => void {
  const notification: StoredSystemNotification = {
    id: `sn_${randomBytes(8).toString('hex')}`,
    recipientId: input.recipientId,
    kind: input.kind,
    targetType: input.targetType,
    targetId: input.targetId,
    postId: input.postId,
    ...(input.reasonCode ? { reasonCode: input.reasonCode } : {}),
    timestamp,
  };
  list.unshift(notification);
  return () => {
    const index = list.indexOf(notification);
    if (index >= 0) list.splice(index, 1);
  };
}
