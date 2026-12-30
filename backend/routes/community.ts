import { chatRestriction } from '../domain/chatAccess.js';
import { communityPager, pageQuery } from '../domain/communityPaging.js';
import { personalPage, personalPageQuery } from '../domain/personalPage.js';
import { communityReportReasons } from '../../shared/social.js';
import { APPEAL_REASON_MAX_LENGTH } from '../../shared/moderation.js';
import { profileBio } from '../domain/personalProfile.js';
import type { StoredSocialNotification } from '../domain/social.js';
import {
  buildAuthorModerationView,
  findModerationTarget,
  isContentTakenDown,
  isContentVisibleToViewer,
  reportAttachmentConflict,
  reportAttachmentsInputSchema,
  serializeModerationReport,
  serializeOwnReport,
  serveReportAttachment,
  verifyReportAttachmentInputs,
} from '../domain/moderation.js';
import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type express from 'express';
import formidable, { multipart } from 'formidable';
import { z } from 'zod';
import { GAME_CATALOG, publicPlaylinks } from '../../shared/games.js';
import { communityCommentLimit, communityMaxImageBytes, communityMaxImages, communityMaxTotalBytes, communityPostLimit } from '../../shared/community.js';
import type { Post, PostComment } from '../../shared/types.js';
import type { AppContext } from '../app/context.js';
import type { StoredCommunityComment, StoredCommunityPost } from '../domain/types.js';
import { imageMime } from '../storage/avatarUpload.js';
import { viewerRegion } from '../domain/regionScope.js';
import { rejectIfWordlistBlocked } from '../domain/contentWordlist.js';

const root = fileURLToPath(new URL('../data/community/', import.meta.url));
const path = '/api/community/posts';
const metadata = z.object({
  clientId: z.string().uuid(), content: z.string().trim().max(communityPostLimit), gameId: z.string().nullable(),
}).strict();
const commentBody = z.object({
  clientId: z.string().uuid(), content: z.string().trim().min(1).max(communityCommentLimit), replyToId: z.string().uuid().optional(),
}).strict();
const reportBody = z.object({
  reason: z.enum(communityReportReasons),
  details: z.string().trim().max(500).optional(),
  attachments: reportAttachmentsInputSchema.optional(),
}).strict();
const appealBody = z.object({
  targetType: z.enum(['COMMUNITY_POST', 'COMMUNITY_COMMENT']),
  targetId: z.string().min(1).max(128),
  postId: z.string().min(1).max(128).optional(),
  reason: z.string().trim().min(1).max(APPEAL_REASON_MAX_LENGTH),
}).strict();
const feedQuery = pageQuery.extend({
  feed: z.enum(['latest', 'hot', 'following']).optional(),
  q: z.string().trim().max(128).optional(),
  author: z.string().min(1).max(128).optional(),
  gameId: z.string().min(1).max(128).optional(),
});
const favoriteBody = z.object({ favorited: z.boolean() }).strict();
const likeBody = z.object({ liked: z.boolean() }).strict();

function parseMetadata(raw: string | undefined) {
  try { return metadata.safeParse(JSON.parse(raw ?? '')); }
  catch { return null; }
}

function removeFiles(path: string) {
  try { rmSync(path, { force: true, recursive: true }); } catch { /* Preserve the original request outcome. */ }
}

