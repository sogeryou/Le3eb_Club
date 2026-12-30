import { randomUUID } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import { configuredSender, createDevicePush } from '../../backend/domain/devicePush.js';
import { defaultState } from '../../backend/state/jsonState.js';
import type { AppEnv } from '../../backend/config/env.js';
import type { ICache } from '../../backend/cache/redis.js';
import { validateSnapshot } from '../../scripts/pg-import.js';

function fixture() {
  const state = defaultState();
  for (const id of ['one', 'two']) state.users.push({ id, email: id + '@example.invalid', passwordHash: '', role: 'USER', username: id, createdAt: 1 });
  const keys = new Map<string, string>();
  const cache = {
    setex: vi.fn(async (k: string, _ttl: number, token: string) => { keys.set(k, token); }),
    get: vi.fn(async (k: string) => keys.get(k) ?? null),
    del: vi.fn(async (k: string) => Number(keys.delete(k))),
  };
  const send = vi.fn(async () => { throw Error('offline'); });
  const push = createDevicePush(state, () => cache as unknown as ICache, send);
  const save = () => push.save(() => {});
  const event = (recipientId: string) => state.systemNotifications!.unshift({
    id: randomUUID(), kind: 'TICKET_REPLY', recipientId, timestamp: 1, preview: 'private text',
  });
  const input = { provider: 'fcm' as const, installationId: randomUUID(), token: 'synthetic'.repeat(8) };
  return { state, keys, cache, send, push, save, input, event };
}

it('is off by default and isolates cache and sender failures from committed system events', async () => {
  expect(configuredSender({} as AppEnv)).toBeUndefined();
  expect(configuredSender({ PUSH_ENABLED: 'false' } as AppEnv)).toBeUndefined();
  const { state, push, save, input, event, send, cache } = fixture();
  await push.register('one', input, save);
  event('two'); save();
  expect(cache.get).not.toHaveBeenCalled();
  event('one');
  expect(() => push.save(() => { throw Error('disk'); })).toThrow('disk');
  expect(cache.get).not.toHaveBeenCalled();
  save(); save();
  await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
  expect(send.mock.calls).toEqual([['fcm', input.token]]);
  cache.get.mockRejectedValueOnce(Error('cache'));
  event('one'); save();
  await new Promise(resolve => setImmediate(resolve));
  expect(send).toHaveBeenCalledTimes(1);
  expect(validateSnapshot(state).systemNotifications).toHaveLength(3);
  expect(JSON.stringify(state)).not.toContain(input.token);
});

it('rechecks ownership after asynchronous reads and invalidates registrations on session reset, logout and failed writes', async () => {
  const { state, keys, cache, push, save, input, send, event } = fixture();
  await push.register('one', input, save);
  let finish!: (token: string) => void;
  cache.get.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  event('one'); save();
  await push.register('two', input, save);
  finish(input.token);
  await new Promise(resolve => setImmediate(resolve));
  expect(send).not.toHaveBeenCalled();
  state.users.find(u => u.id === 'two')!.tokenEpoch = 1;
  save();
  expect(keys.size).toBe(0);
  const pending = push.register('one', input, save);
  push.remove('one', save);
  expect(await pending).toBeUndefined();
  await expect(push.register('one', input, () => { throw Error('failed'); })).rejects.toThrow();
  expect(state.pushDevices).toEqual([]);
  expect(keys.size).toBe(0);
});

it('does not send old events again when the newest event is removed', async () => {
  const { state, push, save, input, event, send } = fixture();
  await push.register('one', input, save);
  event('one'); save();
  await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
  event('two'); save();
  // The newest row goes away, as when a closed account's inbox is cleared.
  state.systemNotifications!.shift(); save();
  await new Promise(resolve => setImmediate(resolve));
  expect(send).toHaveBeenCalledTimes(1);
  // A later event is still delivered.
  state.systemNotifications!.unshift({ id: randomUUID(), kind: 'TICKET_REPLY', recipientId: 'one', timestamp: 2, preview: 'private text' });
  save();
  await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(2));
});
