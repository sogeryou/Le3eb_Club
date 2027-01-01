import { reviewedAdjust } from '../helpers/financeReview.js';
import { createHash, randomUUID } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local.js';
import { isolatedApp, type IsolatedApp } from '../helpers/isolatedApp.js';

// Uploaded files follow the configured data directory. Files written before that, next to the
// code, stay where they are and can still be read.
describe.sequential('upload folders follow the data directory', () => {
  let app: IsolatedApp;
  let buyer = '', player = '';
  const moved = mkdtempSync(path.join(tmpdir(), 'le3eb-data-dir-'));
  const screenshot = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jM4sAAAAASUVORK5CYII=', 'base64');
  const call = async (method: string, url: string, token?: string, data?: object) => {
    const response = await fetch(app.origin + url, { method, headers: { 'Content-Type': 'application/json', 'Idempotency-Key': randomUUID(),
      ...(token ? { Authorization: 'Bearer ' + token } : {}) }, ...(data ? { body: JSON.stringify(data) } : {}) });
    return { status: response.status, body: await response.json().catch(() => null) };
  };
  const login = async (name: string) => (await call('POST', '/api/auth/login', undefined, { email: name + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD })).body.token as string;
  const bytes = async (url: string, token: string) => {
    const response = await fetch(app.origin + url, { headers: { Authorization: 'Bearer ' + token } });
    return { status: response.status, body: Buffer.from(await response.arrayBuffer()) };
  };
  /** An order with a completion screenshot; returns the order's path. */
  const orderWithProof = async () => {
    const order = await call('POST', '/api/orders', buyer, { companionId: 'local_cp_pubg', quantity: 1, requestId: randomUUID() });
    expect(order.status, JSON.stringify(order.body)).toBeLessThan(300);
    const base = '/api/orders/' + order.body.id;
    expect((await call('POST', base + '/accept', player)).status).toBe(200);
    expect((await call('POST', base + '/start', player)).status).toBe(200);
    expect((await call('POST', base + '/start', buyer)).status).toBe(200);
    const submitted = await fetch(app.origin + base + '/submit-completion', { method: 'POST',
      headers: { Authorization: 'Bearer ' + player, 'Content-Type': 'image/png' }, body: screenshot });
    expect(submitted.status).toBe(200);
    return { base, proofId: (await submitted.json()).completionProof.id as string };
  };
  const postWithImage = async () => {
    const form = new FormData();
    form.set('metadata', JSON.stringify({ clientId: randomUUID(), content: 'Upload folder check', gameId: 'pubg' }));
    form.append('images', new Blob([screenshot], { type: 'image/png' }), 'shot.png');
    const response = await fetch(app.origin + '/api/community/posts', { method: 'POST', headers: { Authorization: 'Bearer ' + buyer }, body: form });
    expect(response.status).toBe(201);
    return (await response.json()).id as string;
  };
  /** Every file under a folder with its size, time and content hash: proof that nothing was touched. */
  const listing = (folder: string): string[] => !existsSync(folder) ? [] : readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile()).map(entry => {
      const file = path.join(entry.parentPath, entry.name);
      const stat = statSync(file);
      return [path.relative(folder, file), stat.size, stat.mtimeMs, createHash('sha256').update(readFileSync(file)).digest('hex')].join(' ');
    }).sort();

  beforeAll(async () => {
    app = await isolatedApp({ secondReviewer: true });
    [buyer, player] = [await login('buyer1'), await login('pubg')];
    const funded = await reviewedAdjust(app.origin, await login('admin'), 'local_buyer_1', { coinDelta: 100, reason: 'Upload folder test' });
    expect(funded.status).toBe(200);
  }, 60000);
  afterAll(async () => { await app?.stop(); rmSync(moved, { recursive: true, force: true }); });

  it('keeps earlier files readable and untouched after the data directory moves, and writes new ones there', async () => {
    const earlier = path.join(app.root, 'backend/data');
    const first = await orderWithProof();
    const firstPost = await postWithImage();
    expect(existsSync(path.join(earlier, 'order-proofs', first.proofId))).toBe(true);
    expect(existsSync(path.join(earlier, 'community', firstPost, '0'))).toBe(true);
    // Settle the first order, so a second one can be placed with the same companion later.
    expect((await call('POST', first.base + '/complete', buyer, { proofId: first.proofId })).status).toBe(200);
    const before = [...listing(path.join(earlier, 'order-proofs')), ...listing(path.join(earlier, 'community'))];
    expect(before.length).toBeGreaterThanOrEqual(2);

    // The data directory moves: the stored state goes along, the uploaded files stay behind.
    await app.restart({ STORAGE_DATA_DIR: moved }, () => {
      mkdirSync(moved, { recursive: true });
      cpSync(path.join(earlier, 'storage.json'), path.join(moved, 'storage.json'));
    });

    const oldProof = await bytes(first.base + '/completion-proof', buyer);
    expect(oldProof.status).toBe(200);
    expect(oldProof.body).toEqual(screenshot);
    const oldImage = await bytes(`/api/community/posts/${firstPost}/images/0`, buyer);
    expect(oldImage.status).toBe(200);
    expect(oldImage.body).toEqual(screenshot);

    const second = await orderWithProof();
    const secondPost = await postWithImage();
    expect(existsSync(path.join(moved, 'order-proofs', second.proofId))).toBe(true);
    expect(existsSync(path.join(earlier, 'order-proofs', second.proofId))).toBe(false);
    expect(existsSync(path.join(moved, 'community', secondPost, '0'))).toBe(true);
    expect(existsSync(path.join(earlier, 'community', secondPost))).toBe(false);
    expect((await bytes(second.base + '/completion-proof', buyer)).body).toEqual(screenshot);
    expect((await bytes(`/api/community/posts/${secondPost}/images/0`, buyer)).body).toEqual(screenshot);

    // The earlier files were neither moved, changed nor removed.
    expect([...listing(path.join(earlier, 'order-proofs')), ...listing(path.join(earlier, 'community'))]).toEqual(before);
    expect((await bytes(`/api/orders/${randomUUID()}/completion-proof`, buyer)).status).toBeGreaterThanOrEqual(400);
  }, 60000);
});
