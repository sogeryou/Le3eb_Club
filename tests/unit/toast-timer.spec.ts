import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createToast } from '../../client/app/toastTimer';

describe('toast timing', () => {
  let shown: string;
  let notify: (message: string) => void;
  beforeEach(() => {
    vi.useFakeTimers();
    shown = '';
    notify = createToast(message => { shown = message; }, 3500);
  });
  afterEach(() => { vi.useRealTimers(); });

  it('hides a toast after its full duration', () => {
    notify('Saved');
    vi.advanceTimersByTime(3499);
    expect(shown).toBe('Saved');
    vi.advanceTimersByTime(1);
    expect(shown).toBe('');
  });

  it('gives a second toast its own full duration when an earlier one is still up', () => {
    notify('This feature is not available yet');
    vi.advanceTimersByTime(3200);
    notify('Please fill in all required fields');
    vi.advanceTimersByTime(300); // the first toast's timer would have fired here
    expect(shown).toBe('Please fill in all required fields');
    vi.advanceTimersByTime(3199);
    expect(shown).toBe('Please fill in all required fields');
    vi.advanceTimersByTime(1);
    expect(shown).toBe('');
  });

  it('restarts the duration when the same toast is raised again', () => {
    notify('Please fill in all required fields');
    vi.advanceTimersByTime(3000);
    notify('Please fill in all required fields');
    vi.advanceTimersByTime(3499);
    expect(shown).toBe('Please fill in all required fields');
    vi.advanceTimersByTime(1);
    expect(shown).toBe('');
  });
});
