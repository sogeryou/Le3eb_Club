import { describe, expect, it } from 'vitest';
import { getPageDirection } from '../../client/router/pageTransition';

describe('page transitions', () => {
  it('switches bottom navigation instantly, even when leaving a detail', () => {
    expect(getPageDirection('HOME', 'COMMUNITY')).toBe('instant');
    expect(getPageDirection('POST_DETAIL', 'IM')).toBe('instant');
    expect(getPageDirection('IM', 'IM')).toBe('instant');
  });

  it('moves forward for details and checkout redirects', () => {
    expect(getPageDirection('COMMUNITY', 'POST_DETAIL')).toBe('forward');
    expect(getPageDirection('ORDER_CONFIRM', 'IM_DETAIL')).toBe('forward');
    expect(getPageDirection('HOME', 'CATEGORY_SERVICES')).toBe('forward');
  });

  it('reverses on explicit back navigation including a return to a main tab', () => {
    expect(getPageDirection('POST_DETAIL', 'COMMUNITY', true)).toBe('back');
    expect(getPageDirection('ORDER_DETAIL', 'IM_DETAIL', true)).toBe('back');
    expect(getPageDirection('HOME', 'HOME', true)).toBe('instant');
  });
});
