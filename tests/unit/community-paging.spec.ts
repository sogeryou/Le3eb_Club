import { expect, it, vi } from 'vitest';
import { communityPager } from '../../backend/domain/communityPaging.js';

it('expires snapshots exactly at ten minutes and never returns a stale payload', () => {
  const now = vi.spyOn(Date, 'now').mockReturnValue(100);
  try {
    const page = communityPager();
    const compare = () => 0;
    const rows = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    const cursor = page('viewer', rows, { limit: 1 }, compare)!.nextCursor!;
    now.mockReturnValue(600099);
    const live = [{ id: 'new' }, { id: 'c', text: 'live' }];
    expect(page('viewer', live, { cursor }, compare)).toEqual({ items: [live[1]], nextCursor: null });
    now.mockReturnValue(600100);
    expect(page('viewer', rows, { cursor }, compare)).toBeNull();
  } finally { now.mockRestore(); }
});

it('evicts the oldest snapshot without silently restarting pagination', () => {
  const page = communityPager();
  const rows = [{ id: 'a' }, { id: 'b' }];
  const cursors = Array.from({ length: 129 }, () => page('viewer', rows, { limit: 1 }, () => 0)!.nextCursor!);
  expect(page('viewer', rows, { cursor: cursors[0] }, () => 0)).toBeNull();
  expect(page('viewer', rows, { cursor: cursors[1] }, () => 0)?.items).toEqual([rows[1]]);
});
