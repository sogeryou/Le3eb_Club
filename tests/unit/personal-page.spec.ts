import { expect, it } from 'vitest';
import { personalPage } from '../../backend/domain/personalPage.js';

it('breaks timestamp ties, skips new arrivals and rejects a missing anchor', () => {
  const rows = ['b', 'a', 'c'].map(id => ({ id, createdAt: 10 }));
  const first = personalPage([...rows], { limit: 2 })!;
  expect(first.items.map(row => row.id)).toEqual(['c', 'b']);
  const next = { cursor: first.nextCursor! };
  expect(personalPage([{ id: 'new', createdAt: 11 }, ...rows], next)).toEqual({ items: [rows[1]], nextCursor: null });
  expect(personalPage(rows.slice(1), next)).toBeNull();
  expect(personalPage([], { limit: 100 })).toEqual({ items: [], nextCursor: null });
});
