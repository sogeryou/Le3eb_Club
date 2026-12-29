import { expect, it } from 'vitest';
import { cursorPaginate } from '../../backend/routes/listQuery.js';

it('returns a cursor only when another row exists, including exact and short final pages', () => {
  const rows = ['a', 'b', 'c', 'd'].map(id => ({ id }));
  expect(cursorPaginate(rows, 1, 2, '').nextCursor).toBe('b');
  expect(cursorPaginate(rows, 2, 2, '').nextCursor).toBeNull();
  expect(cursorPaginate(rows, 1, 2, 'b').nextCursor).toBeNull();
  expect(cursorPaginate(rows, 1, 2, 'c').nextCursor).toBeNull();
  expect(cursorPaginate(rows, 1, 2, 'a').nextCursor).toBe('c');
  expect(cursorPaginate([], 1, 2, '').nextCursor).toBeNull();
});
