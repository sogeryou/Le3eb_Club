import fs from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { defaultState, loadState } from '../../backend/state/jsonState.js';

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
  ['empty snapshot', {}, 'schemaVersion'],
  ['missing wallet records', { ...defaultState(), wallets: undefined }, 'wallets'],
  ['invalid wallet records', { ...defaultState(), wallets: null }, 'wallets'],
  ['invalid order records', { ...defaultState(), orders: { oldOrder: {} } }, 'orders'],
  ['future schema', { ...defaultState(), schemaVersion: 999 }, 'schemaVersion'],
])('refuses to rewrite a structurally invalid snapshot (%s)', (_name, snapshot, field) => {
  const clean = Object.fromEntries(Object.entries(snapshot).filter(([, value]) => value !== undefined));
  vi.spyOn(fs, 'existsSync').mockReturnValue(true);
  vi.spyOn(fs, 'readFileSync').mockReturnValue(JSON.stringify(clean));
  const write = vi.spyOn(fs, 'writeFileSync').mockImplementation(() => {
    throw new Error('unexpected replacement write');
  });

  expect(() => loadState()).toThrow(new RegExp('storage\\.json.*' + field));
  expect(write).not.toHaveBeenCalled();
});

it.each([1, 12, 13])('fails closed on pre-v14 storage.json (v%i) before #47 integration without modifying the file', version => {
  const legacyWallet = { userId: 'legacy', balance: 42, lastUpdated: 10 };
  vi.spyOn(fs, 'existsSync').mockReturnValue(true);
  vi.spyOn(fs, 'readFileSync').mockReturnValue(JSON.stringify({
    ...defaultState(), schemaVersion: version, wallets: { legacy: legacyWallet },
  }));
  const write = vi.spyOn(fs, 'writeFileSync').mockImplementation(() => {
    throw new Error('unexpected replacement write');
  });

  expect(() => loadState()).toThrow(/#47 v13 region\/bucket migration/);
  expect(write).not.toHaveBeenCalled();
});

it('loads an isolated v14 snapshot cleanly', () => {
  const wallet = { userId: 'v14_user', balance: 42, lastUpdated: 10 };
  vi.spyOn(fs, 'existsSync').mockReturnValue(true);
  vi.spyOn(fs, 'readFileSync').mockReturnValue(JSON.stringify({
    ...defaultState(), schemaVersion: 14, wallets: { v14_user: wallet },
  }));
  const write = vi.spyOn(fs, 'writeFileSync').mockImplementation(() => {});
  vi.spyOn(fs, 'renameSync').mockImplementation(() => {});

  expect(loadState()).toMatchObject({ schemaVersion: 14, wallets: { v14_user: wallet } });
  expect(write).toHaveBeenCalledOnce();
});
