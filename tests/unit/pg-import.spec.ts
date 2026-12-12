import { migrateStateToV15 } from '../../backend/domain/assetLedger.js';
import { describe, expect, it } from 'vitest';
import { defaultState } from '../../backend/state/jsonState.js';
import { validateSnapshot } from '../../scripts/pg-import.js';
import { syntheticSnapshot } from '../../scripts/pg-fixture.js';
import { createAccountDeletion, COOLING_MS } from '../../backend/domain/accountDeletion.js';

function legacyState(version: 11 | 12 | 13 = 12) {
  const { regionRequests: _regions, systemNotifications: _systemNotifications, moderationAppeals: _appeals, ...state } = defaultState();
  return { ...state, schemaVersion: version };
}

describe('v11-v14 strict PG import boundary', () => {
  it('validates v13 and v14 snapshots including regions, coin buckets, account deletion, tickets, system notifications, and moderation appeals without mutating schemaVersion', () => {
    const state = defaultState();
    state.schemaVersion = 14;
    state.users.push({
      id: 'u', username: 'Name', email: 'a@example.invalid', passwordHash: 'hash', passwordUpdatedAt: 2, tokenEpoch: 1, role: 'USER',
      region: 'tr', regionRevision: 1, createdAt: 1,
    });
    state.wallets.u = { userId: 'u', balance: 5, giftedBalance: 2, lastUpdated: 1 };
    state.tickets.push({
      id: 'tk_1',
      userId: 'u',
      subject: 'Need help',
      body: 'Screenshot attached',
      status: 'ASSIGNED',
      assignee: 'admin_1',
      createdAt: 1,
      updatedAt: 2,
      attachments: [{ id: 'att_1', key: 'uploads/u/tickets/a.png', mime: 'image/png', name: 'proof.png' }],
      responses: [{
        id: 'tr_1',
        authorId: 'admin_1',
        authorRole: 'ADMIN',
        body: 'Looking into it',
        createdAt: 2,
      }],
    });
    state.systemNotifications!.push({
      id: 'sn_1',
      recipientId: 'u',
      kind: 'TICKET_REPLY',
      ticketId: 'tk_1',
      ticketSubject: 'Need help',
      preview: 'Looking into it',
      timestamp: 2,
    });
    state.communityPosts.push({
      id: 'post_1',
      clientId: 'client_1',
      userId: 'u',
      content: 'Moderated post',
      gameId: null,
      timestamp: 1,
      imageMimes: [],
      likedBy: [],
      moderation: {
        status: 'TAKEN_DOWN',
        reasonCode: 'SPAM',
        supportNote: 'Repeated links',
        takenDownAt: 2,
        takenDownBy: 'admin_1',
        reportId: 'rep_1',
        latestAppealId: 'apl_1',
      },
      comments: [{
        id: 'c_1',
        clientId: 'cc_1',
        userId: 'u',
        content: 'Moderated comment',
        timestamp: 2,
        moderation: {
          status: 'ACTIVE',
          restoredAt: 4,
          restoredBy: 'admin_1',
        },
      }],
    });
    state.moderationReports.push({
      id: 'rep_1',
      reporterUserId: 'u',
      targetType: 'COMMUNITY_POST',
      targetId: 'post_1',
      targetPostId: 'post_1',
      reason: 'SPAM',
      status: 'RESOLVED',
      createdAt: 1,
      resolutionNote: 'Confirmed',
      actionTaken: 'TAKEDOWN',
      resolvedBy: 'admin_1',
      resolvedAt: 2,
      attachments: [{ id: 'ratt_1', key: 'uploads/u/reports/a.png', mime: 'image/png', name: 'proof.png' }],
    });
    state.moderationAppeals!.push({
      id: 'apl_1',
      targetType: 'COMMUNITY_POST',
      targetId: 'post_1',
      postId: 'post_1',
      authorUserId: 'u',
      reason: 'Not spam',
      status: 'PENDING',
      createdAt: 3,
      takedownAt: 2,
    });
    state.auditLogs.push(
      {
        id: 'audit_1',
        actorUserId: 'admin_1',
        action: 'TICKET_REPLY',
        targetType: 'ticket',
        targetId: 'tk_1',
        metadata: { responseId: 'tr_1' },
        timestamp: 2,
        prevHash: '0',
        hash: 'h1',
      },
      {
        id: 'audit_2',
        actorUserId: 'admin_1',
        action: 'CONTENT_TAKEDOWN',
        targetType: 'community_post',
        targetId: 'post_1',
        timestamp: 2,
        prevHash: 'h1',
        hash: 'h2',
      },
      {
        id: 'audit_3',
        actorUserId: 'u',
        action: 'APPEAL_SUBMIT',
        targetType: 'appeal',
        targetId: 'apl_1',
        timestamp: 3,
        prevHash: 'h2',
        hash: 'h3',
      },
    );
    expect(validateSnapshot(state).schemaVersion).toBe(14);
    migrateStateToV15(state);
    state.schemaVersion = 15;
    const service = createAccountDeletion(state, () => {});
    service.request('u', true, 1);
    const pending = validateSnapshot(state);
    expect(pending.schemaVersion).toBe(15);
    expect(pending.users[0]?.deletion?.assetSnapshot).toEqual({
      purchasedCoins: 3, giftedCoins: 2, diamonds: 0, revision: state.users[0].deletion!.assetSnapshot.revision,
    });
    expect(pending.tickets[0]?.attachments).toHaveLength(1);
    expect(pending.systemNotifications).toHaveLength(1);
    expect(pending.moderationReports[0]?.attachments).toHaveLength(1);
    expect(pending.moderationAppeals).toHaveLength(1);
    expect(pending.communityPosts[0]?.moderation?.reasonCode).toBe('SPAM');
    expect(pending.auditLogs.find(a => a.id === 'audit_1')?.targetType).toBe('ticket');
    expect(pending.auditLogs.find(a => a.id === 'audit_2')?.targetType).toBe('community_post');
    expect(pending.auditLogs.find(a => a.id === 'audit_3')?.targetType).toBe('appeal');

    service.executeDue(1 + COOLING_MS);
    const finalized = validateSnapshot(state);
    expect(finalized.schemaVersion).toBe(15);
    expect(finalized.users[0]?.deletion?.anonymizedAt).toBe(1 + COOLING_MS);
    expect(finalized.users[0]?.region).toBe('tr');

    const v13 = { ...defaultState(), schemaVersion: 13 };
    expect(validateSnapshot(v13).schemaVersion).toBe(13);

    const fullFixture = syntheticSnapshot();
    expect(validateSnapshot(fullFixture)).toEqual(fullFixture);
  });

  it('preserves legacy v11 without introducing runtime migrations or dropping newer optional collections', () => {
    const state = legacyState(12);
    const { homeBanners, communityPosts, relationships, socialNotifications, ...legacy } = state;
    legacy.schemaVersion = 11;
    expect(validateSnapshot(legacy)).toEqual({
      ...legacy, regionRequests: [], systemNotifications: [], moderationAppeals: [], homeBanners, communityPosts, relationships, socialNotifications,
    });
    expect(legacy.schemaVersion).toBe(11);
  });

  it('retains relationship identity and nullable current fields', () => {
    const state = defaultState();
    state.relationships = [{ actorId: 'a', userId: 'b', type: 'FOLLOW', createdAt: 1 }];
    state.communityPosts = [{ id: 'p', clientId: 'c', userId: 'a', content: 'test', gameId: null, timestamp: 1, imageMimes: [], likedBy: [], comments: [] }];
    expect(validateSnapshot(state).relationships).toEqual(state.relationships);
    expect(validateSnapshot(state).communityPosts[0].gameId).toBeNull();
    expect(() => validateSnapshot({ ...state, relationships: [...state.relationships, ...state.relationships] })).toThrow();
  });

  it('accepts an empty complete v14 snapshot without mutating it', () => {
    const state = defaultState();
    expect(validateSnapshot(state)).toEqual(state);
  });
  it('preserves optional Apple subject bindings in current snapshots', () => {
    const state = defaultState();
    state.users.push({ id: 'apple-fixture', username: 'Apple Fixture', email: 'apple@local.le3eb.invalid',
      passwordHash: '', role: 'USER', createdAt: 1, appleSubject: 'stable-apple-fixture' });
    expect(validateSnapshot(state).users[0].appleSubject).toBe('stable-apple-fixture');
  });

  it('strictly rejects unsupported versions, missing fields/collections, unknown fields and bad nested records', () => {
    const state = defaultState();
    for (const value of [
      { ...state, schemaVersion: 10 },
      { ...state, schemaVersion: 16 },
      { ...state, reviews: undefined },
      { ...state, unknownCollection: [] },
      // Unknown field on a user or wallet must be rejected rather than silently stripped.
      { ...state, users: [{ id: 'u1', username: 'A', email: 'a@example.invalid', passwordHash: 'h', role: 'USER', createdAt: 1, unexpectedField: true }] },
      { ...state, wallets: { u1: { userId: 'u1', balance: 10, lastUpdated: 1, extraBucket: 5 } } },
      // Missing required field in nested deletion or regionRequest object must fail strictly.
      { ...state, users: [{ id: 'u1', username: 'A', email: 'a@example.invalid', passwordHash: 'h', role: 'USER', createdAt: 1, deletion: { requestId: 'r1' } }] },
      { ...state, regionRequests: [{ id: 'rr1', userId: 'u1', from: 'ar' }] },
      { ...state, tickets: [{ id: 't', userId: 'u', subject: 's', body: 'b', status: 'OPEN', createdAt: 1, responses: [{ authorId: 'u', body: 123, createdAt: 1 }] }] },
      { ...state, tickets: [{ id: 't', userId: 'u', subject: 's', body: 'b', status: 'OPEN', createdAt: 1, attachments: [{ id: 'a', key: 'k', mime: 'image/gif' }], responses: [] }] },
      { ...state, systemNotifications: [{ id: 'sn', recipientId: 'u', kind: 'TICKET_REPLY', ticketId: 't', ticketSubject: 's', timestamp: 1, extra: true }] },
      { ...state, moderationAppeals: [{ id: 'apl', targetType: 'COMMUNITY_POST', targetId: 'p', postId: 'p', authorUserId: 'u', reason: 'r', status: 'PENDING', createdAt: 1, takedownAt: 1, extra: true }] },
      { ...state, moderationReports: [{ id: 'rep', reporterUserId: 'u', targetType: 'COMMUNITY_POST', targetId: 'p', reason: 'SPAM', status: 'PENDING', createdAt: 1, attachments: [{ id: 'a', key: 'k', mime: 'image/gif' }] }] },
    ]) expect(() => validateSnapshot(value)).toThrow();
  });

  it('rejects duplicate IDs and map keys inconsistent with embedded identity', () => {
    const state = defaultState();
    expect(() => validateSnapshot({ ...state, wallets: { wrong: { userId: 'u', balance: 0, lastUpdated: 1 } } })).toThrow();
    const row = { deviceId: 'd', reason: 'r', createdAt: 1, createdBy: 'u' };
    expect(() => validateSnapshot({ ...state, deviceBans: [row, row] })).toThrow();
  });
});
