import { randomUUID } from 'node:crypto';
import { z } from 'zod';

export const pageQuery = z.object({
  limit: z.string().regex(/^[1-9]\d{0,2}$/).transform(Number).pipe(z.number().max(100)).optional(),
  cursor: z.string().regex(/^[a-f0-9-]{36}\.[1-9]\d{0,9}$/).optional(),
});

// Freeze order, never visibility or content. Scores can change between requests.
// A restart or eviction invalidates the cursor; callers refresh the first page.
export function communityPager() {
  const snapshots = new Map<string, { scope: string; ids: string[]; expires: number }>();
  return function page<T extends { id: string }>(
    scope: string, visible: T[], { limit = 20, cursor }: z.infer<typeof pageQuery>,
    compare: (a: T, b: T) => number,
  ) {
    const now = Date.now();
    for (const [key, entry] of snapshots) if (entry.expires <= now) snapshots.delete(key);
    const [key, offset] = cursor?.split('.') ?? [randomUUID(), '0'];
    const start = Number(offset);
    let snapshot = snapshots.get(key);
    if (!cursor) {
      visible.sort(compare);
      if (visible.length <= limit) return { items: visible, nextCursor: null };
      if (snapshots.size >= 128) snapshots.delete(snapshots.keys().next().value!);
      snapshot = { scope, ids: visible.map(row => row.id), expires: now + 10 * 60_000 };
      snapshots.set(key, snapshot);
    }
    if (!snapshot || snapshot.scope !== scope || start >= snapshot.ids.length) return null;
    const byId = new Map(visible.map(row => [row.id, row]));
    const items: T[] = [];
    for (let i = start; i < snapshot.ids.length; i++) {
      const item = byId.get(snapshot.ids[i]);
      if (!item) continue;
      if (items.length === limit) return { items, nextCursor: key + '.' + i };
      items.push(item);
    }
    return { items, nextCursor: null };
  };
}
