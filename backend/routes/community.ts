import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type express from 'express';
import formidable, { multipart } from 'formidable';
import { z } from 'zod';
import { GAME_CATALOG } from '../../shared/games.js';
import { communityCommentLimit, communityMaxImageBytes, communityMaxImages, communityMaxTotalBytes, communityPostLimit } from '../../shared/community.js';
import type { Post, PostComment } from '../../shared/types.js';
import type { AppContext } from '../app/context.js';
import type { StoredCommunityComment, StoredCommunityPost } from '../domain/types.js';
import { imageMime } from '../storage/avatarUpload.js';

const root = fileURLToPath(new URL('../data/community/', import.meta.url));
const path = '/api/community/posts';
const metadata = z.object({
  clientId: z.string().uuid(), content: z.string().trim().max(communityPostLimit), gameId: z.string().nullable(),
}).strict();
const commentBody = z.object({
  clientId: z.string().uuid(), content: z.string().trim().min(1).max(communityCommentLimit), replyToId: z.string().uuid().optional(),
}).strict();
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
  const author = (id: string) => {
    const user = getUserById(id);
    return { userId: id, userName: user?.username ?? 'Deleted user', userAvatar: user?.avatarUrl ?? '' };
  };
  const describeComment = (row: StoredCommunityComment, viewer: string): PostComment => ({
    ...author(row.userId), id: row.id, content: row.content, timestamp: row.timestamp,
    likes: row.likedBy?.length ?? 0, isLiked: row.likedBy?.includes(viewer) ?? false,
    ...(row.replyToUserId ? { replyToUserName: author(row.replyToUserId).userName } : {}),
  });

  function describe(row: StoredCommunityPost, viewer: string, detail = false): Post {
    return {
      ...author(row.userId), id: row.id, content: row.content, timestamp: row.timestamp,
      gameId: row.gameId ?? undefined,
      gameName: GAME_CATALOG.find(game => game.id === row.gameId)?.name,
      images: row.imageMimes.map((_, index) => `${path}/${row.id}/images/${index}`),
      likes: row.likedBy.length, isLiked: row.likedBy.includes(viewer), comments: row.comments.length,
      ...(detail ? { commentsList: row.comments.filter(comment => !comment.threadId).map(comment => ({
        ...describeComment(comment, viewer),
        replies: row.comments.filter(reply => reply.threadId === comment.id).map(reply => describeComment(reply, viewer)),
      })) } : {}),
    };
  }

  function save(row: StoredCommunityPost, previous?: StoredCommunityPost) {
    const index = previous ? posts.indexOf(previous) : posts.length;
    posts[index] = row;
    try { persistState(); }
    catch (error) {
      if (previous) posts[index] = previous;
      else posts.pop();
      throw error;
    }
  }

  app.get(path, authMiddleware, (req, res) => {
    res.set('Cache-Control', 'private, no-store').json([...posts]
      .sort((a, b) => b.timestamp - a.timestamp || b.id.localeCompare(a.id))
      .map(post => describe(post, userId(req))));
  });

  app.get(path + '/:id', authMiddleware, (req, res) => {
    const post = find(req.params.id);
    if (!post) return sendError(res, 404, 'COMMUNITY_NOT_FOUND', 'Post not found');
    res.set('Cache-Control', 'private, no-store').json(describe(post, userId(req), true));
  });

  app.get(path + '/:id/images/:index', (req, res, next) => {
    const post = find(req.params.id);
    const index = Number(req.params.index);
    const mime = /^(0|[1-9]\d*)$/.test(req.params.index) ? post?.imageMimes[index] : undefined;
    if (!post || !mime) return sendError(res, 404, 'COMMUNITY_IMAGE_NOT_FOUND', 'Image not found');
    res.set('X-Content-Type-Options', 'nosniff').type(mime)
      .sendFile(join(root, post.id, String(index)), { maxAge: '1h' }, error => { if (error) next(error); });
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
      const data = parseMetadata(fields.metadata?.[0]);
      const images = files.images ?? [];
      if (!data?.success || (!data.data.content && !images.length) ||
        (data.data.gameId !== null && !GAME_CATALOG.some(game => game.id === data.data.gameId))) {
        return sendError(res, 400, 'COMMUNITY_POST_INVALID', 'Enter valid post content and game category');
      }
      const existing = posts.find(post => post.userId === userId(req) && post.clientId === data.data.clientId);
      if (existing) return res.json(describe(existing, userId(req), true));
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
    const post = find(req.params.id);
    if (!post) return sendError(res, 404, 'COMMUNITY_NOT_FOUND', 'Post not found');
    const result = likeBody.safeParse(req.body);
    if (!result.success) return sendError(res, 400, 'COMMUNITY_LIKE_INVALID', 'Choose whether to like this post');
    const viewer = userId(req);
    if (post.likedBy.includes(viewer) === result.data.liked) return res.json(describe(post, viewer, true));
    const likedBy = result.data.liked ? [...post.likedBy, viewer] : post.likedBy.filter(id => id !== viewer);
    const updated = { ...post, likedBy };
    save(updated, post);
    res.json(describe(updated, viewer, true));
  });

  app.put(path + '/:id/comments/:commentId/like', authMiddleware, writeAccess, (req, res) => {
    const post = find(req.params.id);
    if (!post) return sendError(res, 404, 'COMMUNITY_NOT_FOUND', 'Post not found');
    const comment = post.comments.find(row => row.id === req.params.commentId);
    if (!comment) return sendError(res, 404, 'COMMUNITY_COMMENT_NOT_FOUND', 'Comment not found');
    const result = likeBody.safeParse(req.body);
    if (!result.success) return sendError(res, 400, 'COMMUNITY_LIKE_INVALID', 'Choose whether to like this comment');

    const viewer = userId(req);
    const previous = comment.likedBy ?? [];
    if (previous.includes(viewer) === result.data.liked) return res.json(describe(post, viewer, true));
    const likedBy = result.data.liked ? [...previous, viewer] : previous.filter(id => id !== viewer);
    const updated = { ...post, comments: post.comments.map(row => row.id === comment.id ? { ...row, likedBy } : row) };
    save(updated, post);
    res.json(describe(updated, viewer, true));
  });

  app.post(path + '/:id/comments', authMiddleware, writeAccess, (req, res) => {
    const post = find(req.params.id);
    if (!post) return sendError(res, 404, 'COMMUNITY_NOT_FOUND', 'Post not found');
    const result = commentBody.safeParse(req.body);
    if (!result.success) return sendError(res, 400, 'COMMUNITY_COMMENT_INVALID', 'Enter a comment of up to 500 characters');
    const { clientId, content, replyToId } = result.data;
    const viewer = userId(req);
    if (post.comments.some(comment => comment.clientId === clientId && comment.userId === viewer)) {
      return res.json(describe(post, viewer, true));
    }
    const target = replyToId ? post.comments.find(comment => comment.id === replyToId) : undefined;
    if (replyToId && !target) return sendError(res, 404, 'COMMUNITY_COMMENT_NOT_FOUND', 'Comment not found');
    const comment: StoredCommunityComment = {
      id: randomUUID(), clientId, content, userId: viewer, timestamp: Date.now(),
      ...(target ? { threadId: target.threadId ?? target.id, replyToUserId: target.userId } : {}),
    };
    const updated = { ...post, comments: [...post.comments, comment] };
    save(updated, post);
    res.status(201).json(describe(updated, viewer, true));
  });
}
