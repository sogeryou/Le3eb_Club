import { describe, expect, it } from 'vitest';
import { defaultState } from '../../backend/state/jsonState.js';
import { validateSnapshot } from '../../scripts/pg-import.js';

describe('v11 PG import boundary', () => {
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
