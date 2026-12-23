import { expect, it, vi } from 'vitest';
import { configureDirection, restoreLocale, selectLocale } from '../../mobile/src/lib/locale-state';
it('persists Arabic before native reload, then resets direction for Turkish and English', async () => {
  let persisted: string | null = null;
  let rtl = false;
  const events: string[] = [];
  const storage = { get: async () => persisted, set: async (value: string) => { events.push('save:' + value); persisted = value; } };
  const native = { isRTL: () => rtl, allowRTL: vi.fn(), forceRTL: (value: boolean) => { events.push('force:' + value); rtl = value; }, reload: async () => { events.push('reload'); } };
  expect(await selectLocale('ar', storage, native)).toBe(true);
  expect(events).toEqual(['save:ar', 'force:true', 'reload']);
  expect(await restoreLocale(storage, 'en')).toBe('ar');
  events.length = 0;
  expect(await selectLocale('tr', storage, native)).toBe(true);
  expect(events).toEqual(['save:tr', 'force:false', 'reload']);
  events.length = 0;
  expect(await selectLocale('en', storage, native)).toBe(false);
  expect(events).toEqual(['save:en']);
});
it('restores supported device language and does not reload a matching native direction', async () => {
  expect(await restoreLocale({ get: async () => null, set: async () => undefined }, 'tr')).toBe('tr');
  expect(await restoreLocale({ get: async () => 'fr', set: async () => undefined }, 'ar')).toBe('en');
  const native = { isRTL: () => true, allowRTL: vi.fn(), forceRTL: vi.fn(), reload: vi.fn() };
  expect(await configureDirection('ar', native)).toBe(false);
  expect(native.reload).not.toHaveBeenCalled();
});
it('does not change native direction when persistence fails', async () => {
  const native = { isRTL: () => false, allowRTL: vi.fn(), forceRTL: vi.fn(), reload: vi.fn() };
  await expect(selectLocale('ar', { get: async () => null, set: async () => { throw new Error('storage unavailable'); } }, native)).rejects.toThrow();
  expect(native.forceRTL).not.toHaveBeenCalled();
});
it('reloads once, then keeps running when the host never applies the direction', async () => {
  let attempted: string | null = null;
  const native = { isRTL: () => false, allowRTL: vi.fn(), forceRTL: vi.fn(), reload: vi.fn(async () => undefined),
    attempt: { get: async () => attempted, set: async (value: string | null) => { attempted = value; } } };
  expect(await configureDirection('ar', native)).toBe(true);
  expect(await configureDirection('ar', native)).toBe(false);
  expect(native.reload).toHaveBeenCalledTimes(1);
  expect(await configureDirection('en', native)).toBe(false);
  expect(attempted).toBeNull();
  expect(await configureDirection('ar', native)).toBe(true);
  expect(native.reload).toHaveBeenCalledTimes(2);
});
