import { randomUUID } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import { createDevicePush } from '../../backend/domain/devicePush.js';
import { defaultState } from '../../backend/state/jsonState.js';
import type { ICache } from '../../backend/cache/redis.js';
import { AGENCY_NOTIFICATION_KINDS } from '../../shared/agency.js';
import { PLAYER_APPLICATION_NOTIFICATION_KINDS } from '../../shared/playerApplications.js';
import { validateSnapshot } from '../../scripts/pg-import.js';
import {
  NotificationPreferencesUpdateSchema, inboxNotificationCategory, inboxNotificationMuted, notificationPreferences,
} from '../../shared/notificationPreferences.js';

it('reads missing switches as on and accepts only the four switches', () => {
  expect(notificationPreferences(undefined)).toEqual({ message: true, order: true, system: true, post: true });
  expect(notificationPreferences({ order: false })).toEqual({ message: true, order: false, system: true, post: true });
  expect(NotificationPreferencesUpdateSchema.safeParse({ post: false }).success).toBe(true);
  for (const bad of [{}, { order: 'off' }, { order: false, sms: true }, null]) {
    expect(NotificationPreferencesUpdateSchema.safeParse(bad).success).toBe(false);
  }
});

it('never lets a switch silence decisions, moderation, support replies, refunds or disputes', () => {
  const always = ['TICKET_REPLY', 'TICKET_RESOLVED', 'CONTENT_REMOVED', 'APPEAL_APPROVED', 'APPEAL_REJECTED', 'PLAYER_VOICE_REMOVED',
    ...AGENCY_NOTIFICATION_KINDS.filter(kind => /APPROVED|REJECTED|REMOVED|ESCALATED|TRANSFERRED|DISSOLVED|PAID/.test(kind)),
    'PLAYER_APPLICATION_APPROVED', 'PLAYER_APPLICATION_REJECTED', 'A_KIND_ADDED_LATER'];
  const off = { message: false, order: false, system: false, post: false };
  for (const kind of always) expect(inboxNotificationMuted(off, { kind }), kind).toBe(false);
  for (const orderEvent of ['CANCELLED', 'DISPUTED', undefined]) {
    expect(inboxNotificationMuted(off, { kind: 'ORDER_CHANGED', orderEvent })).toBe(false);
  }
  // Every other kind belongs to the System switch; every other order step to the Order switch.
  const quiet = [...AGENCY_NOTIFICATION_KINDS, ...PLAYER_APPLICATION_NOTIFICATION_KINDS].filter(kind => !always.includes(kind));
  expect(quiet).toHaveLength(6);
  for (const kind of quiet) expect(inboxNotificationCategory({ kind }), kind).toBe('system');
  for (const orderEvent of ['CREATED', 'ACCEPTED', 'BUYER_READY', 'COMPANION_READY', 'IN_SERVICE', 'AWAITING_COMPLETION', 'COMPLETION_REMINDER', 'COMPLETED']) {
    expect(inboxNotificationCategory({ kind: 'ORDER_CHANGED', orderEvent })).toBe('order');
  }
  expect(inboxNotificationMuted({ order: false }, { kind: 'ORDER_CHANGED', orderEvent: 'ACCEPTED' })).toBe(true);
  expect(inboxNotificationMuted({ system: false }, { kind: 'ORDER_CHANGED', orderEvent: 'ACCEPTED' })).toBe(false);
  expect(inboxNotificationMuted(undefined, { kind: 'AGENCY_INVITATION_RECEIVED' })).toBe(false);
});

it('sends no push for a switched-off category, keeps the row, and still pushes what always notifies', async () => {
  const state = defaultState();
  state.users.push({ id: 'one', email: 'one@example.invalid', passwordHash: '', role: 'USER', username: 'one', createdAt: 1,
    notificationPreferences: { order: false, system: false } });
  const keys = new Map<string, string>();
  const cache = {
    setex: vi.fn(async (k: string, _ttl: number, token: string) => { keys.set(k, token); }),
    get: vi.fn(async (k: string) => keys.get(k) ?? null),
    del: vi.fn(async (k: string) => Number(keys.delete(k))),
  };
  const send = vi.fn(async () => {});
  const push = createDevicePush(state, () => cache as unknown as ICache, send);
  const save = () => push.save(() => {});
  await push.register('one', { provider: 'fcm', installationId: randomUUID(), token: 'synthetic'.repeat(8) }, save);
  const add = (row: { kind: 'ORDER_CHANGED' | 'TICKET_REPLY' | 'AGENCY_INVITATION_RECEIVED'; orderEvent?: 'ACCEPTED' | 'CANCELLED' }) => {
    state.systemNotifications!.unshift({ id: randomUUID(), recipientId: 'one', timestamp: 1, ...row });
    save();
  };
  add({ kind: 'ORDER_CHANGED', orderEvent: 'ACCEPTED' });
  add({ kind: 'AGENCY_INVITATION_RECEIVED' });
  await new Promise(resolve => setImmediate(resolve));
  expect(send).not.toHaveBeenCalled();
  expect(state.systemNotifications).toHaveLength(2);
  add({ kind: 'ORDER_CHANGED', orderEvent: 'CANCELLED' });
  await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
  add({ kind: 'TICKET_REPLY' });
  await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(2));
  state.users[state.users.length - 1].notificationPreferences = { order: true, system: false };
  add({ kind: 'ORDER_CHANGED', orderEvent: 'ACCEPTED' });
  await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(3));
  // The stored switches pass the database snapshot check.
  expect(validateSnapshot(state).users.at(-1)?.notificationPreferences).toEqual({ order: true, system: false });
});
