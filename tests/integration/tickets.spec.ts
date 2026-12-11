import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local.js';
import { isolatedApp } from '../helpers/isolatedApp.js';

const pngBytes = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII=',
  'base64',
);

describe.sequential('support tickets end-to-end API, attachments, isolation, and notifications', () => {
  let app: Awaited<ReturnType<typeof isolatedApp>>;
  let buyer1: string;
  let buyer2: string;
  let admin: string;

  const jsonReq = async (method: string, route: string, token?: string, data?: object) => {
    const response = await fetch(app.origin + route, {
      method,
      headers: {
        ...(data ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(data ? { body: JSON.stringify(data) } : {}),
    });
    const text = await response.text();
    return {
      status: response.status,
      headers: response.headers,
      body: text ? JSON.parse(text) : null,
    };
  };

  const login = async (email: string) => {
    const res = await jsonReq('POST', '/api/auth/login', undefined, { email, password: LOCAL_SEED_PASSWORD });
    expect(res.status).toBe(200);
    return res.body.token as string;
  };

  const uploadTicketPng = async (token: string) => {
    const signed = await jsonReq('POST', '/api/uploads/signed', token, {
      purpose: 'ticket_attachment',
      mime: 'image/png',
    });
    expect(signed.status).toBe(200);
    expect(signed.body.key).toMatch(/^uploads\/[^/]+\/tickets\/[a-f0-9]{32}\.png$/);
    const put = await fetch(app.origin + signed.body.url, {
      method: 'PUT',
      headers: { 'Content-Type': 'image/png', Authorization: `Bearer ${token}` },
      body: pngBytes,
    });
    expect(put.status).toBe(204);
    return signed.body.key as string;
  };

  beforeAll(async () => {
    app = await isolatedApp();
    buyer1 = await login('buyer1@local.le3eb.invalid');
    buyer2 = await login('buyer2@local.le3eb.invalid');
    admin = await login('admin@local.le3eb.invalid');
  }, 30_000);

  afterAll(async () => {
    if (app) await app.stop();
  }, 10_000);

  it('rejects invalid MIME types, spoofed bytes, foreign keys, unverified keys, and duplicate reuse', async () => {
    const badMime = await jsonReq('POST', '/api/uploads/signed', buyer1, {
      purpose: 'ticket_attachment',
      mime: 'image/svg+xml',
    });
    expect(badMime.status).toBe(400);

    // Spoofed PNG header on dev-put
    const signed = await jsonReq('POST', '/api/uploads/signed', buyer1, {
      purpose: 'ticket_attachment',
      mime: 'image/png',
    });
    expect(signed.status).toBe(200);
    const spoofedPut = await fetch(app.origin + signed.body.url, {
      method: 'PUT',
      headers: { 'Content-Type': 'image/png', Authorization: `Bearer ${buyer1}` },
      body: Buffer.from('<svg>not-a-png</svg>'),
    });
    expect(spoofedPut.status).toBe(415);

    // Attaching an unuploaded key fails with 422
    const unverified = await jsonReq('POST', '/api/tickets', buyer1, {
      subject: 'RECHARGE',
      body: 'Missing file upload',
      attachments: [{ key: signed.body.key, name: 'missing.png' }],
    });
    expect(unverified.status).toBe(422);

    // Upload valid image for buyer1, then buyer2 tries to steal that key
    const buyer1Key = await uploadTicketPng(buyer1);
    const stolen = await jsonReq('POST', '/api/tickets', buyer2, {
      subject: 'ORDER',
      body: 'Trying to attach another user key',
      attachments: [{ key: buyer1Key }],
    });
    expect(stolen.status).toBe(403);

    // Buyer1 attaches the valid key once -> succeeds, second time -> 409 conflict
    const created = await jsonReq('POST', '/api/tickets', buyer1, {
      subject: 'ORDER',
      body: 'Valid ticket with image',
      attachments: [{ key: buyer1Key, name: 'proof.png' }],
    });
    expect(created.status).toBe(201);
    const reused = await jsonReq('POST', '/api/tickets', buyer1, {
      subject: 'ORDER',
      body: 'Reusing same attachment key',
      attachments: [{ key: buyer1Key }],
    });
    expect(reused.status).toBe(409);
  });

  it('completes full loop with cross-user isolation, private attachments, admin replies, notifications, follow-up, and resolution', async () => {
    const initialKey = await uploadTicketPng(buyer1);
    const created = await jsonReq('POST', '/api/tickets', buyer1, {
      subject: 'RECHARGE',
      body: 'Coins were not credited after payment.',
      attachments: [{ key: initialKey, name: 'receipt.png' }],
    });
    expect(created.status).toBe(201);
    const ticketId = created.body.id as string;
    expect(created.body.status).toBe('OPEN');
    expect(created.body.attachments).toHaveLength(1);
    const initialAttUrl = created.body.attachments[0].url as string;
    expect(initialAttUrl).toBe(`/api/tickets/${ticketId}/attachments/${created.body.attachments[0].id}`);

    // Cross-user isolation: buyer2 cannot list, read, reply, or fetch attachment
    const buyer2List = await jsonReq('GET', '/api/tickets', buyer2);
    expect(buyer2List.status).toBe(200);
    expect(buyer2List.body.some((item: { id: string }) => item.id === ticketId)).toBe(false);
    expect((await jsonReq('GET', `/api/tickets/${ticketId}`, buyer2)).status).toBe(403);
    expect((await jsonReq('POST', `/api/tickets/${ticketId}/replies`, buyer2, { body: 'Intrusion' })).status).toBe(403);
    expect((await fetch(app.origin + initialAttUrl, { headers: { Authorization: `Bearer ${buyer2}` } })).status).toBe(403);
    expect((await fetch(app.origin + initialAttUrl)).status).toBe(401);

    // Non-admin user cannot call admin ticket routes
    expect((await jsonReq('GET', '/api/admin/tickets', buyer1)).status).toBe(403);
    expect((await jsonReq('POST', `/api/admin/tickets/${ticketId}/assign`, buyer1, {})).status).toBe(403);
    expect((await jsonReq('POST', `/api/admin/tickets/${ticketId}/reply`, buyer1, { body: 'Nope' })).status).toBe(403);
    expect((await jsonReq('POST', `/api/admin/tickets/${ticketId}/resolve`, buyer1, { note: 'Nope' })).status).toBe(403);

    // Owner reads own attachment with nosniff + private no-store headers
    const ownerRead = await fetch(app.origin + initialAttUrl, { headers: { Authorization: `Bearer ${buyer1}` } });
    expect(ownerRead.status).toBe(200);
    expect(ownerRead.headers.get('x-content-type-options')).toBe('nosniff');
    expect(ownerRead.headers.get('cache-control')).toContain('no-store');
    expect(Buffer.from(await ownerRead.arrayBuffer())).toEqual(pngBytes);

    // Admin reads ticket & attachment, assigns, and replies with an image
    const adminDetail = await jsonReq('GET', `/api/admin/tickets/${ticketId}`, admin);
    expect(adminDetail.status).toBe(200);
    const adminAttUrl = adminDetail.body.attachments[0].url as string;
    expect(adminAttUrl).toMatch(/^\/api\/admin\/tickets\//);
    const adminAttRead = await fetch(app.origin + adminAttUrl, { headers: { Authorization: `Bearer ${admin}` } });
    expect(adminAttRead.status).toBe(200);
    expect(Buffer.from(await adminAttRead.arrayBuffer())).toEqual(pngBytes);

    const assigned = await jsonReq('POST', `/api/admin/tickets/${ticketId}/assign`, admin, {});
    expect(assigned.status).toBe(200);
    expect(assigned.body.status).toBe('ASSIGNED');

    const adminImgKey = await uploadTicketPng(admin);
    const adminReply = await jsonReq('POST', `/api/admin/tickets/${ticketId}/reply`, admin, {
      body: 'We are checking your recharge receipt now.',
      attachments: [{ key: adminImgKey, name: 'check.png' }],
    });
    expect(adminReply.status).toBe(201);
    expect(adminReply.body.responses).toHaveLength(1);
    expect(adminReply.body.responses[0].authorRole).toBe('ADMIN');
    expect(adminReply.body.responses[0].attachments).toHaveLength(1);

    // Buyer1 receives a system notification; buyer2 does not
    const buyer1Notifs = await jsonReq('GET', '/api/notifications/system', buyer1);
    expect(buyer1Notifs.status).toBe(200);
    const replyNotif = buyer1Notifs.body.find((n: { ticketId: string; kind: string }) => n.ticketId === ticketId && n.kind === 'TICKET_REPLY');
    expect(replyNotif).toBeDefined();
    expect(replyNotif.read).toBe(false);
    expect(replyNotif.preview).toContain('checking your recharge');

    const buyer2Notifs = await jsonReq('GET', '/api/notifications/system', buyer2);
    expect(buyer2Notifs.status).toBe(200);
    expect(buyer2Notifs.body.some((n: { ticketId: string }) => n.ticketId === ticketId)).toBe(false);
    // Buyer2 cannot mark buyer1's notification read
    expect((await jsonReq('PUT', '/api/notifications/system/read', buyer2, { id: replyNotif.id })).status).toBe(404);
    expect((await jsonReq('PUT', '/api/notifications/system/read', buyer1, { id: replyNotif.id })).status).toBe(204);

    // Buyer1 reads detail including admin reply attachment and sends follow-up reply with image
    const userViewAfterAdmin = await jsonReq('GET', `/api/tickets/${ticketId}`, buyer1);
    expect(userViewAfterAdmin.status).toBe(200);
    const adminReplyAttForUser = userViewAfterAdmin.body.responses[0].attachments[0].url as string;
    expect((await fetch(app.origin + adminReplyAttForUser, { headers: { Authorization: `Bearer ${buyer1}` } })).status).toBe(200);
    expect((await fetch(app.origin + adminReplyAttForUser, { headers: { Authorization: `Bearer ${buyer2}` } })).status).toBe(403);

    const followUpKey = await uploadTicketPng(buyer1);
    const followUp = await jsonReq('POST', `/api/tickets/${ticketId}/replies`, buyer1, {
      body: 'Thanks, here is my transaction ID screenshot.',
      attachments: [{ key: followUpKey, name: 'txid.png' }],
    });
    expect(followUp.status).toBe(201);
    expect(followUp.body.responses).toHaveLength(2);
    expect(followUp.body.responses[1].authorRole).toBe('USER');

    // Admin resolves ticket -> generates TICKET_RESOLVED notification and locks further replies
    const resolved = await jsonReq('POST', `/api/admin/tickets/${ticketId}/resolve`, admin, {
      note: 'Coins have been credited to your wallet.',
    });
    expect(resolved.status).toBe(200);
    expect(resolved.body.status).toBe('RESOLVED');
    expect(resolved.body.resolvedAt).toBeTypeOf('number');
    expect(resolved.body.responses).toHaveLength(3);

    const notifsAfterResolve = await jsonReq('GET', '/api/notifications/system', buyer1);
    expect(notifsAfterResolve.body.some((n: { ticketId: string; kind: string }) => n.ticketId === ticketId && n.kind === 'TICKET_RESOLVED')).toBe(true);

    // Resolved ticket rejects both user follow-up and admin reply/assign/resolve
    expect((await jsonReq('POST', `/api/tickets/${ticketId}/replies`, buyer1, { body: 'Still open?' })).status).toBe(409);
    expect((await jsonReq('POST', `/api/admin/tickets/${ticketId}/reply`, admin, { body: 'Extra note' })).status).toBe(409);
    expect((await jsonReq('POST', `/api/admin/tickets/${ticketId}/assign`, admin, {})).status).toBe(409);
    expect((await jsonReq('POST', `/api/admin/tickets/${ticketId}/resolve`, admin, {})).status).toBe(409);

    // Audit logs recorded TICKET_ASSIGN, TICKET_REPLY, and TICKET_RESOLVE
    const audits = await jsonReq('GET', '/api/admin/audit-logs?pageSize=50', admin);
    expect(audits.status).toBe(200);
    const ticketAuditActions = audits.body.items
      .filter((entry: { targetType: string; targetId: string }) => entry.targetType === 'ticket' && entry.targetId === ticketId)
      .map((entry: { action: string }) => entry.action);
    expect(ticketAuditActions).toEqual(expect.arrayContaining(['TICKET_ASSIGN', 'TICKET_REPLY', 'TICKET_RESOLVE']));
  });
});
