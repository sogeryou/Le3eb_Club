import { describe, expect, it } from 'vitest';
import { defaultState } from '../../backend/state/jsonState.js';
import { validateSnapshot } from '../../scripts/pg-import.js';
import { createAccountDeletion, COOLING_MS } from '../../backend/domain/accountDeletion.js';

describe('v11/v12 PG import boundary', () => {
  it('retains lifecycle, session epoch, redaction markers and forfeiture in v13 snapshots', () => {
    const state = defaultState();
    state.users.push({ id: 'u', username: 'Name', email: 'a@example.invalid', passwordHash: 'hash', role: 'USER', createdAt: 1 });
    state.wallets.u = { userId: 'u', balance: 5, lastUpdated: 1 };
    state.conversations.push({ id: 'c', participants: ['u', 'peer'], createdAt: 1, readThrough: {}, messages: [
      { sequence: 1, senderId: 'u', content: 'private', createdAt: 1 },
    ] });
    const service = createAccountDeletion(state, () => {});
    service.request('u', true, 1);
    expect(validateSnapshot(state)).toEqual(state);
    service.executeDue(1 + COOLING_MS);
    expect(validateSnapshot(state)).toEqual(state);
    expect(validateSnapshot(state).conversations[0].messages[0].content).toBe('');
  });
  it('preserves legacy v11 without introducing runtime migrations or dropping newer optional collections', () => {
    const state = defaultState();
    const { homeBanners, communityPosts, relationships, socialNotifications, ...legacy } = state;
    legacy.schemaVersion = 11;
    expect(validateSnapshot(legacy)).toEqual({ ...legacy, homeBanners, communityPosts, relationships, socialNotifications });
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
  it('accepts an empty complete snapshot without mutating it', () => {
    const state = defaultState();
    expect(validateSnapshot(state)).toEqual(state);
  });
  it('rejects versions, missing collections, unknown fields and bad nested records', () => {
    const state = defaultState();
    for (const value of [
      { ...state, schemaVersion: 10 },
      { ...state, reviews: undefined },
      { ...state, unknownCollection: [] },
      { ...state, tickets: [{ id: 't', userId: 'u', subject: 's', body: 'b', status: 'OPEN', createdAt: 1, responses: [{ authorId: 'u', body: 123, createdAt: 1 }] }] },
    ]) expect(() => validateSnapshot(value)).toThrow();
  });
  it('rejects duplicate IDs and map keys inconsistent with embedded identity', () => {
    const state = defaultState();
    expect(() => validateSnapshot({ ...state, wallets: { wrong: { userId: 'u', balance: 0, lastUpdated: 1 } } })).toThrow();
    const row = { deviceId: 'd', reason: 'r', createdAt: 1, createdBy: 'u' };
    expect(() => validateSnapshot({ ...state, deviceBans: [row, row] })).toThrow();
  });
});
