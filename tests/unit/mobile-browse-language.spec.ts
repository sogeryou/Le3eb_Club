import { expect, it } from 'vitest';
import { browsePath } from '../../mobile/src/lib/browse-language';

it('adds the interface language to signed-out reads only', () => {
  expect(browsePath('/api/companions', false, 'ar')).toBe('/api/companions?lang=ar');
  expect(browsePath('/api/companions/rankings?limit=6', false, 'tr')).toBe('/api/companions/rankings?limit=6&lang=tr');
  expect(browsePath('/api/games', false, 'en')).toBe('/api/games?lang=en');
  // A different language is a different address, so the list is loaded again.
  expect(browsePath('/api/games', false, 'ar')).not.toBe(browsePath('/api/games', false, 'tr'));
  expect(browsePath('/api/companions', true, 'tr')).toBe('/api/companions');
});
