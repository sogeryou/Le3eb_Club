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
  const clean = Object.fromEntries(Object.entries(snapshot).filter(([, value]) => value !== undefined));
  vi.spyOn(fs, 'existsSync').mockReturnValue(true);
  vi.spyOn(fs, 'readFileSync').mockReturnValue(JSON.stringify(clean));
  const write = vi.spyOn(fs, 'writeFileSync').mockImplementation(() => {
    throw new Error('unexpected replacement write');
  });

  expect(() => loadState()).toThrow(new RegExp('storage\\.json.*' + field));
  expect(write).not.toHaveBeenCalled();
});

it('upgrades a v12 snapshot through v13 initialization to v14 without dropping legacy data', () => {
  const legacyWallet = { userId: 'legacy', balance: 42, lastUpdated: 10 };
  const admin = {
    id: 'admin_1',
    username: 'ops_admin',
    email: 'admin@example.invalid',
    passwordHash: 'salt:digest',
    role: 'ADMIN',
    adminRoleTemplate: 'SUPER_ADMIN',
    permissions: ['BANNER_MANAGE'],
    createdAt: 10,
  };
  const { regionRequests: _omit, ...v12Base } = defaultState();
  vi.spyOn(fs, 'existsSync').mockReturnValue(true);
  vi.spyOn(fs, 'readFileSync').mockReturnValue(JSON.stringify({
    ...v12Base,
    schemaVersion: 12,
    users: [admin],
    wallets: { legacy: legacyWallet },
  }));
  const write = vi.spyOn(fs, 'writeFileSync').mockImplementation(() => {});
  vi.spyOn(fs, 'renameSync').mockImplementation(() => {});

  const loaded = loadState();
  expect(loaded).toMatchObject({
    schemaVersion: STORAGE_SCHEMA_VERSION,
    regionRequests: [],
    wallets: { legacy: legacyWallet },
  });
  expect(loaded.users[0]?.permissions).toContain('REGION_REVIEW');
  expect(write).toHaveBeenCalledOnce();
});

it('upgrades a v13 snapshot to v14 while preserving region and bucket state', () => {
  const wallet = { userId: 'v13_user', balance: 50, giftedBalance: 20, lastUpdated: 10 };
  vi.spyOn(fs, 'existsSync').mockReturnValue(true);
  vi.spyOn(fs, 'readFileSync').mockReturnValue(JSON.stringify({
    ...defaultState(), schemaVersion: 13, wallets: { v13_user: wallet },
  }));
  const write = vi.spyOn(fs, 'writeFileSync').mockImplementation(() => {});
  vi.spyOn(fs, 'renameSync').mockImplementation(() => {});

  expect(loadState()).toMatchObject({ schemaVersion: STORAGE_SCHEMA_VERSION, wallets: { v13_user: wallet } });
  expect(write).toHaveBeenCalledOnce();
});
