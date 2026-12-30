import { existsSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { FINANCIAL_MS, PROFILE_MS, SECURITY_MS } from '../../backend/domain/accountRetention.js';

// The text lives in shared/ once the app shares it with the web client; until then in the web client.
const file = ['shared/accountDeletionCopy.ts', 'client/components/accountDeletionCopy.ts'].find(existsSync)!;
const records = readFileSync(file, 'utf8').split('\n').filter(line => line.trim().startsWith('records:'));
const DAY = 86_400_000;

it('promises the same three periods in English, Arabic and Turkish, and the purge uses them', () => {
  expect(records).toHaveLength(3);
  const [en, ar, tr] = records;
  expect(en).toMatch(/within 30 days.*retained for 1 year.*5 years/);
  expect(ar).toMatch(/30 يوماً.*لمدة سنة.*5 سنوات/);
  expect(tr).toMatch(/30 gün.*1 yıl.*5 yıl/);
  expect(PROFILE_MS).toBe(30 * DAY);
  expect(Math.floor(SECURITY_MS / DAY / 365)).toBe(1);
  expect(Math.floor(FINANCIAL_MS / DAY / 365)).toBe(5);
});