export function registerCommunityRoutes(app: express.Application, ctx: AppContext, posts: StoredCommunityPost[]) {
  const { authMiddleware, getBanError, getUserById, persistState, sendError } = ctx;
  const userId = (req: express.Request) => (req as express.Request & { authUserId: string }).authUserId;
  const writeAccess: express.RequestHandler = (req, res, next) => {
    const user = getUserById(userId(req));
    if (!user) { sendError(res, 401, 'AUTH_UNAUTHORIZED', 'Unauthorized'); return; }
    const reason = getBanError(user, 'POST');
    if (reason) { sendError(res, 403, 'COMMUNITY_RESTRICTED', reason); return; }
    next();
  };
  const find = (id: string) => posts.find(post => post.id === id);
  const visibleOwner = (viewer: string, ownerId: string) =>
    !ctx.social.blocked(viewer, ownerId) && ctx.social.visible(viewer, ownerId);
  // Community is per region: a viewer sees posts by authors placed in the region they browse.
  const inViewerRegion = (req: express.Request, authorId: string) =>
    viewerRegion(getUserById(userId(req)), req) === getUserById(authorId)?.region;
  const visiblePost = (id: string, viewer: string, req?: express.Request) => {
    const post = find(id);
    return post && !post.accountDeletedAt && isContentVisibleToViewer(post, viewer) && visibleOwner(viewer, post.userId) && (!req || inViewerRegion(req, post.userId)) ? post : undefined;
  };
  const visibleComment = (post: StoredCommunityPost, id: string, viewer: string) =>
    post.comments.find(row => row.id === id && !row.accountDeletedAt && isContentVisibleToViewer(row, viewer) && visibleOwner(viewer, row.userId));
  const listedComment = (c: StoredCommunityComment, actor: string) =>
    !c.accountDeletedAt && !c.deletedAt && !isContentTakenDown(c) && visibleOwner(actor, c.userId);
  const author = (id: string, accountDeletedAt?: number) => {
    const user = getUserById(id);
    if (accountDeletedAt || user?.deletion?.anonymizedAt) return { userId: id, userName: '', userAvatar: '' };
    return { userId: id, userName: user?.username ?? 'Deleted user', userAvatar: user?.avatarUrl ?? '' };
  };
  const describeComment = (row: StoredCommunityComment, viewer: string, visibleIds: Set<string>): PostComment => {
    const takenDown = isContentTakenDown(row);
    const canSeeOriginal = !row.accountDeletedAt && (!takenDown || viewer === row.userId);
    const moderation = buildAuthorModerationView(row, 'COMMUNITY_COMMENT', viewer, ctx.moderationAppeals);
    return {
      ...author(row.userId, row.accountDeletedAt), id: row.id,
      content: canSeeOriginal ? row.content : '',
      ...(row.accountDeletedAt ? { accountDeleted: true } : {}),
      ...(moderation ? { moderation } : {}),
      timestamp: row.timestamp,
      likes: row.likedBy?.filter(id => ctx.social.visible(viewer, id)).length ?? 0, isLiked: row.likedBy?.includes(viewer) ?? false,
      ...(row.replyToUserId && (!row.replyToId || visibleIds.has(row.replyToId)) && ctx.social.visible(viewer, row.replyToUserId) ? { replyToUserName: author(row.replyToUserId).userName } : {}),
    };
  };

  function describe(row: StoredCommunityPost, viewer: string, detail = false): Post {
    const postTakenDown = isContentTakenDown(row);
    const canSeeOriginal = !row.accountDeletedAt && (!postTakenDown || viewer === row.userId);
    const comments = postTakenDown
      ? []
      : !detail ? row.comments.filter(comment => listedComment(comment, viewer))
      // Posts and comments of deleted accounts are not shown and not counted (owner rule, 2026-12-12).
      : row.comments.filter(comment => !comment.accountDeletedAt && isContentVisibleToViewer(comment, viewer) && visibleOwner(viewer, comment.userId));
    const visibleIds = new Set(detail ? comments.map(comment => comment.id) : []);
    const byThread = new Map<string, PostComment[]>();
    for (const comment of detail ? comments : []) {
      if (!comment.threadId) continue;
      const current = byThread.get(comment.threadId) ?? [];
      current.push(describeComment(comment, viewer, visibleIds));
      byThread.set(comment.threadId, current);
    }
    const moderation = buildAuthorModerationView(row, 'COMMUNITY_POST', viewer, ctx.moderationAppeals);
    return {
      ...author(row.userId, row.accountDeletedAt), id: row.id,
      content: canSeeOriginal ? row.content : '',
      ...(row.accountDeletedAt ? { accountDeleted: true } : {}),
      ...(moderation ? { moderation } : {}),
      timestamp: row.timestamp,
      editedAt: row.editedAt,
      gameId: row.gameId ?? undefined,
      gameName: GAME_CATALOG.find(game => game.id === row.gameId)?.name,
      images: canSeeOriginal ? row.imageMimes.map((_, index) => `${path}/${row.id}/images/${index}`) : [],
      isFavorited: row.favoritedBy?.includes(viewer) ?? false,
      likes: row.likedBy.filter(id => ctx.social.visible(viewer, id)).length, isLiked: row.likedBy.includes(viewer), comments: comments.length,
      // A comment the viewer cannot see (deleted, taken down, blocked or deleted account) is left out entirely, with
      // no placeholder. Replies that outlive it are listed at the top level, so the list always matches `comments`.
      ...(detail ? { commentsList: comments.filter(comment => !comment.threadId || !visibleIds.has(comment.threadId)).map(comment => ({
        ...describeComment(comment, viewer, visibleIds),
        replies: byThread.get(comment.id) ?? [],
      })) } : {}),
    };
  }

  function save(row: StoredCommunityPost, previous?: StoredCommunityPost, event?: Omit<StoredSocialNotification, 'id' | 'timestamp' | 'readAt'>) {
    const index = previous ? posts.indexOf(previous) : posts.length;
    posts[index] = row;
    const undoEvent = event ? ctx.social.addEvent(event) : () => {};
    try { persistState(); }
    catch (error) {
      if (previous) posts[index] = previous;
      else posts.pop();
      undoEvent();
      throw error;
    }
  }

  const page = communityPager();
  const invalidPage = (res: express.Response) => sendError(res, 400, 'COMMUNITY_PAGE_INVALID', 'Invalid filters or expired cursor');
  const newest = (a: StoredCommunityPost, b: StoredCommunityPost) => b.timestamp - a.timestamp || b.id.localeCompare(a.id);
  function feed(req: express.Request, res: express.Response, favorites: boolean) {
    const actor = userId(req);
    const parsed = feedQuery.safeParse(req.query);
    if (!parsed.success) return invalidPage(res);
    const { feed = 'latest', q, author, gameId, cursor, limit } = parsed.data;
    const search = q?.toLowerCase();
    const rows = posts.filter(post =>
      !post.accountDeletedAt && !isContentTakenDown(post) && isContentVisibleToViewer(post, actor) &&
      visibleOwner(actor, post.userId) && inViewerRegion(req, post.userId) &&
      (!favorites || post.favoritedBy?.includes(actor)) &&
      (feed !== 'following' || ctx.social.follows(actor, post.userId)) &&
      (!author || author === post.userId) && (!gameId || gameId === post.gameId) &&
      (!search || post.content.toLowerCase().includes(search) || getUserById(post.userId)?.username.toLowerCase().includes(search)));
    res.set('Cache-Control', 'private, no-store');
    if (!favorites && !cursor && !limit && q === undefined && !gameId && (!parsed.data.feed || feed === 'following')) {
      return res.json(rows.sort(newest).map(post => describe(post, actor)));
    }
    const scope = JSON.stringify(['posts', actor, getUserById(actor)?.region, favorites, feed, search, author, gameId]);
    const scores = new Map<string, number>();
    if (feed === 'hot' && !cursor) {
      for (const post of rows) {
        const likes = post.likedBy.filter(id => ctx.social.visible(actor, id)).length;
        const comments = post.comments.filter(c => listedComment(c, actor)).length;
        scores.set(post.id, likes + comments);
      }
    }
    const result = page(scope, rows, parsed.data, (a, b) => (scores.get(b.id) ?? 0) - (scores.get(a.id) ?? 0) || newest(a, b));
    if (!result) return invalidPage(res);
    res.json({ ...result, items: result.items.map(post => describe(post, actor)) });
  }
  app.get(path, authMiddleware, (req, res) => feed(req, res, false));
  app.get('/api/community/favorites', authMiddleware, (req, res) => feed(req, res, true));

  const availablePost = (req: express.Request) => {
    const post = visiblePost(req.params.id, userId(req), req);
    return post && !isContentTakenDown(post) ? post : undefined;
  };
  app.put(path + '/:id/favorite', authMiddleware, writeAccess, (req, res) => {
    const post = availablePost(req);
    if (!post) return sendError(res, 404, 'COMMUNITY_NOT_FOUND', 'Post not found');
    const body = favoriteBody.safeParse(req.body);
    if (!body.success) return sendError(res, 400, 'COMMUNITY_FAVORITE_INVALID', 'Specify favorite state');
    const actor = userId(req);
    const ids = post.favoritedBy ?? [];
    const { favorited } = body.data;
    if (ids.includes(actor) !== favorited) {
      save({ ...post, favoritedBy: favorited ? [...ids, actor] : ids.filter(id => id !== actor) }, post);
    }
    res.set('Cache-Control', 'private, no-store').json({ id: post.id, isFavorited: favorited });
  });
  app.get(path + '/:id/share', authMiddleware, (req, res) => {
    const post = availablePost(req);
    if (!post) return sendError(res, 404, 'COMMUNITY_NOT_FOUND', 'Post not found');
    res.set('Cache-Control', 'private, no-store').json({ url: '/?postId=' + encodeURIComponent(post.id) });
  });
  app.get(path + '/:id/comments', authMiddleware, (req, res) => {
    const post = availablePost(req);
    if (!post) return sendError(res, 404, 'COMMUNITY_NOT_FOUND', 'Post not found');
    const query = pageQuery.safeParse(req.query);
    if (!query.success) return invalidPage(res);
    const actor = userId(req);
    const comments = post.comments.filter(c => listedComment(c, actor));
    const ids = new Set(comments.map(c => c.id));
    const scope = JSON.stringify(['comments', actor, getUserById(actor)?.region, post.id]);
    const result = page(scope, comments, query.data, (a, b) => a.timestamp - b.timestamp || a.id.localeCompare(b.id));
    if (!result) return invalidPage(res);
    res.set('Cache-Control', 'private, no-store').json({ ...result, items: result.items.map(c => ({
      ...describeComment(c, actor, ids),
      ...(c.threadId && ids.has(c.threadId) ? { threadId: c.threadId } : {}),
      ...(c.replyToId && ids.has(c.replyToId) ? { replyToId: c.replyToId } : {}),
    })) });
  });

  app.get(path + '/:id', authMiddleware, (req, res) => {
    const post = visiblePost(req.params.id, userId(req), req);
    if (!post) return sendError(res, 404, 'COMMUNITY_NOT_FOUND', 'Post not found');
    res.set('Cache-Control', 'private, no-store').json(describe(post, userId(req), true));
  });

  app.get(path + '/:id/images/:index', authMiddleware, (req, res, next) => {
    const viewer = userId(req);
    const post = visiblePost(req.params.id, viewer, req);
    const index = Number(req.params.index);
    const mime = /^(0|[1-9]\d*)$/.test(req.params.index) ? post?.imageMimes[index] : undefined;
    if (!post || !mime || post.accountDeletedAt || (isContentTakenDown(post) && post.userId !== viewer)) {
      return sendError(res, 404, 'COMMUNITY_IMAGE_NOT_FOUND', 'Image not found');
    }
    res.set('Cache-Control', 'private, no-store').set('X-Content-Type-Options', 'nosniff').type(mime)
      .sendFile(join(root, post.id, String(index)), { cacheControl: false }, error => { if (error) next(error); });
  });

  app.post(path, authMiddleware, writeAccess, async (req, res, next) => {
    if (!req.is('multipart/form-data')) return sendError(res, 400, 'COMMUNITY_POST_INVALID', 'Submit post content and optional images');
    let temporary: string | undefined;
    let imageFolder: string | undefined;
    try {
      mkdirSync(root, { recursive: true, mode: 0o700 });
      temporary = mkdtempSync(join(root, '.upload-'));
      let fields: Record<string, string[]>;
      let files: Record<string, { filepath: string; mimetype: string | null }[]>;
      try {
        [fields, files] = await formidable({
          uploadDir: temporary, enabledPlugins: [multipart], maxFields: 1, maxFieldsSize: 16_384,
          maxFiles: communityMaxImages, maxFileSize: communityMaxImageBytes, maxTotalFileSize: communityMaxTotalBytes,
        }).parse(req);
      } catch (error) {
        if (res.destroyed) return;
        return sendError(res, (error as { httpCode?: number }).httpCode === 413 ? 413 : 400,
          'COMMUNITY_IMAGE_INVALID', 'Use up to 9 JPEG, PNG or WebP images, 5 MB each and 30 MB total');
      }
      if (res.destroyed) return;
      if (getUserById(userId(req))?.deletion) return sendError(res, 403, 'COMMUNITY_RESTRICTED', 'Account unavailable');
      const data = parseMetadata(fields.metadata?.[0]);
      const images = files.images ?? [];
      if (!data?.success || (!data.data.content && !images.length) ||
        (data.data.gameId !== null && !GAME_CATALOG.some(game => game.id === data.data.gameId))) {
        return sendError(res, 400, 'COMMUNITY_POST_INVALID', 'Enter valid post content and game category');
      }
      const existing = posts.find(post => post.userId === userId(req) && post.clientId === data.data.clientId);
      if (existing?.deletedAt) return sendError(res, 410, 'COMMUNITY_DELETED', 'This post was deleted');
      if (existing) return res.json(describe(existing, userId(req), true));
      if (rejectIfWordlistBlocked(ctx, res, 'content', data.data.content)) return;
      if (Object.keys(files).some(key => key !== 'images')) {
        return sendError(res, 400, 'COMMUNITY_IMAGE_INVALID', 'Invalid image attachment');
      }
      const imageMimes: StoredCommunityPost['imageMimes'] = [];
      for (const image of images) {
        const mime = imageMime(readFileSync(image.filepath));
        if (!mime || mime !== image.mimetype) return sendError(res, 400, 'COMMUNITY_IMAGE_INVALID', 'Choose JPEG, PNG or WebP images');
        imageMimes.push(mime);
      }
      const post: StoredCommunityPost = {
        id: randomUUID(), userId: userId(req), timestamp: Date.now(),
        clientId: data.data.clientId, content: data.data.content, gameId: data.data.gameId,
        imageMimes, likedBy: [], comments: [],
      };
      if (images.length) {
        const folder = join(root, post.id);
        mkdirSync(folder, { mode: 0o700 });
        imageFolder = folder;
        images.forEach((image, index) => renameSync(image.filepath, join(folder, String(index))));
      }
      save(post);
      imageFolder = undefined;
      res.status(201).json(describe(post, userId(req), true));
    } catch (error) { next(error); }
    finally {
      if (imageFolder) removeFiles(imageFolder);
      if (temporary) removeFiles(temporary);
    }
  });

  app.put(path + '/:id/like', authMiddleware, writeAccess, (req, res) => {
    const post = visiblePost(req.params.id, userId(req), req);
    if (!post || post.accountDeletedAt) return sendError(res, 404, 'COMMUNITY_NOT_FOUND', 'Post not found');
    if (isContentTakenDown(post)) return sendError(res, 403, 'CONTENT_TAKEN_DOWN', 'Removed content cannot be interacted with');
    const result = likeBody.safeParse(req.body);
    if (!result.success) return sendError(res, 400, 'COMMUNITY_LIKE_INVALID', 'Choose whether to like this post');
    const viewer = userId(req);
    if (post.likedBy.includes(viewer) === result.data.liked) return res.json(describe(post, viewer, true));
    const likedBy = result.data.liked ? [...post.likedBy, viewer] : post.likedBy.filter(id => id !== viewer);
    const updated = { ...post, likedBy };
    save(updated, post, result.data.liked ? { actorId: viewer, recipientId: post.userId, kind: 'POST_LIKE', postId: post.id } : undefined);
    res.json(describe(updated, viewer, true));
  });

  app.put(path + '/:id/comments/:commentId/like', authMiddleware, writeAccess, (req, res) => {
    const post = visiblePost(req.params.id, userId(req), req);
    if (!post || post.accountDeletedAt) return sendError(res, 404, 'COMMUNITY_NOT_FOUND', 'Post not found');
    if (isContentTakenDown(post)) return sendError(res, 403, 'CONTENT_TAKEN_DOWN', 'Removed content cannot be interacted with');
    const comment = visibleComment(post, req.params.commentId, userId(req));
    if (!comment || comment.accountDeletedAt) return sendError(res, 404, 'COMMUNITY_COMMENT_NOT_FOUND', 'Comment not found');
    if (isContentTakenDown(comment)) return sendError(res, 403, 'CONTENT_TAKEN_DOWN', 'Removed content cannot be interacted with');
    const result = likeBody.safeParse(req.body);
    if (!result.success) return sendError(res, 400, 'COMMUNITY_LIKE_INVALID', 'Choose whether to like this comment');

    const viewer = userId(req);
    const previous = comment.likedBy ?? [];
    if (previous.includes(viewer) === result.data.liked) return res.json(describe(post, viewer, true));
    const likedBy = result.data.liked ? [...previous, viewer] : previous.filter(id => id !== viewer);
    const updated = { ...post, comments: post.comments.map(row => row.id === comment.id ? { ...row, likedBy } : row) };
    save(updated, post, result.data.liked ? {
      actorId: viewer, recipientId: comment.userId, kind: 'COMMENT_LIKE', postId: post.id, commentId: comment.id,
    } : undefined);
    res.json(describe(updated, viewer, true));
  });

  app.post(path + '/:id/comments', authMiddleware, writeAccess, (req, res) => {
    const post = visiblePost(req.params.id, userId(req), req);
    if (!post || post.accountDeletedAt) return sendError(res, 404, 'COMMUNITY_NOT_FOUND', 'Post not found');
    if (isContentTakenDown(post)) return sendError(res, 403, 'CONTENT_TAKEN_DOWN', 'Removed content cannot be commented on');
    const result = commentBody.safeParse(req.body);
    if (!result.success) return sendError(res, 400, 'COMMUNITY_COMMENT_INVALID', 'Enter a comment of up to 500 characters');
    const { clientId, content, replyToId } = result.data;
    const viewer = userId(req);
    if (post.comments.some(comment => comment.clientId === clientId && comment.userId === viewer)) {
      return res.json(describe(post, viewer, true));
    }
    const target = replyToId ? visibleComment(post, replyToId, viewer) : undefined;
    if (replyToId && (!target || target.accountDeletedAt || isContentTakenDown(target))) {
      return sendError(res, 404, 'COMMUNITY_COMMENT_NOT_FOUND', 'Comment not found');
    }
    if (rejectIfWordlistBlocked(ctx, res, 'content', content)) return;
    const comment: StoredCommunityComment = {
      id: randomUUID(), clientId, content, userId: viewer, timestamp: Date.now(),
      ...(target ? { threadId: target.threadId ?? target.id, replyToId: target.id, replyToUserId: target.userId } : {}),
    };
    const updated = { ...post, comments: [...post.comments, comment] };
    save(updated, post, {
      actorId: viewer, recipientId: target?.userId ?? post.userId, kind: target ? 'REPLY' : 'COMMENT',
      postId: post.id, commentId: comment.id,
    });
    res.status(201).json(describe(updated, viewer, true));
  });
  app.delete(path + '/:id/comments/:commentId', authMiddleware, (req, res) => {
    const viewer = userId(req);
    const post = visiblePost(req.params.id, viewer);
    if (!post) return sendError(res, 404, 'COMMUNITY_NOT_FOUND', 'Post not found');
    const comment = post.comments.find(row => row.id === req.params.commentId && ctx.social.visible(viewer, row.userId));
    if (!comment) return sendError(res, 404, 'COMMUNITY_COMMENT_NOT_FOUND', 'Comment not found');
    if (comment.userId !== viewer) return sendError(res, 403, 'COMMUNITY_AUTHOR_ONLY', 'Only the author can delete this comment');
    const updated = comment.deletedAt ? post : {
      ...post, comments: post.comments.map(row => row.id === comment.id ? {...row, deletedAt: Date.now()} : row),
    };
    if (updated !== post) save(updated, post);
    res.json(describe(updated, viewer, true));
  });

  app.get('/api/community/people/:id', authMiddleware, (req, res) => {
    const id = req.params.id;
    const viewer = userId(req);
    const person = ctx.social.visible(viewer, id) && ctx.social.person(id);
    if (!person) return sendError(res, 404, 'RELATIONSHIP_UNAVAILABLE', 'This account is unavailable');
    const relationships = ctx.social.snapshot(id);
    const owner = ctx.getUserById(id);
    res.set('Cache-Control', 'private, no-store').json({
      ...person, canChat: !chatRestriction(ctx, viewer, id, person.companionId ? 'companion' : 'user'),
      bio: owner ? profileBio(ctx, owner) : '', playlinks: publicPlaylinks(owner?.playlinks), followers: relationships.followers.length, following: relationships.following.length,
    });
  });

  app.patch(path + '/:id', (_req, res) => {
    res.set('Allow', 'GET, HEAD, DELETE');
    sendError(res, 405, 'COMMUNITY_POST_IMMUTABLE', 'Published posts cannot be edited');
  });

  app.delete(path + '/:id', authMiddleware, (req, res) => {
    const viewer = userId(req);
    const post = find(req.params.id);
    if (!post || !ctx.social.visible(viewer, post.userId)) return sendError(res, 404, 'COMMUNITY_NOT_FOUND', 'Post not found');
    if (post.userId !== viewer) return sendError(res, 403, 'COMMUNITY_AUTHOR_ONLY', 'Only the author can delete this post');
    if (!post.deletedAt) save({...post, deletedAt: Date.now()}, post);
    res.sendStatus(204);
  });

  async function report(req: express.Request, res: express.Response) {
    const reporterUserId = userId(req);
    const post = visiblePost(req.params.id, reporterUserId);
    if (!post || isContentTakenDown(post) || (!req.params.commentId && post.accountDeletedAt)) {
      return sendError(res, 404, 'COMMUNITY_NOT_FOUND', 'Post not found');
    }
    const comment = req.params.commentId ? visibleComment(post, req.params.commentId, reporterUserId) : undefined;
    if (req.params.commentId && (!comment || comment.accountDeletedAt || isContentTakenDown(comment))) {
      return sendError(res, 404, 'COMMUNITY_COMMENT_NOT_FOUND', 'Comment not found');
    }
    const result = reportBody.safeParse(req.body);
    if (!result.success || (comment?.userId ?? post.userId) === reporterUserId) {
      return sendError(res, 400, 'COMMUNITY_REPORT_INVALID', 'Choose a valid report reason');
    }
    const targetType = comment ? 'COMMUNITY_COMMENT' as const : 'COMMUNITY_POST' as const;
    const targetId = comment?.id ?? post.id;
    const reports = ctx.moderationReports;
    const prior = () => reports.find(item => item.reporterUserId === reporterUserId && item.targetType === targetType && item.targetId === targetId);
    const existing = prior();
    if (existing) return res.set('Cache-Control', 'private, no-store').json(serializeModerationReport(existing, 'user'));
    const { reason, details, attachments: rawAttachments } = result.data;
    const verifiedAttachments = await verifyReportAttachmentInputs(reporterUserId, rawAttachments, reports, sendError, res);
    if (!verifiedAttachments) return;
    const concurrent = prior();
    if (concurrent) return res.set('Cache-Control', 'private, no-store').json(serializeModerationReport(concurrent, 'user'));
    if (reportAttachmentConflict(reports, verifiedAttachments)) {
      return sendError(res, 409, 'REPORT_ATTACHMENT_DUPLICATE', 'Each uploaded image can only be attached once');
    }
    const row = {
      id: randomUUID(),
      reporterUserId,
      targetType,
      targetId,
      targetPostId: post.id,
      reason: details ? reason + ': ' + details : reason,
      status: 'PENDING' as const,
      createdAt: Date.now(),
      ...(verifiedAttachments.length ? { attachments: verifiedAttachments } : {}),
    };
    reports.push(row);
    try { persistState(); }
    catch (error) { reports.pop(); throw error; }
    res.set('Cache-Control', 'private, no-store').status(201).json(serializeModerationReport(row, 'user'));
  }
  app.post(path + '/:id/report', authMiddleware, report);
  app.post(path + '/:id/comments/:commentId/report', authMiddleware, report);
  app.get('/api/moderation/reports', authMiddleware, (req, res) => {
    const query = personalPageQuery.safeParse(req.query);
    const invalid = () => sendError(res, 400, 'REPORT_PAGE_INVALID', 'Invalid pagination');
    if (!query.success) return invalid();
    const rows = ctx.moderationReports.filter(item => item.reporterUserId === userId(req));
    res.set('Cache-Control', 'private, no-store');
    if (query.data.limit === undefined && query.data.cursor === undefined) {
      return res.json(rows.sort((a, b) => b.createdAt - a.createdAt || b.id.localeCompare(a.id)).map(serializeOwnReport));
    }
    const page = personalPage(rows, query.data);
    if (!page) return invalid();
    res.json({ ...page, items: page.items.map(serializeOwnReport) });
  });

  app.get('/api/moderation/reports/:reportId/attachments/:attachmentId', authMiddleware, async (req, res) => {
    const actor = userId(req);
    const item = ctx.moderationReports.find(entry => entry.id === req.params.reportId);
    if (!item) return sendError(res, 404, 'REPORT_NOT_FOUND', 'Report not found');
    if (item.reporterUserId !== actor) return sendError(res, 403, 'REPORT_ATTACHMENT_FORBIDDEN', 'Forbidden');
    await serveReportAttachment(item, req.params.attachmentId, sendError, res);
  });

  app.post('/api/community/appeals', authMiddleware, (req, res) => {
    const actor = userId(req);
    const parsed = appealBody.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 400, 'APPEAL_REASON_INVALID', 'Provide a valid appeal reason (1-1000 characters)');
    }
    const { targetType, targetId, postId, reason } = parsed.data;
    const found = findModerationTarget(posts, targetType, targetId, postId);
    if (!found) return sendError(res, 404, 'MODERATION_TARGET_NOT_FOUND', 'Content not found');
    const target = found.kind === 'COMMUNITY_POST' ? found.post : found.comment;
    if (target.deletedAt || target.accountDeletedAt) {
      return sendError(res, 404, 'MODERATION_TARGET_NOT_FOUND', 'Content not found');
    }
    if (target.userId !== actor) {
      return sendError(res, 403, 'MODERATION_APPEAL_FORBIDDEN', 'Only the content author can submit an appeal');
    }
    if (!isContentTakenDown(target) || !target.moderation?.takenDownAt) {
      return sendError(res, 409, 'CONTENT_NOT_TAKEN_DOWN', 'This content is not currently taken down');
    }
    const takedownAt = target.moderation.takenDownAt;
    const existing = ctx.moderationAppeals.find(
      item => item.targetType === targetType && item.targetId === targetId && item.takedownAt === takedownAt,
    );
    if (existing) {
      if (existing.status === 'PENDING') {
        return sendError(res, 409, 'APPEAL_ALREADY_PENDING', 'An appeal for this content is already under review');
      }
      return sendError(res, 409, 'APPEAL_ALREADY_DECIDED', 'An appeal for this takedown has already been decided');
    }
    const now = Date.now();
    const appeal = {
      id: `apl_${randomUUID().slice(0, 12)}`,
      targetType,
      targetId,
      postId: found.post.id,
      authorUserId: actor,
      reason,
      status: 'PENDING' as const,
      createdAt: now,
      takedownAt,
    };
    const prevLatestAppealId = target.moderation.latestAppealId;
    const auditCountBefore = ctx.auditLogs.length;
    ctx.moderationAppeals.unshift(appeal);
    target.moderation.latestAppealId = appeal.id;
    try {
      ctx.appendAuditLog(actor, 'APPEAL_SUBMIT', 'appeal', appeal.id, {
        contentTargetType: targetType,
        contentTargetId: targetId,
        postId: found.post.id,
        reason,
      });
      persistState();
    } catch (error) {
      ctx.moderationAppeals.shift();
      target.moderation.latestAppealId = prevLatestAppealId;
      if (ctx.auditLogs.length > auditCountBefore) {
        ctx.auditLogs.splice(0, ctx.auditLogs.length - auditCountBefore);
      }
      throw error;
    }
    res.set('Cache-Control', 'private, no-store').status(201).json(appeal);
  });

  app.get('/api/community/appeals', authMiddleware, (req, res) => {
    const actor = userId(req);
    const items = ctx.moderationAppeals
      .filter(item => item.authorUserId === actor)
      .sort((a, b) => b.createdAt - a.createdAt || b.id.localeCompare(a.id));
    res.set('Cache-Control', 'private, no-store').json(items);
  });

  app.get('/api/community/notifications', authMiddleware, (req, res) => {
    const viewer = userId(req);
    const events = ctx.social.listEvents(viewer).map(event => {
      const actor = ctx.social.visible(viewer, event.actorId) ? ctx.social.person(event.actorId) : undefined;
      const post = actor && event.postId ? visiblePost(event.postId, viewer) : undefined;
      return { id: event.id, kind: event.kind, actor, read: !!event.readAt, timestamp: event.timestamp,
        ...(post ? { postId: post.id } : {}),
        ...(post && event.commentId && visibleComment(post, event.commentId, viewer) ? { commentId: event.commentId } : {}),
      };
    });
    res.set('Cache-Control', 'private, no-store').json(events);
  });
  app.put('/api/community/notifications/read', authMiddleware, (req, res) => {
    const id = req.body?.id;
    if (id !== undefined && (typeof id !== 'string' || !id)) return sendError(res, 400, 'NOTIFICATION_INVALID', 'Invalid notification');
    if (!ctx.social.markRead(userId(req), id)) return sendError(res, 404, 'NOTIFICATION_NOT_FOUND', 'Notification not found');
    res.sendStatus(204);
  });

}
