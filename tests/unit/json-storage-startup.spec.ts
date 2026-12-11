import fs from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { defaultState, loadState, STORAGE_SCHEMA_VERSION } from '../../backend/state/jsonState.js';

afterEach(() => vi.restoreAllMocks());

it.each(['{"wallets":', 'null', '[]'])('refuses to load an invalid existing storage file (%s)', raw => {
  vi.spyOn(fs, 'existsSync').mockReturnValue(true);
  vi.spyOn(fs, 'readFileSync').mockReturnValue(raw);
  const write = vi.spyOn(fs, 'writeFileSync').mockImplementation(() => {
    throw new Error('unexpected replacement write');
  });

  expect(() => loadState()).toThrow(/storage\.json/);
  expect(write).not.toHaveBeenCalled();
});

it('refuses to continue when an existing storage file cannot be read', () => {
  vi.spyOn(fs, 'existsSync').mockReturnValue(true);
  vi.spyOn(fs, 'readFileSync').mockImplementation(() => {
    throw Object.assign(new Error('unreadable file'), { code: 'EACCES' });
  });
  const write = vi.spyOn(fs, 'writeFileSync').mockImplementation(() => {
    throw new Error('unexpected replacement write');
  });

  expect(() => loadState()).toThrow(/storage\.json.*EACCES/);
  expect(write).not.toHaveBeenCalled();
});

it.each([
  ['empty snapshot', {}, 'collections'],
  ['missing wallet records', { schemaVersion: STORAGE_SCHEMA_VERSION }, 'wallets'],
  ['invalid wallet records', { ...defaultState(), wallets: null }, 'wallets'],
  ['invalid order records', { ...defaultState(), orders: { oldOrder: {} } }, 'orders'],
  ['future schema', { ...defaultState(), schemaVersion: 999 }, 'schemaVersion'],
])('refuses to rewrite a structurally invalid snapshot (%s)', (_name, snapshot, field) => {
  vi.spyOn(fs, 'existsSync').mockReturnValue(true);
  vi.spyOn(fs, 'readFileSync').mockReturnValue(JSON.stringify(snapshot));
  const write = vi.spyOn(fs, 'writeFileSync').mockImplementation(() => {
    throw new Error('unexpected replacement write');
  });

  expect(() => loadState()).toThrow(new RegExp('storage\\.json.*' + field));
  expect(write).not.toHaveBeenCalled();
});

it('still migrates a legacy snapshot that predates optional collections', () => {
  const legacyWallet = { userId: 'legacy', balance: 42, lastUpdated: 10 };
  vi.spyOn(fs, 'existsSync').mockReturnValue(true);
  vi.spyOn(fs, 'readFileSync').mockReturnValue(JSON.stringify({
    schemaVersion: 1, users: [], wallets: { legacy: legacyWallet },
  }));
  const write = vi.spyOn(fs, 'writeFileSync').mockImplementation(() => {});
  vi.spyOn(fs, 'renameSync').mockImplementation(() => {});

  expect(loadState()).toMatchObject({ schemaVersion: STORAGE_SCHEMA_VERSION, wallets: { legacy: legacyWallet } });
  expect(write).toHaveBeenCalledOnce();
});
