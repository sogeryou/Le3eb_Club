import { describe, expect, it } from 'vitest';
import { defaultState } from '../../backend/state/jsonState.js';
import { validateSnapshot } from '../../scripts/pg-import.js';
import { createAccountDeletion, COOLING_MS } from '../../backend/domain/accountDeletion.js';

const legacyV12 = () => ({ ...defaultState(), schemaVersion: 12 });

describe('v11/v12 PG import boundary (pre-#47 fail-closed gate)', () => {
  it('explicitly rejects v13 and v14 snapshots including finalized deletion data until #47 integration', () => {
    const state = defaultState();
    state.users.push({ id: 'u', username: 'Name', email: 'a@example.invalid', passwordHash: 'hash', role: 'USER', createdAt: 1 });
    state.wallets.u = { userId: 'u', balance: 5, lastUpdated: 1 };
    const service = createAccountDeletion(state, () => {});
    service.request('u', true, 1);
    expect(() => validateSnapshot(state)).toThrow(/schemaVersion 14.*#47/);
    service.executeDue(1 + COOLING_MS);
    expect(() => validateSnapshot(state)).toThrow(/schemaVersion 14.*#47/);
    expect(() => validateSnapshot({ ...legacyV12(), schemaVersion: 13 })).toThrow(/schemaVersion 13.*#47/);
    // Even if mis-stamped v12, unknown v13/v14 deletion or bucket fields must be rejected strictly.
    expect(() => validateSnapshot({ ...state, schemaVersion: 12 })).toThrow(/Invalid schema v11\/v12 snapshot/);
    expect(() => validateSnapshot({
      ...legacyV12(),
      wallets: { u: { userId: 'u', balance: 5, giftedBalance: 2, lastUpdated: 1 } },
    })).toThrow(/Invalid schema v11\/v12 snapshot/);
  });
  it('preserves legacy v11 without introducing runtime migrations or dropping newer optional collections', () => {
    const state = legacyV12();
    const { homeBanners, communityPosts, relationships, socialNotifications, ...legacy } = state;
    legacy.schemaVersion = 11;
    expect(validateSnapshot(legacy)).toEqual({ ...legacy, homeBanners, communityPosts, relationships, socialNotifications });
    expect(legacy.schemaVersion).toBe(11);
  });
  it('retains relationship identity and nullable current fields on legacy v12 snapshots', () => {
    const state = legacyV12();
    state.relationships = [{ actorId: 'a', userId: 'b', type: 'FOLLOW', createdAt: 1 }];
    state.communityPosts = [{ id: 'p', clientId: 'c', userId: 'a', content: 'test', gameId: null, timestamp: 1, imageMimes: [], likedBy: [], comments: [] }];
    expect(validateSnapshot(state).relationships).toEqual(state.relationships);
    expect(validateSnapshot(state).communityPosts[0].gameId).toBeNull();
    expect(() => validateSnapshot({ ...state, relationships: [...state.relationships, ...state.relationships] })).toThrow();
  });
  it('accepts an empty complete legacy v12 snapshot without mutating it', () => {
    const state = legacyV12();
    expect(validateSnapshot(state)).toEqual(state);
  });
  it('rejects unsupported versions, missing collections, unknown fields and bad nested records', () => {
    const state = legacyV12();
    for (const value of [
      { ...state, schemaVersion: 10 },
      { ...state, schemaVersion: 13 },
      { ...state, schemaVersion: 14 },
      { ...state, reviews: undefined },
      { ...state, unknownCollection: [] },
      { ...state, tickets: [{ id: 't', userId: 'u', subject: 's', body: 'b', status: 'OPEN', createdAt: 1, responses: [{ authorId: 'u', body: 123, createdAt: 1 }] }] },
    ]) expect(() => validateSnapshot(value)).toThrow();
  });
  it('rejects duplicate IDs and map keys inconsistent with embedded identity', () => {
    const state = legacyV12();
    expect(() => validateSnapshot({ ...state, wallets: { wrong: { userId: 'u', balance: 0, lastUpdated: 1 } } })).toThrow();
    const row = { deviceId: 'd', reason: 'r', createdAt: 1, createdBy: 'u' };
    expect(() => validateSnapshot({ ...state, deviceBans: [row, row] })).toThrow();
  });
});
