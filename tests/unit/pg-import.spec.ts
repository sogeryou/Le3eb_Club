import { describe, expect, it } from 'vitest';
import { defaultState } from '../../backend/state/jsonState.js';
import { validateSnapshot } from '../../scripts/pg-import.js';
import { syntheticSnapshot } from '../../scripts/pg-fixture.js';
import { createAccountDeletion, COOLING_MS } from '../../backend/domain/accountDeletion.js';

function legacyState(version: 11 | 12 | 13 = 12) {
  const { regionRequests: _regions, systemNotifications: _systemNotifications, ...state } = defaultState();
  return { ...state, schemaVersion: version };
}

describe('v11-v14 strict PG import boundary', () => {
  it('validates v13 and v14 snapshots including regions, coin buckets, account deletion, tickets, and system notifications without mutating schemaVersion', () => {
    const state = defaultState();
    state.users.push({
      id: 'u', username: 'Name', email: 'a@example.invalid', passwordHash: 'hash', role: 'USER',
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
    state.auditLogs.push({
      id: 'audit_1',
      actorUserId: 'admin_1',
      action: 'TICKET_REPLY',
      targetType: 'ticket',
      targetId: 'tk_1',
      metadata: { responseId: 'tr_1' },
      timestamp: 2,
      prevHash: '0',
      hash: 'h1',
    });
    const service = createAccountDeletion(state, () => {});
    service.request('u', true, 1);
    const pending = validateSnapshot(state);
    expect(pending.schemaVersion).toBe(14);
    expect(pending.users[0]?.deletion?.assetSnapshot).toEqual({
      purchasedCoins: 3, giftedCoins: 2, diamonds: 0, revision: state.users[0].deletion!.assetSnapshot.revision,
    });
    expect(pending.tickets[0]?.attachments).toHaveLength(1);
    expect(pending.systemNotifications).toHaveLength(1);
    expect(pending.auditLogs.find(a => a.id === 'audit_1')?.targetType).toBe('ticket');

    service.executeDue(1 + COOLING_MS);
    const finalized = validateSnapshot(state);
    expect(finalized.schemaVersion).toBe(14);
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
      ...legacy, regionRequests: [], systemNotifications: [], homeBanners, communityPosts, relationships, socialNotifications,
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

  it('strictly rejects unsupported versions, missing fields/collections, unknown fields and bad nested records', () => {
    const state = defaultState();
    for (const value of [
      { ...state, schemaVersion: 10 },
      { ...state, schemaVersion: 15 },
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
    ]) expect(() => validateSnapshot(value)).toThrow();
  });

  it('rejects duplicate IDs and map keys inconsistent with embedded identity', () => {
    const state = defaultState();
    expect(() => validateSnapshot({ ...state, wallets: { wrong: { userId: 'u', balance: 0, lastUpdated: 1 } } })).toThrow();
    const row = { deviceId: 'd', reason: 'r', createdAt: 1, createdBy: 'u' };
    expect(() => validateSnapshot({ ...state, deviceBans: [row, row] })).toThrow();
  });
});
