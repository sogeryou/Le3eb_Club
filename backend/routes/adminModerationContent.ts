import type express from 'express';
import type { AppContext } from '../app/context.js';
import { findModerationTarget, isContentTakenDown } from '../domain/moderation.js';
import { adminRegionMatches } from '../domain/regionScope.js';
import { sendCommunityImage } from '../storage/communityImage.js';

export function registerAdminModerationContent(app: express.Application, ctx: AppContext) {
  const { authMiddleware, requireAdmin, sendError } = ctx;

  function register(base: string, source: 'report' | 'appeal') {
    const path = base + '/:id/content';
    app.get([path, path + '/images/:index'], authMiddleware, requireAdmin('REVIEW_MODERATE'), (req, res, next) => {
      res.set('Cache-Control', 'private, no-store');
      const unavailable = () => sendError(res, 404, 'MODERATION_CONTENT_UNAVAILABLE', 'Content unavailable');
      const record = source === 'report'
        ? ctx.moderationReports.find(r => r.id === req.params.id)
        : ctx.moderationAppeals.find(a => a.id === req.params.id);
      if (!record) return unavailable();

      // Match the queue's optional region filter, independent of the moderator's personal region.
      const appeal = 'authorUserId' in record;
      const ownerId = appeal ? record.authorUserId : record.reporterUserId;
      if (!adminRegionMatches(req, ctx.getUserById(ownerId)?.region)) return unavailable();

      const { targetType, targetId } = record;
      const postId = appeal ? record.postId : record.targetPostId;
      if (targetType !== 'COMMUNITY_POST' && targetType !== 'COMMUNITY_COMMENT') return unavailable();
      // Do not fall back to searching unrelated threads for a comment.
      if (targetType === 'COMMUNITY_COMMENT' && !postId) return unavailable();
      const found = findModerationTarget(ctx.communityPosts, targetType, targetId, postId);
      if (!found || (postId && found.post.id !== postId)) return unavailable();
      const { post, comment } = found;
      const target = comment ?? post;
      const author = ctx.getUserById(target.userId);
      if (!author || author.deletion?.anonymizedAt || (appeal && record.authorUserId !== author.id) ||
          post.deletedAt || post.accountDeletedAt || target.deletedAt || target.accountDeletedAt) return unavailable();

      if (req.params.index !== undefined) {
        if (comment) return unavailable();
        return sendCommunityImage(post, req.params.index, res, next, unavailable);
      }
      res.json({
        targetType, targetId, postId: post.id,
        authorUserId: author.id, authorUsername: author.username,
        content: target.content, timestamp: target.timestamp,
        targetModerationStatus: isContentTakenDown(target) ? 'TAKEN_DOWN' : 'ACTIVE',
        images: comment ? [] : post.imageMimes.map((_, i) => base + '/' + encodeURIComponent(record.id) + '/content/images/' + i),
      });
    });
  }

  register('/api/admin/operations/reports', 'report');
  register('/api/admin/moderation/appeals', 'appeal');
}
