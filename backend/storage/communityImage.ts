import type express from 'express';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { StoredCommunityPost } from '../domain/types.js';

export const communityImageRoot = fileURLToPath(new URL('../data/community/', import.meta.url));

// The caller authorizes the post on every request. Never accept a file path from a viewer.
export function sendCommunityImage(
  post: StoredCommunityPost, rawIndex: string, res: express.Response,
  next: express.NextFunction, unavailable: () => void,
) {
  const index = Number(rawIndex);
  const mime = /^(0|[1-9]\d*)$/.test(rawIndex) ? post.imageMimes[index] : undefined;
  if (!mime) return unavailable();
  res.set('Cache-Control', 'private, no-store').set('X-Content-Type-Options', 'nosniff').type(mime)
    .sendFile(join(communityImageRoot, post.id, String(index)), { cacheControl: false }, error => {
      if (!error) return;
      if (!res.headersSent && (error as NodeJS.ErrnoException).code === 'ENOENT') {
        res.removeHeader('Content-Type');
        return unavailable();
      }
      next(error);
    });
}
