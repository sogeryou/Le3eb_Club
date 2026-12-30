import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { seedLocal } from '../../scripts/seed-local.js';
import { isolatedApp } from './isolatedApp.js';

export async function adminGrantApp(client = false) {
  const folder = mkdtempSync(path.join(tmpdir(), 'le3eb-grant-'));
  const file = path.join(folder, 'storage.json');
  try {
    await seedLocal(file, { NODE_ENV: 'test', LE3EB_LOCAL_SEED: '1' }, true);
    const state = JSON.parse(readFileSync(file, 'utf8'));
    const buyer = state.users.find((user: { id: string }) => user.id === 'local_buyer_1');
    buyer.emailVerifiedAt = Date.now();
    for (const name of ['finance', 'risk', 'content', 'passwordless', 'closing', 'member', 'owner']) {
      state.users.push({ ...buyer, id: name, email: name + '@local.le3eb.invalid', username: name,
        ...(name === 'owner' && { accountStatus: 'FROZEN' }),
        ...(name === 'passwordless' && { passwordHash: '' }),
        ...(name === 'closing' && { deletionReview: { phase: 'REQUEST', createdAt: Date.now() } }) });
    }
    const now = Date.now();
    state.agencies = [{ id: 'legacy', publicId: '111114', ownerId: 'owner', status: 'ACTIVE',
      region: buyer.region, profile: { name: 'Legacy club', intro: '' }, createdAt: now, version: 1 }];
    state.agencyMemberships = ['owner', 'member'].map(userId => ({
      id: 'membership-' + userId, agencyId: 'legacy', userId, joinedAt: now,
    }));
    writeFileSync(file, JSON.stringify(state));
    return await isolatedApp({ seeded: false, restoreFrom: file, client, startupTimeoutMs: 60000 });
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}
