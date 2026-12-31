import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { isolatedApp } from '../helpers/isolatedApp.js';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local.js';

type Order = {
  id: string; status: string; serviceUnit: string; quantity: number; unitPrice: number; totalPrice: number; viewerRole?: string;
  createdAt: number; startedAt?: number; completedAt?: number; cancelledAt?: number; cancellationReason?: string;
  serviceStartedAt: number | null; serviceEndedAt: number | null; completionProof?: { id: string; submittedAt: number };
};

describe.sequential('v4: pricing unit, order times, order list filters and my reports', () => {
  let app: Awaited<ReturnType<typeof isolatedApp>>;
  let admin: string, buyer: string, other: string, pubg: string, fc: string;
  const screenshot = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jM4sAAAAASUVORK5CYII=', 'base64');

  const call = async (method: string, route: string, token?: string, data?: object) => {
    const response = await fetch(app.origin + route, {
      method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      ...(data ? { body: JSON.stringify(data) } : {}),
    });
    return { status: response.status, body: response.status === 204 ? null : await response.json() };
  };
  const login = async (account: string) => {
    const result = await call('POST', '/api/auth/login', undefined, { email: account + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD });
    expect(result.status).toBe(200);
    return result.body.token as string;
  };
  const order = async (companionId: string, quantity: number) => {
    const created = await call('POST', '/api/orders', buyer, { companionId, quantity });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    expect(created.body).toEqual(await detail(created.body.id));
    return created.body as Order;
  };
  const act = async (id: string, action: string, token: string, data?: object) => {
    const result = await call('POST', `/api/orders/${id}/${action}`, token, data);
    if (result.status === 200) {
      const expected = await detail(id, token);
      expect(result.body).toEqual('serverTime' in expected ? { ...expected, serverTime: expect.any(Number) } : expected);
    }
    return result;
  };
  const detail = async (id: string, token = buyer) => (await call('GET', `/api/orders/${id}`, token)).body as Order;
  const list = async (token: string, query = '') => (await call('GET', '/api/orders' + query, token)).body as Order[];
  const expectOngoingConflict = async () => {
    expect(await call('POST', '/api/orders', buyer, { companionId: 'local_cp_pubg', quantity: 1 }))
      .toMatchObject({ status: 409, body: { error: { code: 'ORDER_ALREADY_IN_PROGRESS' } } });
  };
  const startService = async (id: string, companion: string) => {
    expect((await act(id, 'accept', companion)).status).toBe(200);
    expect((await act(id, 'start', companion)).status).toBe(200);
    expect((await act(id, 'start', buyer)).body.status).toBe('IN_SERVICE');
  };
  const submitProof = async (id: string, companion: string) => {
    const response = await fetch(app.origin + `/api/orders/${id}/submit-completion`, {
      method: 'POST', headers: { Authorization: `Bearer ${companion}`, 'Content-Type': 'image/png' }, body: screenshot,
    });
    expect(response.status).toBe(200);
    const result = await response.json() as Order;
    const expected = await detail(id, companion);
    expect(result).toEqual('serverTime' in expected ? { ...expected, serverTime: expect.any(Number) } : expected);
    return result;
  };

  beforeAll(async () => {
    app = await isolatedApp({ startupTimeoutMs: 45_000 });
    [admin, buyer, other, pubg, fc] = await Promise.all(['admin', 'buyer1', 'buyer2', 'pubg', 'fc'].map(login));
    const policy = (await call('GET', '/api/money/policy')).body;
    const packages = (await call('GET', '/api/recharge/packages')).body as { id: string; coins: number }[];
    const pkg = [...packages].sort((a, b) => b.coins - a.coins)[0];
    const created = await call('POST', '/api/recharge/create', buyer, { packageId: pkg.id, paymentMethod: 'GOOGLE_PAY', policyId: policy.policyId });
    expect(created.status).toBe(200);
    const verified = await call('POST', '/api/recharge/verify', buyer, {
      orderId: created.body.id, transactionId: 'v4-backend-balance', receipt: 'sandbox-ok', status: 'SUCCESS',
    });
    expect(verified.body.status).toBe('SUCCESS');
  }, 90_000);
  afterAll(async () => { if (app) await app.stop(); }, 20_000);

  it('saves the pricing unit a companion picks and returns it everywhere a service is shown', async () => {
    const mine = (await call('GET', '/api/companions/me', pubg)).body;
    expect(mine).toMatchObject({ serviceUnit: 'hour', services: [{ id: 'local_cp_pubg', name: 'PUBG Mobile', unitPrice: 7, unit: 'hour' }] });
    const draft = { gameName: 'PUBG Mobile', intro: mine.intro, hourlyRate: 7 };

    expect((await call('POST', '/api/companions/apply', pubg, { ...draft, serviceUnit: 'day' })).status).toBe(400);
    // Nothing changed and no unit sent: still approved, still hourly.
    expect((await call('POST', '/api/companions/apply', pubg, draft)).body).toMatchObject({ status: 'APPROVED', serviceUnit: 'hour' });

    // Legacy reapplication cannot change the approved unit. An authorized service update can.
    const edited = await call('POST', '/api/companions/apply', pubg, { ...draft, serviceUnit: 'match' });
    expect(edited).toMatchObject({ status: 409, body: { error: { code: 'PLAYER_APPLICATION_REQUIRED' } } });
    expect((await call('GET', '/api/companions/me', pubg)).body).toMatchObject({ status: 'APPROVED', serviceUnit: 'hour' });
    expect((await call('PATCH', '/api/admin/companions/local_cp_pubg/operator', admin, {
      services: [{ id: 'local_cp_pubg', name: 'PUBG Mobile', unitPrice: 7, unit: 'match' }],
    })).status).toBe(200);
    // The unit is kept when a later edit does not mention it.
    expect((await call('POST', '/api/companions/apply', pubg, draft)).body).toMatchObject({ status: 'APPROVED', serviceUnit: 'match' });
    expect(app.state().companions.find((row: { id: string }) => row.id === 'local_cp_pubg').serviceUnit).toBe('match');

    const profile = (await call('GET', '/api/companions/local_cp_pubg', buyer)).body;
    expect(profile).toMatchObject({ hourlyRate: 7, serviceUnit: 'match', services: [{ id: 'local_cp_pubg', unitPrice: 7, unit: 'match' }] });
    const listed = (await call('GET', '/api/companions', buyer)).body as { id: string; serviceUnit: string; services: { unit: string }[] }[];
    expect(listed.find(row => row.id === 'local_cp_pubg')).toMatchObject({ serviceUnit: 'match', services: [{ unit: 'match' }] });
    expect(listed.find(row => row.id === 'local_cp_fc')).toMatchObject({ serviceUnit: 'hour', services: [{ unit: 'hour' }] });
    const ranked = (await call('GET', '/api/companions/rankings', buyer)).body as { companionId: string; serviceUnit: string }[];
    // The ranking shows a subset that changes by the hour (pool quotas and an hourly seed), so check whichever rows come back.
    expect(ranked.length).toBeGreaterThan(0);
    for (const row of ranked) expect(row).toMatchObject({ serviceUnit: row.companionId === 'local_cp_pubg' ? 'match' : 'hour' });

    // Quantity counts the unit: 3 matches at 7 coins a match, 2 hours at 7 coins an hour.
    const perMatch = await order('local_cp_pubg', 3);
    expect(perMatch).toMatchObject({ serviceUnit: 'match', quantity: 3, unitPrice: 7, totalPrice: 21 });
    const perHour = await order('local_cp_fc', 2);
    expect(perHour).toMatchObject({ serviceUnit: 'hour', quantity: 2, unitPrice: 7, totalPrice: 14 });
    expect(await detail(perMatch.id)).toMatchObject({ serviceUnit: 'match', quantity: 3 });
    expect(await detail(perMatch.id, pubg)).toMatchObject({ serviceUnit: 'match', quantity: 3 });
    expect((await list(buyer)).find(row => row.id === perHour.id)).toMatchObject({ serviceUnit: 'hour', quantity: 2 });
    const conversation = ((await call('GET', '/api/conversations', buyer)).body as { id: string; peer: { id: string } }[])
      .find(row => row.peer.id === 'local_player_pubg')!;
    const chat = (await call('GET', `/api/conversations/${conversation.id}/messages`, buyer)).body;
    expect(chat.orders.find((row: { id: string }) => row.id === perMatch.id)).toMatchObject({ serviceUnit: 'match', quantity: 3 });
    expect((await act(perMatch.id, 'cancel', buyer)).status).toBe(200);
    expect((await act(perHour.id, 'cancel', buyer)).status).toBe(200);
    // The order keeps the unit it was bought with after it closes.
    expect(await detail(perMatch.id)).toMatchObject({ status: 'CANCELLED', serviceUnit: 'match' });
  });

  it('accepts only hour or match from operators and reads older unit labels as one of the two', async () => {
    const operator = '/api/admin/companions/local_cp_fc/operator';
    const service = { id: 'ranked', name: 'Ranked', unitPrice: 8 };
    // Unknown labels are refused, including names every JavaScript object inherits.
    for (const unit of ['fortnight', 'constructor', '__proto__', 'toString']) {
      expect((await call('PATCH', operator, admin, { services: [{ ...service, unit }] })).status, unit).toBe(400);
    }
    expect(app.state().companions.find((row: { id: string }) => row.id === 'local_cp_fc').services).toBeUndefined();
    expect((await call('PATCH', operator, admin, { services: [{ ...service, unit: '局' }] })).body)
      .toMatchObject({ hourlyRate: 8, serviceUnit: 'match', services: [{ ...service, unit: 'match' }] });
    expect((await call('GET', '/api/companions/local_cp_fc', buyer)).body).toMatchObject({ serviceUnit: 'match', services: [{ unit: 'match' }] });

    // Data written before the unit was a fixed choice: a free-text label on the service, nothing on the companion or the order.
    const legacyOrder = await order('local_cp_fc', 1);
    await app.restart({}, () => {
      const file = path.join(app.root, 'backend/data/storage.json');
      const state = JSON.parse(readFileSync(file, 'utf8'));
      const companion = state.companions.find((row: { id: string }) => row.id === 'local_cp_fc');
      delete companion.serviceUnit;
      companion.services = [{ id: 'svc_default', name: 'FC 陪玩', unitPrice: 8, unit: '小时' }];
      const stored = state.orders.find((row: { id: string }) => row.id === legacyOrder.id);
      delete stored.serviceUnit;
      const labelled = state.orders.find((row: { id: string }) => row.id !== legacyOrder.id);
      labelled.serviceUnit = '小时';
      writeFileSync(file, JSON.stringify(state));
    });
    expect((await call('GET', '/api/companions/local_cp_fc', buyer)).body)
      .toMatchObject({ serviceUnit: 'hour', services: [{ id: 'svc_default', unitPrice: 8, unit: 'hour' }] });
    expect((await call('GET', '/api/companions/me', fc)).body).toMatchObject({ serviceUnit: 'hour', services: [{ unit: 'hour' }] });
    expect(await detail(legacyOrder.id)).toMatchObject({ serviceUnit: 'hour' });
    expect((await list(buyer)).every(row => row.serviceUnit === 'hour' || row.serviceUnit === 'match')).toBe(true);
    expect((await act(legacyOrder.id, 'cancel', buyer)).status).toBe(200);

    // Only the authorized update reaches the service buyers book.
    const mine = (await call('GET', '/api/companions/me', fc)).body;
    const edited = await call('POST', '/api/companions/apply', fc, { gameName: mine.gameName, intro: mine.intro, hourlyRate: 9, serviceUnit: 'match' });
    expect(edited).toMatchObject({ status: 409, body: { error: { code: 'PLAYER_APPLICATION_REQUIRED' } } });
    expect((await call('GET', '/api/companions/me', fc)).body).toMatchObject({ status: 'APPROVED', serviceUnit: 'hour' });
    expect((await call('PATCH', '/api/admin/companions/local_cp_fc/operator', admin, {
      services: [{ id: 'svc_default', name: 'FC 陪玩', unitPrice: 9, unit: 'match' }],
    })).status).toBe(200);
    const booked = await call('POST', '/api/orders', buyer, { companionId: 'local_cp_fc', serviceId: 'svc_default', quantity: 2 });
    expect(booked.body).toMatchObject({ serviceUnit: 'match', unitPrice: 9, totalPrice: 18 });
    expect((await act(booked.body.id, 'cancel', buyer)).status).toBe(200);
  }, 90_000);

  it('filters the order list by role and status, and lets the companion accept or reject pending orders', async () => {
    const first = await order('local_cp_pubg', 1);
    const second = await order('local_cp_fc', 2);
    const ids = (rows: Order[]) => rows.map(row => row.id);

    // Buyer view without pending orders: neither new order shows up; the unfiltered list is unchanged.
    expect(ids(await list(buyer, '?role=buyer&excludeStatus=CREATED'))).not.toEqual(expect.arrayContaining([first.id]));
    expect(ids(await list(buyer, '?role=buyer&excludeStatus=CREATED'))).not.toContain(second.id);
    expect((await list(buyer, '?role=buyer&excludeStatus=CREATED')).every(row => row.status !== 'CREATED' && row.viewerRole === 'buyer')).toBe(true);
    expect(ids(await list(buyer))).toEqual(expect.arrayContaining([first.id, second.id]));
    expect(ids(await list(buyer, '?role=buyer'))).toEqual(expect.arrayContaining([first.id, second.id]));
    expect(await list(buyer, '?role=companion')).toEqual([]);

    // Companion view ("orders customers placed") includes the pending ones.
    const incoming = await list(pubg, '?role=companion');
    expect(ids(incoming)).toContain(first.id);
    expect(ids(incoming)).not.toContain(second.id);
    expect(ids(await list(fc, '?role=companion&status=CREATED'))).toEqual([second.id]);
    expect(incoming.every(row => row.viewerRole === 'companion')).toBe(true);
    expect(ids(await list(pubg, '?role=companion&status=CREATED')).sort()).toEqual([first.id]);
    expect(await list(pubg, '?role=buyer')).toEqual([]);
    expect(ids(await list(buyer, '?status=CREATED,ACCEPTED'))).toEqual(expect.arrayContaining([first.id, second.id]));
    // Another companion or buyer never sees them.
    expect(ids(await list(fc, '?role=companion'))).not.toContain(first.id);
    expect(await list(other)).toEqual([]);

    for (const query of ['?role=admin', '?status=PENDING', '?excludeStatus=', '?status=CREATED,NOPE']) {
      expect((await call('GET', '/api/orders' + query, buyer)), query).toMatchObject({ status: 400, body: { error: { code: 'ORDER_FILTER_INVALID' } } });
    }

    // Only the companion decides a pending order, through the existing endpoints.
    expect((await act(first.id, 'accept', buyer)).status).toBe(403);
    expect((await act(first.id, 'reject', other)).status).toBe(403);
    expect((await act(first.id, 'accept', pubg)).body.status).toBe('ACCEPTED');
    await expectOngoingConflict();
    expect((await act(second.id, 'reject', fc)).body).toMatchObject({ status: 'CANCELLED', cancellationReason: 'REJECTED', fundingStatus: 'RELEASED' });
    expect((await act(second.id, 'accept', fc)).status).toBe(409);
    const afterDecision = await list(buyer, '?role=buyer&excludeStatus=CREATED');
    expect(ids(afterDecision)).toEqual(expect.arrayContaining([first.id, second.id]));
    expect(ids(await list(pubg, '?role=companion&status=CREATED'))).toEqual([]);
    expect((await act(first.id, 'cancel', buyer)).status).toBe(200);
  });

  it('returns placed, service start and service end times on the order detail, null until they happen', async () => {
    expect((await call('GET', '/api/orders/' + randomUUID(), buyer)).status).toBe(404);
    const proofed = await order('local_cp_pubg', 1);
    expect((await call('GET', '/api/orders/' + proofed.id)).status).toBe(401);
    expect((await call('GET', '/api/orders/' + proofed.id, other)).status).toBe(403);
    expect((await call('GET', '/api/orders/' + proofed.id, fc)).status).toBe(403);
    expect(await detail(proofed.id)).toMatchObject({ viewerRole: 'buyer', createdAt: proofed.createdAt, serviceStartedAt: null, serviceEndedAt: null });
    expect(await detail(proofed.id, pubg)).toMatchObject({ viewerRole: 'companion', createdAt: proofed.createdAt, serviceStartedAt: null, serviceEndedAt: null });

    await startService(proofed.id, pubg);
    const running = await detail(proofed.id);
    await expectOngoingConflict();
    expect(running).toMatchObject({ status: 'IN_SERVICE', serviceStartedAt: running.startedAt, serviceEndedAt: null });
    expect(running.serviceStartedAt).toBeGreaterThanOrEqual(running.createdAt);

    // The companion handing in proof ends the service; the buyer confirming later does not move that time.
    const submitted = await submitProof(proofed.id, pubg);
    const awaiting = await detail(proofed.id);
    await expectOngoingConflict();
    expect(awaiting).toMatchObject({ status: 'AWAITING_COMPLETION', serviceStartedAt: running.serviceStartedAt, serviceEndedAt: submitted.completionProof!.submittedAt });
    expect((await act(proofed.id, 'complete', buyer, { proofId: submitted.completionProof!.id })).body.status).toBe('COMPLETED');
    const completed = await detail(proofed.id);
    expect(completed).toMatchObject({ status: 'COMPLETED', serviceStartedAt: running.serviceStartedAt, serviceEndedAt: awaiting.serviceEndedAt });
    expect(completed.completedAt).toBeGreaterThanOrEqual(completed.serviceEndedAt!);
    expect((await list(pubg, '?role=companion')).find(row => row.id === proofed.id)).toMatchObject({ serviceEndedAt: awaiting.serviceEndedAt });
    expect(app.state().orders.find((row: Order) => row.id === proofed.id).serviceEndedAt).toBe(awaiting.serviceEndedAt);

    // Confirmed by the buyer while still in service: the service ends at completion.
    const direct = await order('local_cp_pubg', 1);
    await startService(direct.id, pubg);
    expect((await act(direct.id, 'complete', buyer)).body.status).toBe('COMPLETED');
    const directDone = await detail(direct.id);
    expect(directDone.serviceEndedAt).toBe(directDone.completedAt);

    // Stopped by the companion: the service ends at the stop.
    const stopped = await order('local_cp_pubg', 1);
    await startService(stopped.id, pubg);
    expect((await act(stopped.id, 'abort', pubg)).body.status).toBe('CANCELLED');
    const stoppedDone = await detail(stopped.id);
    expect(stoppedDone).toMatchObject({ cancellationReason: 'COMPANION_STOPPED', serviceEndedAt: stoppedDone.cancelledAt });
    expect(stoppedDone.serviceStartedAt).not.toBeNull();

    // Never started: both stay null after the order closes.
    const rejected = await order('local_cp_pubg', 1);
    expect((await act(rejected.id, 'reject', pubg)).status).toBe(200);
    expect(await detail(rejected.id)).toMatchObject({ status: 'CANCELLED', serviceStartedAt: null, serviceEndedAt: null });
  });

  it('filters before paging, keeps raw status, and scopes chat and cursor access', async () => {
    const issue = await order('local_cp_pubg', 1);
    await act(issue.id, 'accept', pubg);
    expect((await act(issue.id, 'report-start-issue', buyer, { reason: 'Cannot start' })).status).toBe(200);
    const close = (id: string) => call('POST', '/api/admin/orders/' + id + '/action', admin, { action: 'FORCE_CANCEL' });
    expect((await close(issue.id)).status).toBe(200);
    const plain = await order('local_cp_pubg', 1);
    expect((await close(plain.id)).status).toBe(200);
    const pending = await order('local_cp_pubg', 1);
    const completed = await list(buyer, '?tab=COMPLETED');
    expect(completed.find(row => row.id === issue.id)).toMatchObject({ status: 'CANCELLED', cancellationReason: 'ADMIN_CANCELLED' });
    expect(completed.some(row => row.status === 'COMPLETED')).toBe(true);
    expect(completed.every(row => row.status === 'COMPLETED' || row.id === issue.id)).toBe(true);
    const all = await list(buyer, '?tab=ALL');
    expect(all.map(row => row.id)).toEqual(expect.arrayContaining([pending.id, issue.id]));
    expect(all.filter(row => row.status === 'CANCELLED').map(row => row.id)).toEqual([issue.id]);
    expect((await list(buyer, '?status=CANCELLED')).some(row => row.id === plain.id)).toBe(true);
    const query = '?from=' + issue.createdAt + '&to=' + pending.createdAt + '&q=pubg&role=buyer&tab=ALL';
    const page = (token: string, suffix: string) => call('GET', '/api/orders' + query + '&limit=1' + suffix, token);
    const first = await page(buyer, '');
    expect(first.body).toMatchObject({ items: [{ id: pending.id }], nextCursor: expect.any(String) });
    const cursor = '&cursor=' + first.body.nextCursor;
    expect((await page(buyer, cursor)).body).toMatchObject({ items: [{ id: issue.id }], nextCursor: null });
    expect((await page(other, cursor)).status).toBe(400);
    expect((await page(other, '')).body).toEqual({ items: [], nextCursor: null });
    expect((await list(buyer, '?q=' + issue.id.toUpperCase() + '&from=' + issue.createdAt + '&to=' + issue.createdAt))).toEqual([await detail(issue.id)]);
    for (const bad of ['limit=0', 'limit=101', 'limit=1.5', 'cursor=', 'from=2&to=1', 'to=abc', 'tab=NO', 'q=a&q=b']) {
      expect((await call('GET', '/api/orders?' + bad, buyer)).status, bad).toBe(400);
    }
    const conversation = (await call('GET', '/api/conversations', buyer)).body.find((c: { peer: { id: string } }) => c.peer.id === 'local_player_pubg');
    const path = '/api/conversations/' + conversation.id + '/messages';
    expect((await call('GET', path, other)).status).toBe(403);
    const done = completed.find(row => row.status === 'COMPLETED')!;
    for (const [token, viewerRole] of [[buyer, 'buyer'], [pubg, 'companion']]) {
      const chat = (await call('GET', path, token)).body;
      expect(chat.orders.find((row: Order) => row.id === done.id)).toMatchObject({
        viewerRole, serviceStartedAt: done.serviceStartedAt, serviceEndedAt: done.serviceEndedAt, serviceUnit: done.serviceUnit,
      });
    }
    await act(pending.id, 'cancel', buyer);
  });

  it('lists every report the signed-in user filed, without staff identity or internal notes', async () => {
    const mine = '/api/moderation/reports';
    expect((await call('GET', mine)).status).toBe(401);
    expect((await call('GET', mine, buyer)).body).toEqual([]);

    const form = new FormData();
    form.set('metadata', JSON.stringify({ clientId: randomUUID(), content: 'Report me', gameId: 'pubg' }));
    const published = await fetch(app.origin + '/api/community/posts', { method: 'POST', headers: { Authorization: `Bearer ${pubg}` }, body: form });
    expect(published.status).toBe(201);
    const postId = (await published.json()).id as string;
    const anOrder = (await list(buyer))[0];

    const filed: string[] = [];
    for (const [targetType, targetId, reason] of [
      ['USER', 'local_player_fc', 'Abusive messages'], ['ORDER', anOrder.id, 'Did not show up'], ['COMPANION', 'local_cp_pubg', 'Misleading profile'],
    ]) {
      const created = await call('POST', mine, buyer, { targetType, targetId, reason });
      expect(created.status).toBe(201);
      filed.push(created.body.id);
    }
    const postReport = await call('POST', `/api/community/posts/${postId}/report`, buyer, { reason: 'SPAM', details: 'Advert' });
    expect(postReport.status).toBe(201);
    filed.push(postReport.body.id);

    const rows = (await call('GET', mine, buyer)).body as Record<string, unknown>[];
    expect(rows.map(row => row.id)).toEqual([...filed].reverse());
    expect(rows.map(row => row.targetType)).toEqual(['COMMUNITY_POST', 'COMPANION', 'ORDER', 'USER']);
    expect(rows[0]).toEqual({ id: filed[3], targetType: 'COMMUNITY_POST', targetId: postId, targetPostId: postId, reason: 'SPAM: Advert', status: 'PENDING', createdAt: expect.any(Number), resolvedAt: null });
    expect(rows[2]).toEqual({ id: filed[1], targetType: 'ORDER', targetId: anOrder.id, reason: 'Did not show up', status: 'PENDING', createdAt: expect.any(Number), resolvedAt: null });
    // Reports are private to the reporter.
    expect((await call('GET', mine, other)).body).toEqual([]);
    expect((await call('GET', mine, pubg)).body).toEqual([]);
    const first = (await call('GET', mine + '?limit=2', buyer)).body;
    expect(first.items).toEqual(rows.slice(0, 2));
    const next = mine + '?limit=2&cursor=' + first.nextCursor;
    expect((await call('GET', next, buyer)).body).toEqual({ items: rows.slice(2), nextCursor: null });
    expect((await call('GET', next, other)).status).toBe(400);
    expect((await call('GET', mine + '?limit=101', buyer)).status).toBe(400);
    expect((await fetch(app.origin + '/api/community/reports', { headers: { Authorization: 'Bearer ' + buyer } })).status).toBe(404);

    const resolved = await call('POST', `/api/admin/operations/reports/${filed[1]}/resolve`, admin, { status: 'RESOLVED', note: 'internal staff note' });
    expect(resolved.status).toBe(200);
    expect((await call('POST', `/api/admin/operations/reports/${filed[0]}/resolve`, admin, { status: 'DISMISSED' })).status).toBe(200);
    const after = (await call('GET', mine, buyer)).body as Record<string, unknown>[];
    expect(after.find(row => row.id === filed[1])).toMatchObject({ status: 'RESOLVED', resolvedAt: expect.any(Number) });
    expect(after.find(row => row.id === filed[0])).toMatchObject({ status: 'DISMISSED', resolvedAt: expect.any(Number) });
    for (const row of after) {
      expect(Object.keys(row).filter(key => !['id', 'targetType', 'targetId', 'targetPostId', 'reason', 'status', 'createdAt', 'resolvedAt', 'attachments'].includes(key))).toEqual([]);
    }
    expect(JSON.stringify(after)).not.toContain('internal staff note');
    expect(JSON.stringify(after)).not.toContain('local_admin');
  });
  it('routes minimal order events only to the two parties and isolates legacy read-all', async () => {
    const created = await order('local_cp_pubg', 1);
    await startService(created.id, pubg);
    await act(created.id, 'start', buyer);
    const path = '/api/notifications/system';
    const feed = async (token: string, query = '?includeOrders=true') =>
      ((await call('GET', path + query, token)).body as { orderId: string; orderEvent: string; id: string; read: boolean }[])
        .filter(row => row.orderId === created.id);
    expect(await feed(buyer, '')).toEqual([]);
    expect(await feed(other)).toEqual([]);
    expect(await feed(admin)).toEqual([]);
    for (const token of [buyer, pubg]) {
      const rows = await feed(token);
      expect(rows.map(r => r.orderEvent).sort()).toEqual(['ACCEPTED', 'COMPANION_READY', 'CREATED', 'IN_SERVICE']);
      expect(Object.keys(rows[0]).sort()).toEqual(['id', 'kind', 'orderEvent', 'orderId', 'read', 'timestamp']);
    }
    const id = (await feed(buyer))[0].id;
    expect((await call('PUT', path + '/read', other, { id })).status).toBe(404);
    await call('PUT', path + '/read', buyer, {});
    expect((await feed(buyer)).some(r => r.read)).toBe(false);
    await call('PUT', path + '/read?includeOrders=true', buyer, {});
    expect((await feed(buyer)).every(r => r.read)).toBe(true);
    expect((await feed(pubg)).some(r => r.read)).toBe(false);
    const cancel = () => call('POST', '/api/admin/orders/' + created.id + '/action', admin, { action: 'FORCE_CANCEL' });
    expect((await cancel()).status).toBe(200);
    expect((await cancel()).status).toBe(200);
    expect((await feed(buyer)).filter(r => r.orderEvent === 'CANCELLED')).toHaveLength(1);
  });

  it('keeps incomplete historical order notices stored but out of the feed and read updates', async () => {
    const base = { recipientId: 'local_buyer_1', timestamp: Date.now(), kind: 'ORDER_CHANGED' };
    const invalid = [
      { ...base, id: 'missing-id', orderEvent: 'CREATED' },
      { ...base, id: 'blank-id', orderId: '  ', orderEvent: 'CREATED' },
      { ...base, id: 'missing-event', orderId: 'example' },
      { ...base, id: 'unknown-event', orderId: 'example', orderEvent: 'UNKNOWN' },
    ];
    const valid = { ...base, id: 'valid-order', orderId: 'example', orderEvent: 'ACCEPTED' };
    const ticket = { ...base, id: 'valid-ticket', kind: 'TICKET_REPLY', ticketId: 'example' };
    await app.restart({}, () => {
      const file = path.join(app.root, 'backend/data/storage.json');
      const state = app.state();
      state.systemNotifications.push(...invalid, valid, ticket);
      writeFileSync(file, JSON.stringify(state));
    });
    const route = '/api/notifications/system';
    const feed = await call('GET', route + '?includeOrders=true', buyer);
    expect(feed.status).toBe(200);
    expect(feed.body).toContainEqual(expect.objectContaining({ id: valid.id, orderId: 'example', orderEvent: 'ACCEPTED' }));
    expect(feed.body).toContainEqual(expect.objectContaining({ id: ticket.id, ticketId: 'example' }));
    for (const { id } of invalid) {
      expect(feed.body).not.toContainEqual(expect.objectContaining({ id }));
      expect((await call('PUT', route + '/read', buyer, { id })).status).toBe(404);
    }
    await call('PUT', route + '/read', buyer, { id: valid.id });
    const stored = (id: string) => app.state().systemNotifications.find((row: { id: string }) => row.id === id);
    expect(stored(valid.id).readAt).toEqual(expect.any(Number));
    await call('PUT', route + '/read?includeOrders=true', buyer, {});
    expect(stored(ticket.id).readAt).toEqual(expect.any(Number));
    for (const row of invalid) expect(stored(row.id)).toEqual(row);
  }, 60_000);

  it('registers privately, rotates tokens, switches accounts and ignores stale or foreign device deletion', async () => {
    const route = '/api/notifications/devices';
    const input = { provider: 'fcm', installationId: randomUUID(), token: 'test-only'.repeat(9) };
    const put = (token?: string, data: object = input) => call('PUT', route, token, data);
    expect((await put()).status).toBe(401);
    expect((await put(admin)).status).toBe(403);
    expect((await put(buyer, { ...input, userId: 'local_buyer_2' })).status).toBe(422);
    expect((await put(buyer, { ...input, provider: 'apns' })).status).toBe(422);
    const saved = await put(buyer);
    expect(saved.status).toBe(200);
    expect(Object.keys(saved.body).sort()).toEqual(['expiresAt', 'registrationId']);
    expect((await put(buyer)).body.registrationId).toBe(saved.body.registrationId);
    const remove = (token: string, registrationId: string) => call('DELETE', route, token, { installationId: input.installationId, registrationId });
    await remove(other, saved.body.registrationId);
    expect(app.state().pushDevices).toHaveLength(1);
    const rotated = { ...input, provider: 'apns', token: 'AB'.repeat(32) };
    const second = await put(buyer, rotated);
    expect(second.status).toBe(200);
    await remove(buyer, saved.body.registrationId);
    expect(app.state().pushDevices).toHaveLength(1);
    const next = await put(other, rotated);
    await remove(buyer, second.body.registrationId);
    expect(app.state().pushDevices).toMatchObject([{ userId: 'local_buyer_2' }]);
    expect(JSON.stringify(app.state())).not.toContain(rotated.token.toLowerCase());
    expect(JSON.stringify(app.state())).not.toContain(input.installationId);
    for (let i = 0; i < 2; i++) expect((await remove(other, next.body.registrationId)).status).toBe(200);
    expect(app.state().pushDevices).toEqual([]);
    const session = await login('buyer2');
    await put(session);
    const another = { ...input, installationId: randomUUID(), token: 'another'.repeat(10) };
    await put(other, another);
    expect((await call('POST', '/api/auth/logout', session, { installationId: input.installationId })).status).toBe(200);
    expect(app.state().pushDevices).toHaveLength(1);
    expect((await call('POST', '/api/auth/logout', other, {})).status).toBe(200);
    expect(app.state().pushDevices).toEqual([]);
    expect((await put(session)).status).toBe(401);
  });
});
