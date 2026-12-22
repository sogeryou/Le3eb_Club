import { z } from 'zod';

export const personalPageQuery = z.object({
  limit: z.string().regex(/^[1-9]\d{0,2}$/).transform(Number).pipe(z.number().max(100)).optional(),
  cursor: z.string().min(1).max(256).optional(),
});

// Call only after visibility and filters have been applied. An id anchors the page
// even if newer rows arrive between requests. Never fall back to page one on a stale cursor.
export function personalPage<T extends { id: string; createdAt: number }>(
  rows: T[], { cursor, limit = 20 }: z.infer<typeof personalPageQuery>,
) {
  rows.sort((a, b) => b.createdAt - a.createdAt || b.id.localeCompare(a.id));
  const start = cursor === undefined ? 0 : rows.findIndex(row => row.id === cursor) + 1;
  if (cursor !== undefined && start === 0) return null;
  const items = rows.slice(start, start + limit);
  return { items, nextCursor: start + limit < rows.length ? items[items.length - 1].id : null };
}
