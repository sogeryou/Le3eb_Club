import fs from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { loadState } from '../../backend/state/jsonState.js';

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
