import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaultState } from '../backend/state/jsonState.js';
import { migrateCompanionProfilesToV17 } from '../backend/domain/companionProfile.js';
import { ROLE_TEMPLATES } from '../backend/domain/types.js';
import { hashPassword } from '../backend/auth/password.js';
import { countryRegion } from '../backend/domain/regions.js';
import { GAME_CATALOG } from '../shared/games.js';

export const LOCAL_SEED_PASSWORD = 'Local-Only-Le3eb-2026!';
export const LOCAL_SEED_ACCOUNTS = [
  { id: 'local_admin', email: 'admin@local.le3eb.invalid', username: '[LOCAL] Admin', role: 'ADMIN', country: 'SA' },
  { id: 'local_buyer_1', email: 'buyer1@local.le3eb.invalid', username: '[LOCAL] Buyer 1', role: 'USER', country: 'SA' },
  { id: 'local_buyer_2', email: 'buyer2@local.le3eb.invalid', username: '[LOCAL] Buyer 2', role: 'USER', country: 'SA' },
  { id: 'local_player_pubg', email: 'pubg@local.le3eb.invalid', username: '[LOCAL] PUBG Player', role: 'PLAYER', country: 'SA' },
  { id: 'local_player_fc', email: 'fc@local.le3eb.invalid', username: '[LOCAL] FC Player', role: 'PLAYER', country: 'SA' },
  { id: 'local_player_ff', email: 'freefire@local.le3eb.invalid', username: '[LOCAL] Free Fire Player', role: 'PLAYER', country: 'SA' },
  // Least-privileged admin, so permission checks can be exercised locally.
  { id: 'local_content_admin', email: 'content-admin@local.le3eb.invalid', username: '[LOCAL] Content Admin', role: 'ADMIN', country: 'SA', adminRoleTemplate: 'CONTENT_ADMIN' },
] as const;

/** Explicit local CLI only; atomically creates a new file and never overwrites any data. */
export async function seedLocal(target: string, env: NodeJS.ProcessEnv, confirmed: boolean) {
  if (!confirmed || env.LE3EB_LOCAL_SEED !== '1' || !['development', 'test'].includes(env.NODE_ENV ?? '') ||
      env.DATABASE_URL || env.REDIS_URL || env.S3_BUCKET) {
    throw new Error('Local seed refused: use explicit development/test mode, LE3EB_LOCAL_SEED=1 and --confirm-local; no external data services.');
  }
  const state = Object.assign(defaultState(), { localSeedOnly: true });
  const passwordHash = await hashPassword(LOCAL_SEED_PASSWORD);
  const now = Date.now();
  state.users = LOCAL_SEED_ACCOUNTS.map(account => {
    const region = countryRegion(account.country) ?? 'en';
    if (account.role !== 'ADMIN') return { ...account, passwordHash, createdAt: now, region };
    const adminRoleTemplate = 'adminRoleTemplate' in account ? account.adminRoleTemplate : 'SUPER_ADMIN' as const;
    return { ...account, passwordHash, createdAt: now, region, adminRoleTemplate, permissions: [...ROLE_TEMPLATES[adminRoleTemplate]] };
  });
  for (const account of state.users) {
    state.wallets[account.id] = { userId: account.id, balance: 0, lastUpdated: now };
    state.diamondWallets[account.id] = { userId: account.id, balance: 0, lastUpdated: now };
  }
  state.companions = ['pubg', 'fc', 'freefire'].map((id, index) => {
    const owner = state.users[index + 3];
    const region = owner.region ?? 'en';
    return {
      id: `local_cp_${id}`, userId: owner.id,
      region, serviceLanguage: region,
      gameName: GAME_CATALOG.find(game => game.id === id)!.name,
      intro: '[LOCAL DEVELOPMENT DATA] Not a live companion listing.',
      hourlyRate: 7, status: 'APPROVED', availability: 'ONLINE', createdAt: now, updatedAt: now,
    };
  });
  migrateCompanionProfilesToV17(state);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, JSON.stringify(state, null, 2), { flag: 'wx', mode: 0o600 });
}

const invoked = process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
if (invoked) {
  const args = process.argv.slice(2);
  const outputIndex = args.indexOf('--output');
  const target = outputIndex >= 0 ? path.resolve(args[outputIndex + 1] ?? '') :
    fileURLToPath(new URL('../backend/data/storage.json', import.meta.url));
  seedLocal(target, process.env, args.includes('--confirm-local')).then(() => {
    console.log('Local-only seed created. Six labeled accounts, three approved companions, zero balances. Never deploy this file.');
  }).catch(error => {
    console.error(error instanceof Error ? error.message : 'Local seed failed');
    process.exitCode = 1;
  });
}
