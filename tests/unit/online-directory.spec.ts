import { it, expect } from 'vitest';
import { sortedDirectory } from '../../shared/onlineDirectory.js';

it('sorts online rows without changing the recommended order or ties', () => {
  const rows = [{ rating: null, count: 9 }, { rating: 5, count: 3 }, { rating: 5, count: 6 }];
  const sort = (key: 'orders' | 'rating' | 'default') => sortedDirectory(rows, key, row => row.count).map(x => x.count);
  expect(sort('rating')).toEqual([3, 6, 9]);
  expect(sort('orders')).toEqual([9, 6, 3]);
  expect(sort('default')).toEqual([9, 3, 6]);
});
