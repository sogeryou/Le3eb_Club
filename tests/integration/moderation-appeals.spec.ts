import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local.js';
import { startAdminFixtureApp } from '../helpers/adminFixture.js';

const pngBytes = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII=',
  'base64',
);

describe.sequential('content moderation takedown, appeals, and private report attachments', () => {
  let fx: Awaited<ReturnType<typeof startAdminFixtureApp>>;
  let authorToken: string;
  let reporterToken: string;
  let superAdminToken: string;
  let contentAdminToken: string;
  let financeAdminToken: string;

  beforeAll(async () => {
    fx = await startAdminFixtureApp();
    // Seed a FINANCE_ADMIN (without REVIEW_MODERATE) into the isolated app to verify strict RBAC.
    const storagePath = path.join(fx.app.root, 'backend/data/storage.json');
    const diskState = JSON.parse(readFileSync(storagePath, 'utf8'));
    const contentAdmin = diskState.users.find((u: { id: string }) => u.id === 'local_content_admin');
    // Place the moderator outside the author's region.
    Object.assign(contentAdmin, { country: 'TR', region: 'tr' });
    diskState.users.push({
      ...contentAdmin,
      id: 'local_finance_admin',
      username: '[LOCAL] Finance Admin',
      email: 'finance-admin@local.le3eb.invalid',
      adminRoleTemplate: 'FINANCE_ADMIN',
      permissions: ['FINANCE_RECON', 'RECHARGE_MANUAL'],
    });
    writeFileSync(storagePath, JSON.stringify(diskState, null, 2));
    await fx.app.restart();

    const login = async (email: string) => {
      const res = await fetch(fx.app.origin + '/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: LOCAL_SEED_PASSWORD }),
      });
      expect(res.ok, email).toBe(true);
      return (await res.json()).token as string;
    };
    authorToken = await login('buyer1@local.le3eb.invalid');
    reporterToken = await login('buyer2@local.le3eb.invalid');
    superAdminToken = await login('admin@local.le3eb.invalid');
    contentAdminToken = await login('content-admin@local.le3eb.invalid');
    financeAdminToken = await login('finance-admin@local.le3eb.invalid');
  }, 60_000);

  afterAll(async () => {
    if (fx) await fx.stop();
  }, 10_000);

  async function api(endpoint: string, token?: string, method = 'GET', body?: FormData | object) {
    const headers = new Headers(token ? { Authorization: 'Bearer ' + token } : undefined);
    if (body && !(body instanceof FormData)) headers.set('Content-Type', 'application/json');
    return fetch(fx.app.origin + endpoint, {
      method,
      headers,
      body: body instanceof FormData ? body : body && JSON.stringify(body),
    });
  }

  async function uploadReportImage(token: string, bytes: Buffer = pngBytes, mime = 'image/png') {
    const signedRes = await api('/api/uploads/signed', token, 'POST', { purpose: 'report_attachment', mime });
    expect(signedRes.status).toBe(200);
    const signed = await signedRes.json() as { url: string; key: string };
    const putRes = await fetch(fx.app.origin + signed.url, {
      method: 'PUT',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': mime },
      body: new Uint8Array(bytes),
    });
    expect(putRes.status).toBe(204);
    return signed.key;
  }

  async function createPost(token: string, content: string, withPhoto = false) {
    const form = new FormData();
    form.set('metadata', JSON.stringify({ clientId: randomUUID(), content, gameId: 'pubg' }));
    if (withPhoto) {
      const photo = new Uint8Array(readFileSync('client/public/game-pubg.jpg'));
      form.append('images', new Blob([photo], { type: 'image/jpeg' }), 'match.jpg');
    }
    const res = await api('/api/community/posts', token, 'POST', form);
    expect(res.status).toBe(201);
    return res.json() as Promise<{ id: string; images: string[]; content: string; userId: string }>;
  }

  it('enforces admin RBAC on all moderation takedown, restore, appeal, and report attachment endpoints', async () => {
    const adminRoutes: Array<[string, string, object?]> = [
      ['POST', '/api/admin/moderation/posts/missing/takedown', { reasonCode: 'SPAM' }],
      ['POST', '/api/admin/moderation/posts/missing/restore', {}],
      ['POST', '/api/admin/moderation/posts/missing/comments/c1/takedown', { reasonCode: 'SPAM' }],
      ['POST', '/api/admin/moderation/posts/missing/comments/c1/restore', {}],
      ['GET', '/api/admin/moderation/appeals'],
      ['GET', '/api/admin/operations/reports/missing/content'],
      ['GET', '/api/admin/operations/reports/missing/content/images/0'],
      ['GET', '/api/admin/moderation/appeals/missing/content'],
      ['GET', '/api/admin/moderation/appeals/missing/content/images/0'],
      ['POST', '/api/admin/moderation/appeals/missing/decision', { decision: 'REJECT' }],
      ['GET', '/api/admin/operations/reports/missing/attachments/att1'],
    ];

    for (const [method, url, body] of adminRoutes) {
      expect((await api(url, undefined, method, body)).status, `${method} ${url} unauth`).toBe(401);
      expect((await api(url, authorToken, method, body)).status, `${method} ${url} normal user`).toBe(403);
      expect((await api(url, financeAdminToken, method, body)).status, `${method} ${url} finance admin`).toBe(403);
    }
  });

  it('scopes cross-region reads and private images to the current report or appeal target', async () => {
    const post = await createPost(authorToken, 'Cross-region review', true);
    const publicPath = '/api/community/posts/' + post.id;
    expect((await api(publicPath, contentAdminToken)).status).toBe(404);
    expect((await api(post.images[0], contentAdminToken)).status).toBe(404);
    const report = await (await api(publicPath + '/report', reporterToken, 'POST', { reason: 'SPAM' })).json();
    const detail = '/api/admin/operations/reports/' + report.id + '/content';
    const image = detail + '/images/0';
    const active = await api(detail, contentAdminToken);
    expect(active.headers.get('cache-control')).toBe('private, no-store');
    expect(await active.json()).toEqual({
      targetType: 'COMMUNITY_POST', targetId: post.id, postId: post.id,
      authorUserId: post.userId, authorUsername: '[LOCAL] Buyer 1',
      content: post.content, timestamp: expect.any(Number), targetModerationStatus: 'ACTIVE', images: [image],
    });
    for (const url of [detail, image]) {
      expect((await api(url + '?region=tr', contentAdminToken)).status).toBe(404);
      expect((await api(url.replace(report.id, post.id), contentAdminToken)).status).toBe(404);
      expect((await api(url.replace(report.id, 'fx_report'), contentAdminToken)).status).toBe(404);
    }
    for (const index of ['01', '-1', '1', '0.0']) {
      expect((await api(detail + '/images/' + index, contentAdminToken)).status).toBe(404);
    }
    expect((await api('/api/admin/moderation/posts/' + post.id + '/takedown', contentAdminToken, 'POST', {
      reasonCode: 'SPAM',
    })).status).toBe(200);
    const appeal = await (await api('/api/community/appeals', authorToken, 'POST', {
      targetType: 'COMMUNITY_POST', targetId: post.id, reason: 'Review this image again',
    })).json();
    const appealPath = '/api/admin/moderation/appeals/' + appeal.id + '/content';
    for (const url of [detail, appealPath]) {
      const photo = url + '/images/0';
      expect(await (await api(url, contentAdminToken)).json()).toMatchObject({
        content: post.content, targetModerationStatus: 'TAKEN_DOWN', images: [photo],
      });
      const response = await api(photo, contentAdminToken);
      expect(response.headers.get('content-type')).toBe('image/jpeg');
      expect(response.headers.get('cache-control')).toBe('private, no-store');
      expect(response.headers.get('x-content-type-options')).toBe('nosniff');
      expect(Buffer.compare(Buffer.from(await response.arrayBuffer()), readFileSync('client/public/game-pubg.jpg'))).toBe(0);
      expect((await api(photo, reporterToken)).status).toBe(403);
    }
    expect((await api(publicPath, authorToken, 'DELETE')).status).toBe(204);
    for (const url of [detail, image, appealPath, appealPath + '/images/0']) {
      const response = await api(url, contentAdminToken);
      expect(response.status).toBe(404);
      expect(await response.text()).toContain('MODERATION_CONTENT_UNAVAILABLE');
    }
  });

  it('supports verified private image attachments on community & user reports with strict access isolation', async () => {
    const post = await createPost(authorToken, 'Post to be reported with evidence', true);
    const key1 = await uploadReportImage(reporterToken, pngBytes, 'image/png');
    const foreignKey = await uploadReportImage(authorToken, pngBytes, 'image/png');

    // Rejects invalid MIME on presign
    expect((await api('/api/uploads/signed', reporterToken, 'POST', { purpose: 'report_attachment', mime: 'image/svg+xml' })).status).toBe(400);

    // Rejects foreign key (403)
    const foreignRes = await api(`/api/community/posts/${post.id}/report`, reporterToken, 'POST', {
      reason: 'SPAM',
      details: 'Stolen key attempt',
      attachments: [{ key: foreignKey, name: 'stolen.png' }],
    });
    expect(foreignRes.status).toBe(403);

    // Rejects unuploaded key (422)
    const fakeKey = `uploads/local_buyer_2/reports/${'f'.repeat(32)}.png`;
    const missingRes = await api(`/api/community/posts/${post.id}/report`, reporterToken, 'POST', {
      reason: 'SPAM',
      attachments: [{ key: fakeKey }],
    });
    expect(missingRes.status).toBe(422);

    // Accepts valid verified attachment
    const reportRes = await api(`/api/community/posts/${post.id}/report`, reporterToken, 'POST', {
      reason: 'SPAM',
      details: 'Repeated unsolicited links',
      attachments: [{ key: key1, name: 'evidence.png' }],
    });
    expect(reportRes.status).toBe(201);
    const report = await reportRes.json() as {
      id: string;
      attachments: Array<{ id: string; mime: string; name?: string; url: string }>;
    };
    expect(report.attachments).toHaveLength(1);
    expect(report.attachments[0].url).toBe(`/api/moderation/reports/${report.id}/attachments/${report.attachments[0].id}`);
    expect(JSON.stringify(report)).not.toContain('uploads/local_buyer_2/reports/');

    // Reporter can read their own private evidence attachment
    const reporterFetch = await api(report.attachments[0].url, reporterToken);
    expect(reporterFetch.status).toBe(200);
    expect(reporterFetch.headers.get('cache-control')).toBe('private, no-store');
    expect(reporterFetch.headers.get('x-content-type-options')).toBe('nosniff');
    expect(reporterFetch.headers.get('content-security-policy')).toBe("default-src 'none'");
    expect(Buffer.from(await reporterFetch.arrayBuffer())).toEqual(pngBytes);

    // Reported post author and unauthenticated callers CANNOT read the report attachment
    expect((await api(report.attachments[0].url)).status).toBe(401);
    expect((await api(report.attachments[0].url, authorToken)).status).toBe(403);

    // Admin with REVIEW_MODERATE can list reports with admin attachment URLs and download the attachment
    const adminListRes = await api('/api/admin/operations/reports', contentAdminToken);
    expect(adminListRes.status).toBe(200);
    const adminList = await adminListRes.json() as {
      items: Array<{ id: string; attachments?: Array<{ id: string; url: string }>; targetModerationStatus?: string }>;
    };
    const listed = adminList.items.find(item => item.id === report.id);
    expect(listed).toBeTruthy();
    expect(listed?.targetModerationStatus).toBe('ACTIVE');
    expect(listed?.attachments?.[0].url).toBe(`/api/admin/operations/reports/${report.id}/attachments/${report.attachments[0].id}`);

    const adminImg = await api(listed!.attachments![0].url, contentAdminToken);
    expect(adminImg.status).toBe(200);
    expect(Buffer.from(await adminImg.arrayBuffer())).toEqual(pngBytes);

    // Finance admin (without REVIEW_MODERATE) cannot download the attachment
    expect((await api(listed!.attachments![0].url, financeAdminToken)).status).toBe(403);

    // User report via /api/moderation/reports also supports verified attachments and rejects key replay
    const userKey = await uploadReportImage(reporterToken, pngBytes, 'image/png');
    const replayRes = await api('/api/moderation/reports', reporterToken, 'POST', {
      targetType: 'USER',
      targetId: 'local_buyer_1',
      reason: 'HARASSMENT: replaying key',
      attachments: [{ key: key1 }],
    });
    expect(replayRes.status).toBe(409);

    const userReportRes = await api('/api/moderation/reports', reporterToken, 'POST', {
      targetType: 'USER',
      targetId: 'local_buyer_1',
      reason: 'HARASSMENT: abusive chat',
      attachments: [{ key: userKey, name: 'chat-proof.png' }],
    });
    expect(userReportRes.status).toBe(201);
    const userReport = await userReportRes.json();
    expect(userReport.attachments).toHaveLength(1);
    expect((await api(userReport.attachments[0].url, reporterToken)).status).toBe(200);
    expect((await api(userReport.attachments[0].url, authorToken)).status).toBe(403);
  });

  it('runs the full takedown -> hide from others -> author sees notice -> appeal -> reject / approve-restore lifecycle with audit logs', async () => {
    const postToRestore = await createPost(authorToken, 'Post slated for takedown and restore', true);
    const postToReject = await createPost(authorToken, 'Post slated for takedown and appeal rejection', false);

    // Report Post 1 and resolve with TAKEDOWN
    const reportRes = await api(`/api/community/posts/${postToRestore.id}/report`, reporterToken, 'POST', {
      reason: 'INAPPROPRIATE',
      details: 'Policy issue',
    });
    expect(reportRes.status).toBe(201);
    const report = await reportRes.json() as { id: string };

    // Dismissed report cannot takedown
    expect((await api(`/api/admin/operations/reports/${report.id}/resolve`, contentAdminToken, 'POST', {
      status: 'DISMISSED',
      action: 'TAKEDOWN',
    })).status).toBe(400);

    // Resolve with TAKEDOWN using enumerated reasonCode + optional supportNote
    const resolveRes = await api(`/api/admin/operations/reports/${report.id}/resolve`, contentAdminToken, 'POST', {
      status: 'RESOLVED',
      action: 'TAKEDOWN',
      reasonCode: 'NSFW',
      supportNote: 'Pending verification of match clip.',
      note: 'Removed after review',
    });
    expect(resolveRes.status).toBe(200);

    // Rejects unknown reasonCode on direct takedown
    expect((await api(`/api/admin/moderation/posts/${postToReject.id}/takedown`, contentAdminToken, 'POST', {
      reasonCode: 'NOT_A_CODE',
    })).status).toBe(400);

    // Direct takedown on Post 2
    const directRes = await api(`/api/admin/moderation/posts/${postToReject.id}/takedown`, contentAdminToken, 'POST', {
      reasonCode: 'SPAM',
      supportNote: 'External promo links are not allowed.',
    });
    expect(directRes.status).toBe(200);

    // Other user and unauthenticated callers CANNOT see taken-down posts in feed, detail, or image endpoints
    const otherFeed = await (await api('/api/community/posts', reporterToken)).json() as Array<{ id: string }>;
    expect(otherFeed.some(p => p.id === postToRestore.id)).toBe(false);
    expect(otherFeed.some(p => p.id === postToReject.id)).toBe(false);
    expect((await api(`/api/community/posts/${postToRestore.id}`, reporterToken)).status).toBe(404);
    expect((await api(`/api/community/posts/${postToRestore.id}`)).status).toBe(401);
    expect((await api(postToRestore.images[0], reporterToken)).status).toBe(404);
    expect((await api(postToRestore.images[0])).status).toBe(401);
    expect((await api(`/api/community/posts/${postToRestore.id}/like`, reporterToken, 'PUT', { liked: true })).status).toBe(404);
    expect((await api(`/api/community/posts/${postToRestore.id}/comments`, reporterToken, 'POST', {
      clientId: randomUUID(),
      content: 'Should fail',
    })).status).toBe(404);

    // The author's feed no longer shows taken-down posts; the author is told through a System notification
    // and still opens the post in detail with the reason, support note and muted original content.
    const authorFeed = await (await api('/api/community/posts', authorToken)).json() as Array<{ id: string }>;
    expect(authorFeed.some(p => p.id === postToRestore.id)).toBe(false);
    expect(authorFeed.some(p => p.id === postToReject.id)).toBe(false);
    const removedNotices = await (await api('/api/notifications/system', authorToken)).json() as Array<{
      kind: string; read: boolean; content?: { targetType: string; targetId: string; postId: string; reasonCode?: string; excerpt?: string };
    }>;
    expect(removedNotices.find(n => n.kind === 'CONTENT_REMOVED' && n.content?.targetId === postToRestore.id)).toMatchObject({
      read: false,
      content: { targetType: 'COMMUNITY_POST', postId: postToRestore.id, reasonCode: 'NSFW', excerpt: 'Post slated for takedown and restore' },
    });
    expect(removedNotices.find(n => n.kind === 'CONTENT_REMOVED' && n.content?.targetId === postToReject.id)?.content?.reasonCode).toBe('SPAM');
    expect(await (await api('/api/notifications/system', reporterToken)).json()).not.toContainEqual(expect.objectContaining({ kind: 'CONTENT_REMOVED' }));
    const authorPost1 = await (await api(`/api/community/posts/${postToRestore.id}`, authorToken)).json() as {
      content: string; images: string[]; moderation?: { status: string; reasonCode?: string; supportNote?: string };
    };
    expect(authorPost1.content).toBe('Post slated for takedown and restore');
    expect(authorPost1.images).toEqual([`/api/community/posts/${postToRestore.id}/images/0`]);
    expect(authorPost1.moderation).toMatchObject({
      status: 'TAKEN_DOWN',
      reasonCode: 'NSFW',
      supportNote: 'Pending verification of match clip.',
    });
    expect((await api(postToRestore.images[0], authorToken)).status).toBe(200);
    expect((await api(`/api/community/posts/${postToRestore.id}/like`, authorToken, 'PUT', { liked: true })).status).toBe(403);

    // Non-author CANNOT appeal
    expect((await api('/api/community/appeals', reporterToken, 'POST', {
      targetType: 'COMMUNITY_POST',
      targetId: postToRestore.id,
      reason: 'Not my post',
    })).status).toBe(403);

    // Author submits appeals for both posts
    const appeal1Res = await api('/api/community/appeals', authorToken, 'POST', {
      targetType: 'COMMUNITY_POST',
      targetId: postToRestore.id,
      reason: 'This screenshot is from an official tournament match.',
    });
    expect(appeal1Res.status).toBe(201);
    const appeal1 = await appeal1Res.json() as { id: string; status: string };
    expect(appeal1.status).toBe('PENDING');

    // Duplicate pending appeal rejected
    expect((await api('/api/community/appeals', authorToken, 'POST', {
      targetType: 'COMMUNITY_POST',
      targetId: postToRestore.id,
      reason: 'Second try',
    })).status).toBe(409);

    const appeal2Res = await api('/api/community/appeals', authorToken, 'POST', {
      targetType: 'COMMUNITY_POST',
      targetId: postToReject.id,
      reason: 'Please reconsider this post.',
    });
    expect(appeal2Res.status).toBe(201);
    const appeal2 = await appeal2Res.json() as { id: string };

    // Admin appeal queue lists both pending appeals
    const queueRes = await api('/api/admin/moderation/appeals?status=PENDING', contentAdminToken);
    expect(queueRes.status).toBe(200);
    const queue = await queueRes.json() as { items: Array<{ id: string; status: string }> };
    expect(queue.items.some(item => item.id === appeal1.id)).toBe(true);
    expect(queue.items.some(item => item.id === appeal2.id)).toBe(true);

    // Reject appeal 2 -> stays taken down, review note visible to author, re-appeal blocked for same takedown
    const rejectRes = await api(`/api/admin/moderation/appeals/${appeal2.id}/decision`, contentAdminToken, 'POST', {
      decision: 'REJECT',
      note: 'Promotional link still violates guidelines.',
    });
    expect(rejectRes.status).toBe(200);
    expect((await api(`/api/community/posts/${postToReject.id}`, reporterToken)).status).toBe(404);
    const rejectedDetail = await (await api(`/api/community/posts/${postToReject.id}`, authorToken)).json();
    expect(rejectedDetail.moderation).toMatchObject({
      status: 'TAKEN_DOWN',
      appeal: {
        id: appeal2.id,
        status: 'REJECTED',
        reviewNote: 'Promotional link still violates guidelines.',
      },
    });
    expect((await api('/api/community/appeals', authorToken, 'POST', {
      targetType: 'COMMUNITY_POST',
      targetId: postToReject.id,
      reason: 'Trying again',
    })).status).toBe(409);
    const afterReject = await (await api('/api/notifications/system', authorToken)).json() as Array<{ kind: string; content?: { targetId: string } }>;
    expect(afterReject.filter(n => n.kind === 'APPEAL_REJECTED' && n.content?.targetId === postToReject.id)).toHaveLength(1);

    // Approve & restore appeal 1 -> visible again to other user (including image!) and author sees RESTORED status
    const approveRes = await api(`/api/admin/moderation/appeals/${appeal1.id}/decision`, superAdminToken, 'POST', {
      decision: 'APPROVE_RESTORE',
      note: 'Verified tournament screenshot.',
    });
    expect(approveRes.status).toBe(200);

    const restoredOther = await api(`/api/community/posts/${postToRestore.id}`, reporterToken);
    expect(restoredOther.status).toBe(200);
    const restoredOtherBody = await restoredOther.json();
    expect(restoredOtherBody.content).toBe('Post slated for takedown and restore');
    expect(restoredOtherBody.images).toHaveLength(1);
    expect(restoredOtherBody.moderation).toBeUndefined();
    expect((await api(restoredOtherBody.images[0], reporterToken)).status).toBe(200);

    const restoredAuthorBody = await (await api(`/api/community/posts/${postToRestore.id}`, authorToken)).json();
    expect(restoredAuthorBody.content).toBe('Post slated for takedown and restore');
    expect(restoredAuthorBody.moderation).toMatchObject({
      status: 'RESTORED',
      appeal: {
        id: appeal1.id,
        status: 'APPROVED',
        reviewNote: 'Verified tournament screenshot.',
      },
    });

    // The restored post is back in everyone's feed and the author gets exactly one approval notification
    const restoredFeed = await (await api('/api/community/posts', authorToken)).json() as Array<{ id: string }>;
    expect(restoredFeed.some(p => p.id === postToRestore.id)).toBe(true);
    const afterApprove = await (await api('/api/notifications/system', authorToken)).json() as Array<{ kind: string; content?: { targetId: string } }>;
    expect(afterApprove.filter(n => n.kind === 'APPEAL_APPROVED' && n.content?.targetId === postToRestore.id)).toHaveLength(1);

    // Verify audit logs were written for every moderation and appeal action
    expect(fx.audit('REPORT_RESOLVE', report.id)).toBeTruthy();
    expect(fx.audit('CONTENT_TAKEDOWN', postToRestore.id)).toBeTruthy();
    expect(fx.audit('CONTENT_TAKEDOWN', postToReject.id)).toBeTruthy();
    expect(fx.audit('APPEAL_SUBMIT', appeal1.id)).toBeTruthy();
    expect(fx.audit('APPEAL_SUBMIT', appeal2.id)).toBeTruthy();
    expect(fx.audit('APPEAL_REJECT', appeal2.id)).toBeTruthy();
    expect(fx.audit('APPEAL_APPROVE_RESTORE', appeal1.id)).toBeTruthy();
    expect(fx.audit('CONTENT_RESTORE', postToRestore.id)).toBeTruthy();
  });

  it('handles comment takedown, author appeal, non-leakage on parent comment with replies, and direct restore', async () => {
    const post = await createPost(authorToken, 'Parent post for comment moderation', true);
    const c1Res = await api(`/api/community/posts/${post.id}/comments`, authorToken, 'POST', {
      clientId: randomUUID(),
      content: 'Author comment to moderate',
    });
    expect(c1Res.status).toBe(201);
    const commentId = (await c1Res.json()).commentsList[0].id as string;

    const commentPath = '/api/community/posts/' + post.id + '/comments/' + commentId;
    const report = await (await api(commentPath + '/report', reporterToken, 'POST', { reason: 'SPAM' })).json();
    const reportPath = '/api/admin/operations/reports/' + report.id + '/content';

    // Reporter replies to the comment
    const replyRes = await api(`/api/community/posts/${post.id}/comments`, reporterToken, 'POST', {
      clientId: randomUUID(),
      content: 'Reply stays attached without leaking parent',
      replyToId: commentId,
    });
    expect(replyRes.status).toBe(201);

    // Takedown the comment
    const tdRes = await api(`/api/admin/moderation/posts/${post.id}/comments/${commentId}/takedown`, contentAdminToken, 'POST', {
      reasonCode: 'HARASSMENT',
      supportNote: 'Keep language respectful.',
    });
    expect(tdRes.status).toBe(200);

    // Non-author does NOT get the taken-down comment at all, not even a placeholder; the reply stays, listed at the top level
    const otherPost = await (await api(`/api/community/posts/${post.id}`, reporterToken)).json();
    expect(otherPost.comments).toBe(1);
    expect(otherPost.commentsList.find((c: { id: string }) => c.id === commentId)).toBeUndefined();
    expect(otherPost.commentsList).toHaveLength(1);
    expect(otherPost.commentsList[0]).toMatchObject({ content: 'Reply stays attached without leaking parent', replies: [] });
    expect(otherPost.commentsList[0]).not.toHaveProperty('deleted');
    expect(JSON.stringify(otherPost)).not.toContain('Author comment to moderate');

    // Comment author sees moderation takedown state + muted original comment text and submits an appeal
    const authorPost = await (await api(`/api/community/posts/${post.id}`, authorToken)).json();
    const authorComment = authorPost.commentsList.find((c: { id: string }) => c.id === commentId);
    expect(authorComment.content).toBe('Author comment to moderate');
    expect(authorComment.moderation).toMatchObject({
      status: 'TAKEN_DOWN',
      reasonCode: 'HARASSMENT',
      supportNote: 'Keep language respectful.',
    });

    const commentAppealRes = await api('/api/community/appeals', authorToken, 'POST', {
      targetType: 'COMMUNITY_COMMENT',
      targetId: commentId,
      postId: post.id,
      reason: 'Friendly banter between teammates',
    });
    expect(commentAppealRes.status).toBe(201);
    const commentAppeal = await commentAppealRes.json() as { id: string };

    const appealPath = '/api/admin/moderation/appeals/' + commentAppeal.id + '/content';
    for (const url of [reportPath, appealPath]) {
      expect(await (await api(url, contentAdminToken)).json()).toEqual({
        targetType: 'COMMUNITY_COMMENT', targetId: commentId, postId: post.id,
        authorUserId: post.userId, authorUsername: '[LOCAL] Buyer 1',
        content: 'Author comment to moderate', timestamp: expect.any(Number),
        targetModerationStatus: 'TAKEN_DOWN', images: [],
      });
      expect((await api(url + '/images/0', contentAdminToken)).status).toBe(404);
    }

    // Direct restore auto-approves the pending appeal and restores comment visibility
    const restoreRes = await api(`/api/admin/moderation/posts/${post.id}/comments/${commentId}/restore`, contentAdminToken, 'POST', {
      note: 'Restored directly',
    });
    expect(restoreRes.status).toBe(200);
    expect((await restoreRes.json()).resolvedAppealId).toBe(commentAppeal.id);
    const commentNotices = await (await api('/api/notifications/system', authorToken)).json() as Array<{
      kind: string; content?: { targetType: string; targetId: string; postId: string; excerpt?: string };
    }>;
    expect(commentNotices.find(n => n.kind === 'CONTENT_REMOVED' && n.content?.targetId === commentId)?.content).toMatchObject({
      targetType: 'COMMUNITY_COMMENT', postId: post.id, excerpt: 'Author comment to moderate',
    });
    expect(commentNotices.filter(n => n.kind === 'APPEAL_APPROVED' && n.content?.targetId === commentId)).toHaveLength(1);

    const restoredOther = await (await api(`/api/community/posts/${post.id}`, reporterToken)).json();
    const restoredComment = restoredOther.commentsList.find((c: { id: string }) => c.id === commentId);
    expect(restoredComment.content).toBe('Author comment to moderate');
    expect(restoredComment.deleted).toBeUndefined();
    expect(fx.audit('CONTENT_TAKEDOWN', commentId)).toBeTruthy();
    expect(fx.audit('CONTENT_RESTORE', commentId)).toBeTruthy();
    expect((await api(commentPath, authorToken, 'DELETE')).status).toBe(200);
    expect((await api(reportPath, contentAdminToken)).status).toBe(404);
    expect((await api(appealPath, contentAdminToken)).status).toBe(404);
  });

  it('preserves strict compatibility with PR #46 accountDeletedAt across takedown and restore', async () => {
    const post = await createPost(authorToken, 'Content before account deletion', true);

    // Simulate PR #46 account anonymization marking accountDeletedAt on storage and restarting
    const storagePath = path.join(fx.app.root, 'backend/data/storage.json');
    const diskState = JSON.parse(readFileSync(storagePath, 'utf8'));
    const storedPost = diskState.communityPosts.find((p: { id: string }) => p.id === post.id);
    storedPost.accountDeletedAt = Date.now() - 1000;
    writeFileSync(storagePath, JSON.stringify(diskState, null, 2));
    await fx.app.restart();

    // Takedown does not clear accountDeletedAt
    const td = await api(`/api/admin/moderation/posts/${post.id}/takedown`, contentAdminToken, 'POST', {
      reasonCode: 'OTHER',
      supportNote: 'Legal compliance removal',
    });
    expect(td.status).toBe(200);
    expect((await td.json()).accountDeleted).toBe(true);
    expect(fx.app.state().communityPosts.find((p: { id: string }) => p.id === post.id).accountDeletedAt).toBeTruthy();

    // Hidden from other users while taken down, and account-deleted image stays 404 even for author
    expect((await api(`/api/community/posts/${post.id}`, reporterToken)).status).toBe(404);
    expect((await api(post.images[0], authorToken)).status).toBe(404);

    // Appeal is blocked on accountDeletedAt content
    expect((await api('/api/community/appeals', authorToken, 'POST', {
      targetType: 'COMMUNITY_POST',
      targetId: post.id,
      reason: 'Should not appeal deleted account content',
    })).status).toBe(404);

    // Restore does NOT clear accountDeletedAt or leak original text/images
    const restored = await api(`/api/admin/moderation/posts/${post.id}/restore`, contentAdminToken, 'POST', {
      note: 'Lifted moderation hold',
    });
    expect(restored.status).toBe(200);
    expect((await restored.json()).accountDeleted).toBe(true);

    // Content of deleted accounts is not shown at all, so the restored post stays hidden and leaks nothing
    expect((await api(`/api/community/posts/${post.id}`, reporterToken)).status).toBe(404);
    const otherFeed = await (await api('/api/community/posts', reporterToken)).json() as Array<{ id: string }>;
    expect(otherFeed.some(p => p.id === post.id)).toBe(false);
    expect((await api(post.images[0], reporterToken)).status).toBe(404);
    // Deleted accounts are not notified
    const notices = await (await api('/api/notifications/system', authorToken)).json() as Array<{ content?: { targetId: string } }>;
    expect(notices.some(n => n.content?.targetId === post.id)).toBe(false);
  }, 30_000); // Includes a full disposable server restart.

  it('blocks appeal APPROVE_RESTORE when the author account was deleted after submitting the appeal', async () => {
    const active = await createPost(authorToken, 'Unrelated post', true);
    const post = await createPost(authorToken, 'Content appealed before account deletion');

    const td = await api(`/api/admin/moderation/posts/${post.id}/takedown`, contentAdminToken, 'POST', {
      reasonCode: 'SPAM',
      supportNote: 'Spam review',
    });
    expect(td.status).toBe(200);

    const appealRes = await api('/api/community/appeals', authorToken, 'POST', {
      targetType: 'COMMUNITY_POST',
      targetId: post.id,
      reason: 'Please restore before I delete my account',
    });
    expect(appealRes.status).toBe(201);
    const appeal = await appealRes.json() as { id: string };

    // Simulate PR #46 account deletion completing while appeal is still PENDING
    const storagePath = path.join(fx.app.root, 'backend/data/storage.json');
    const diskState = JSON.parse(readFileSync(storagePath, 'utf8'));
    const storedPost = diskState.communityPosts.find((p: { id: string }) => p.id === post.id);
    storedPost.content = '';
    storedPost.imageMimes = [];
    storedPost.accountDeletedAt = Date.now() - 1000;
    // Retain cases whose targets have been purged or no longer match their original association.
    const original = diskState.moderationAppeals.find((a: { id: string }) => a.id === appeal.id);
    diskState.moderationAppeals.push(
      { ...original, id: 'purged', targetId: 'gone', postId: 'gone' },
      { ...original, id: 'wrong-parent', targetId: active.id },
      { ...original, id: 'wrong-author', targetId: active.id, postId: active.id, authorUserId: 'local_buyer_2' },
    );
    writeFileSync(storagePath, JSON.stringify(diskState, null, 2));
    await fx.app.restart();

    for (const id of [appeal.id, 'purged', 'wrong-parent', 'wrong-author']) {
      const contentPath = '/api/admin/moderation/appeals/' + id + '/content';
      expect((await api(contentPath, contentAdminToken)).status).toBe(404);
      expect((await api(contentPath + '/images/0', contentAdminToken)).status).toBe(404);
    }

    // Admin cannot APPROVE_RESTORE an appeal for content whose author account was deleted
    const approveRes = await api(`/api/admin/moderation/appeals/${appeal.id}/decision`, contentAdminToken, 'POST', {
      decision: 'APPROVE_RESTORE',
      note: 'Attempt restore after account deletion',
    });
    expect(approveRes.status).toBe(409);
    expect((await approveRes.json()).error.code).toBe('MODERATION_TARGET_UNAVAILABLE');

    // Admin can still close the stale pending appeal via REJECT
    const rejectRes = await api(`/api/admin/moderation/appeals/${appeal.id}/decision`, contentAdminToken, 'POST', {
      decision: 'REJECT',
      note: 'Account deleted',
    });
    expect(rejectRes.status).toBe(200);
    expect((await rejectRes.json()).accountDeleted).toBe(true);
  }, 30_000); // Includes a full disposable server restart.

  it('caps all report types at three, validates owner and purpose, and preserves text-only submissions', async () => {
    const post = await createPost(authorToken, 'Attachment boundary');
    const path = '/api/community/posts/' + post.id;
    const comment = await (await api(path + '/comments', authorToken, 'POST', {
      clientId: randomUUID(), content: 'Boundary comment',
    })).json();
    const commentPath = path + '/comments/' + comment.commentsList[0].id + '/report';
    const general = '/api/moderation/reports';
    const attachments = await Promise.all(Array.from({ length: 4 }, async () => ({ key: await uploadReportImage(reporterToken) })));
    for (const targetType of ['USER', 'ORDER', 'COMPANION']) {
      const response = await api(general, reporterToken, 'POST', {
        targetType, targetId: 'local_buyer_1', reason: 'Spam', attachments,
      });
      expect(response.status).toBe(400);
      expect((await response.json()).error.code).toBe('REPORT_ATTACHMENTS_INVALID');
    }
    for (const endpoint of [path + '/report', commentPath]) {
      expect((await api(endpoint, reporterToken, 'POST', { reason: 'SPAM', attachments })).status).toBe(400);
    }
    const submit = (images: { key: string }[]) => api(commentPath, reporterToken, 'POST', { reason: 'SPAM', attachments: images });
    expect((await submit([attachments[0], attachments[0]])).status).toBe(409);
    const ticket = await (await api('/api/uploads/signed', reporterToken, 'POST', {
      purpose: 'ticket_attachment', mime: 'image/png',
    })).json();
    expect((await submit([{ key: ticket.key }])).status).toBe(403);
    const created = await submit(attachments.slice(0, 3));
    expect(created.status).toBe(201);
    const report = await created.json();
    expect(report.attachments).toHaveLength(3);
    expect(JSON.stringify(report)).not.toContain('uploads/');
    for (const item of report.attachments) {
      expect((await api(item.url, reporterToken)).status).toBe(200);
      expect((await api(item.url, authorToken)).status).toBe(403);
    }
    expect((await api(path + '/report', reporterToken, 'POST', { reason: 'SPAM' })).status).toBe(201);
  });

  it('checks bytes, upload ownership, immutable writes and size at the private upload boundary', async () => {
    const sign = { purpose: 'report_attachment', mime: 'image/png' };
    expect((await api('/api/uploads/signed', undefined, 'POST', sign)).status).toBe(401);
    const response = await api('/api/uploads/signed', reporterToken, 'POST', sign);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    const signed = await response.json();
    expect(signed.maxBytes).toBe(5 * 1024 * 1024);
    const put = (token: string, bytes: Buffer, mime = 'image/png') => fetch(fx.app.origin + signed.url, {
      method: 'PUT', headers: { Authorization: 'Bearer ' + token, 'Content-Type': mime }, body: new Uint8Array(bytes),
    });
    expect((await put(authorToken, pngBytes)).status).toBe(403);
    expect((await put(reporterToken, Buffer.from('plain text'))).status).toBe(415);
    expect((await put(reporterToken, pngBytes, 'image/jpeg')).status).toBe(415);
    const oversized = Buffer.alloc(signed.maxBytes + 1);
    pngBytes.copy(oversized);
    expect((await put(reporterToken, oversized)).status).toBe(413);
    expect((await put(reporterToken, oversized.subarray(0, signed.maxBytes))).status).toBe(204);
    expect((await put(reporterToken, pngBytes)).status).toBe(409);
  });

  it('binds a key only once across concurrent reports and revalidates ownership on historical reads', async () => {
    const post = await createPost(authorToken, 'Concurrent report');
    const key = await uploadReportImage(reporterToken);
    const payload = { reason: 'SPAM', attachments: [{ key }] };
    const results = await Promise.all([
      api('/api/community/posts/' + post.id + '/report', reporterToken, 'POST', payload),
      api('/api/moderation/reports', reporterToken, 'POST', { ...payload, targetType: 'COMPANION', targetId: 'local_cp_pubg' }),
    ]);
    expect(results.map(r => r.status).sort()).toEqual([201, 409]);
    const report = await results.find(r => r.status === 201)!.json();
    const staff = '/api/admin/operations/reports/' + report.id + '/attachments/';
    const att = report.attachments[0];
    expect((await api(staff + att.id, contentAdminToken)).headers.get('cache-control')).toBe('private, no-store');
    expect((await api(staff + att.id, reporterToken)).status).toBe(403);
    expect((await api(staff + att.id, financeAdminToken)).status).toBe(403);
    expect((await api(staff + att.id + '?region=tr', contentAdminToken)).status).toBe(404);
    const oldKeys = await Promise.all(Array.from({ length: 3 }, () => uploadReportImage(reporterToken)));
    const foreignKey = await uploadReportImage(authorToken);
    await fx.app.restart({}, () => {
      const state = fx.app.state();
      const stored = state.moderationReports.find((row: { id: string }) => row.id === report.id);
      stored.attachments[0].key = foreignKey;
      oldKeys.forEach((key, i) => stored.attachments.push({ key, id: 'legacy_' + i, mime: 'image/png' }));
      writeFileSync(path.join(fx.app.root, 'backend/data/storage.json'), JSON.stringify(state));
    });
    expect((await api(att.url, reporterToken)).status).toBe(404);
    expect((await api(staff + att.id, superAdminToken)).status).toBe(404);
    expect((await api(staff + 'legacy_2', contentAdminToken)).status).toBe(200);
    expect((await api('/api/moderation/reports/' + report.id + '/attachments/legacy_2', reporterToken)).status).toBe(200);
  }, 30000);
});
