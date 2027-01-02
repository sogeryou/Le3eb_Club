import { execFileSync } from 'node:child_process';
import { cpSync } from 'node:fs';
import path from 'node:path';
import { expect } from 'vitest';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local.js';
import { isolatedApp } from './isolatedApp.js';

export async function checkCutover(baseline: string, redis?: string) {
  if (redis && new URL(redis).hostname !== '127.0.0.1') throw Error('Expected loopback Redis');
  const copyServer = (source: string, root: string) => {
    for (const dir of ['backend', 'shared']) {
      cpSync(path.join(source, dir), path.join(root, dir), {
        recursive: true, filter: file => !file.startsWith(path.join(source, 'backend/data')),
      });
    }
  };
  const app = await isolatedApp({ beforeFirstStart: root => copyServer(baseline, root) });
  try {
    if (redis) await app.restart({ REDIS_URL: redis });
    const post = async (route: string, web: boolean, refresh?: string, access?: string) => {
      const response = await fetch(app.origin + '/api/auth/' + route, {
        method: 'POST', headers: { 'Content-Type': 'application/json',
          ...(web && { Origin: app.origin, ...(refresh && { Cookie: refresh }) }),
          ...(access && { Authorization: 'Bearer ' + access }) },
        body: JSON.stringify(route === 'login' ? { email: 'buyer1@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD }
          : web ? {} : { refreshToken: refresh }),
      });
      const data = await response.json();
      return { web, status: response.status, token: data.token, legacy: data.legacyToken,
        refresh: web ? response.headers.get('set-cookie')?.split(';')[0] : data.refreshToken };
    };
    type Pair = Awaited<ReturnType<typeof post>>;
    const session = async (token: string) => (await fetch(app.origin + '/api/auth/session', {
      headers: { Authorization: 'Bearer ' + token },
    })).status;
    const login = async () => Promise.all([true, false].map(async web => {
      const pair = await post('login', web);
      expect(pair.status).toBe(200);
      expect(pair.refresh).toBeTruthy();
      expect(await session(pair.token)).toBe(200);
      expect(await session(pair.legacy)).toBe(200);
      return pair;
    }));
    const renew = (p: Pair) => post('refresh', p.web, p.refresh);
    const refused = async (pairs: Pair[]) => {
      for (const p of pairs) {
        expect(await session(p.token)).toBe(401);
        if (p.legacy) expect(await session(p.legacy)).toBe(401);
        expect((await renew(p)).status).toBe(401);
      }
    };
    const epoch = () => app.state().users.find((user: { id: string }) => user.id === 'local_buyer_1').tokenEpoch ?? 0;
    const initial = epoch();
    const old = await login();
    const oldEnded = await login();
    for (const p of oldEnded) expect((await post('logout', p.web, p.refresh, p.token)).status).toBe(200);
    await app.restart({}, () => copyServer(process.cwd(), app.root));
    expect(epoch()).toBe(initial + 1);
    await refused([...old, ...oldEnded]);
    const current = await login();
    const ended = await login();
    for (const p of ended) expect((await post('logout', p.web, p.refresh, p.token)).status).toBe(200);
    await app.restart();
    expect(epoch()).toBe(initial + 1);
    await refused(ended);
    const rotated: Pair[] = [];
    for (const p of current) {
      expect(await session(p.token)).toBe(200);
      expect(await session(p.legacy)).toBe(200);
      const results = await Promise.all([renew(p), renew(p)]);
      expect(results.map(r => r.status).sort()).toEqual([200, 401]);
      rotated.push(results.find(r => r.status === 200)!);
    }
    await app.restart({}, () => {
      const rollback = () => execFileSync(process.execPath, ['--import', 'tsx', 'backend/auth/rollbackSessions.ts', '--confirm-offline'], {
        cwd: app.root, env: { PATH: process.env.PATH, NODE_ENV: 'test', STORAGE_DATA_DIR: path.join(app.root, 'backend/data') },
      });
      rollback();
      rollback(); // repeated preparation must not increment again
      copyServer(baseline, app.root);
    });
    expect(epoch()).toBe(initial + 2);
    await refused([...old, ...oldEnded, ...current, ...ended, ...rotated]);
    const afterRollback = await login();
    await app.restart();
    for (const p of afterRollback) expect(await session(p.token)).toBe(200);
    await app.restart({}, () => copyServer(process.cwd(), app.root));
    expect(epoch()).toBe(initial + 3);
    await refused([...afterRollback, ...rotated]);
    await login();
  } finally { await app.stop(); }
}
