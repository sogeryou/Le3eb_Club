import { createHash, randomUUID } from 'node:crypto';
import { connect } from 'node:http2';
import { z } from 'zod';
import type { AppEnv } from '../config/env.js';
import type { ICache } from '../cache/redis.js';
import type { PersistedState } from './types.js';
import { inboxNotificationMuted } from '../../shared/notificationPreferences.js';

type Device = NonNullable<PersistedState['pushDevices']>[number];
type Provider = Device['provider'];
const ttl = 30 * 86400;
const key = (id: string) => 'push:device:' + id;
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
export const installationId = z.string().uuid().transform(id => id.toLowerCase());
export const registration = z.discriminatedUnion('provider', [
  z.object({ installationId, provider: z.literal('fcm'), token: z.string().regex(/^[A-Za-z0-9_:-]{32,4096}$/) }).strict(),
  z.object({ installationId, provider: z.literal('apns'), token: z.string().regex(/^[a-fA-F0-9]{64}$/).transform(t => t.toLowerCase()) }).strict(),
]);
export const removal = z.object({ installationId, registrationId: z.string().uuid() }).strict();

export function createDevicePush(state: PersistedState, cache: () => ICache, send?: (provider: Provider, token: string) => Promise<void>) {
  const devices = () => state.pushDevices ??= [];
  const account = (id: string) => state.users.find(u => u.id === id && u.role !== 'ADMIN' && !u.deletion &&
    u.accountStatus !== 'FROZEN' && u.accountStatus !== 'RISK_HOLD');
  const active = (d: Device) => {
    const u = account(d.userId);
    return u && d.expiresAt > Date.now() && d.epoch === (u.tokenEpoch ?? 0) && d.authVersion === (u.authVersion ?? 0);
  };
  const forget = async (id: string) => {
    try { await cache().del(key(id)); } catch { /* unreferenced keys expire automatically */ }
  };
  // Write the binding and the business event before any external delivery. Never replay historical rows.
  let last = state.systemNotifications?.[0]?.id;
  let lastAt = state.systemNotifications?.[0]?.timestamp ?? 0;
  const deliver = async (d: Device) => {
    const token = await cache().get(key(d.id));
    if (token && hash(token) === d.tokenHash && devices().includes(d) && active(d)) await send?.(d.provider, token);
  };
  function save(persist: () => void) {
    const before = devices();
    const expired = before.filter(d => !active(d));
    if (expired.length) state.pushDevices = before.filter(d => !expired.includes(d));
    try { persist(); } catch (error) { state.pushDevices = before; throw error; }
    expired.forEach(d => void forget(d.id));
    const list = state.systemNotifications ?? [];
    const previous = last, previousAt = lastAt;
    last = list[0]?.id;
    lastAt = Math.max(previousAt, list[0]?.timestamp ?? 0);
    if (!send || previous === last) return;
    // When the newest row was removed rather than added, the marker is gone: fall back to its time so old rows are not sent again.
    const removed = previous !== undefined && !list.some(item => item.id === previous);
    const recipients = new Set<string>();
    for (const item of list) {
      if (item.id === previous || (removed && item.timestamp <= previousAt)) break;
      // A switched-off category sends no push; the inbox row is kept. Rows no switch governs always send.
      const preferences = state.users.find(u => u.id === item.recipientId)?.notificationPreferences;
      if (!inboxNotificationMuted(preferences, item)) recipients.add(item.recipientId);
    }
    for (const device of devices()) {
      if (recipients.has(device.userId)) void deliver(device).catch(() => { /* best effort, no provider details in logs */ });
    }
  }

  // A logout/removal during a cache write must not resurrect the old binding.
  const pending = new Set<{ userId: string; installationHash: string; tokenHash: string }>();
  async function register(userId: string, input: z.infer<typeof registration>, persist: () => void) {
    const user = account(userId);
    if (!user) return;
    const installationHash = hash(input.installationId);
    const tokenHash = hash(input.token);
    const matches = (d: { installationHash: string; tokenHash: string }) => d.installationHash === installationHash || d.tokenHash === tokenHash;
    const old = devices().find(d => matches(d) && d.userId === userId && d.installationHash === installationHash &&
      d.tokenHash === tokenHash && d.provider === input.provider && active(d));
    const device: Device = { id: old?.id ?? randomUUID(), installationHash, tokenHash, userId, provider: input.provider,
      epoch: user.tokenEpoch ?? 0, authVersion: user.authVersion ?? 0, expiresAt: Date.now() + ttl * 1000 };
    for (const p of pending) if (matches(p)) pending.delete(p);
    pending.add(device);
    try {
      await cache().setex(key(device.id), ttl, input.token);
      if (!pending.has(device) || !active(device)) {
        if (!old) void forget(device.id);
        return;
      }
      const before = devices();
      const removed = before.filter(matches);
      if (before.filter(d => d.userId === userId && !matches(d) && active(d)).length >= 20) {
        void forget(device.id);
        return;
      }
      state.pushDevices = [...before.filter(d => !matches(d)), device];
      try { persist(); } catch (error) {
        state.pushDevices = before;
        if (!old) void forget(device.id);
        throw error;
      }
      removed.forEach(d => { if (d.id !== device.id) void forget(d.id); });
      return { registrationId: device.id, expiresAt: device.expiresAt };
    } finally { pending.delete(device); }
  }
  function remove(userId: string, persist: () => void, input?: { installationId: string; registrationId?: string }) {
    const before = devices();
    const removed = before.filter(d => d.userId === userId && (!input ||
      ((!input.registrationId || d.id === input.registrationId) && d.installationHash === hash(input.installationId))));
    for (const p of pending) if (p.userId === userId && (!input || (!input.registrationId && hash(input.installationId) === p.installationHash) || removed.some(d => d.installationHash === p.installationHash))) pending.delete(p);
    if (!removed.length) return;
    state.pushDevices = before.filter(d => !removed.includes(d));
    try { persist(); } catch (error) { state.pushDevices = before; throw error; }
    removed.forEach(d => void forget(d.id));
  }
  return { save, register, remove };
}

// Only a generic refresh signal leaves the service. The authenticated inbox supplies the content.
export function configuredSender(env: AppEnv) {
  if (env.PUSH_ENABLED !== 'true' || env.NODE_ENV !== 'production' || env.STAGING_MODE === 'true') return;
  return async (provider: Provider, token: string) => {
    if (provider === 'fcm' && env.FCM_PROJECT_ID && env.FCM_ACCESS_TOKEN) {
      const response = await fetch('https://fcm.googleapis.com/v1/projects/' + encodeURIComponent(env.FCM_PROJECT_ID) + '/messages:send', {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000),
        headers: { Authorization: 'Bearer ' + env.FCM_ACCESS_TOKEN, 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: { token, data: { refresh: 'system' }, android: { ttl: '0s' } } }),
      });
      await response.body?.cancel();
    }
    if (provider === 'apns' && env.APNS_TOPIC && env.APNS_PROVIDER_TOKEN) {
      const client = connect('https://api.push.apple.com');
      client.on('error', () => client.destroy());
      client.setTimeout(5000, () => client.destroy());
      const request = client.request({ ':method': 'POST', ':path': '/3/device/' + token,
        authorization: 'bearer ' + env.APNS_PROVIDER_TOKEN, 'apns-topic': env.APNS_TOPIC,
        'apns-push-type': 'background', 'apns-priority': '5', 'apns-expiration': '0' });
      request.on('error', () => client.destroy()).on('close', () => client.close());
      request.resume();
      request.end(JSON.stringify({ aps: { 'content-available': 1 } }));
    }
  };
}
