import { afterAll, beforeAll, expect, it } from 'vitest';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local.js';
import { isolatedApp } from '../helpers/isolatedApp.js';

let app: Awaited<ReturnType<typeof isolatedApp>>;
let admin: string;
let buyer: string;
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jM4sAAAAASUVORK5CYII=', 'base64');

beforeAll(async () => {
  app = await isolatedApp();
  const login = async (name: string) => {
    const response = await fetch(app.origin + '/api/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: name + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD }),
    });
    expect(response.ok).toBe(true);
    return (await response.json()).token as string;
  };
  [admin, buyer] = await Promise.all([login('admin'), login('buyer1')]);
}, 30_000);
afterAll(async () => { if (app) await app.stop(); });

const adminPath = '/api/admin/home-banners';
const publicPath = '/api/home/banners';
const headers = (token: string) => ({ Authorization: 'Bearer ' + token });
const read = (path: string, token?: string) => fetch(app.origin + path, { headers: token ? headers(token) : { 'Accept-Language': 'ar' } });
const settings = { region: 'ar', title: 'Play PUBG', order: 20, target: { type: 'game', id: 'pubg' }, startsAt: null, endsAt: null };

function save(metadata: object, token = admin, image: Uint8Array<ArrayBuffer> | null = new Uint8Array(png), id?: string) {
  const body = new FormData();
  body.set('metadata', JSON.stringify(metadata));
  if (image) body.set('image', new Blob([image], { type: 'image/png' }), 'home.png');
  return fetch(app.origin + adminPath + (id ? '/' + id : ''), {
    method: id ? 'PATCH' : 'POST', headers: headers(token), body,
  });
}

const publish = (id: string, published: boolean) => fetch(app.origin + adminPath + '/' + id + '/publication', {
  method: 'POST', headers: { ...headers(admin), 'Content-Type': 'application/json' }, body: JSON.stringify({ published }),
});

it('persists drafts, exposes only published banners in the active window, and hides media after unpublishing', async () => {
  const initial = await read(publicPath);
  expect(initial.status).toBe(200);
  expect(await initial.json()).toEqual([]);
  expect((await read(adminPath, buyer)).status).toBe(403);
  expect((await save(settings, buyer)).status).toBe(403);
  expect((await save(settings, admin, new Uint8Array([1, 2, 3]))).status).toBe(400);
  expect((await save({ ...settings, target: { type: 'game', id: 'missing' } })).status).toBe(400);
  expect((await save({ ...settings, target: { type: 'companion', id: 'missing' } })).status).toBe(400);

  const created = await save(settings);
  expect(created.status).toBe(201);
  const banner = await created.json();
  expect(banner.published).toBe(false);
  const draftMedia = await read(adminPath + '/' + banner.id + '/image', admin);
  expect(draftMedia.headers.get('content-type')).toBe('image/png');
  expect(Buffer.from(await draftMedia.arrayBuffer())).toEqual(png);
  expect((await read(publicPath + '/' + banner.id + '/image')).status).toBe(404);

  const timed = [
    { ...settings, title: 'Future', startsAt: Date.now() + 60_000 },
    { ...settings, title: 'Expired', endsAt: Date.now() - 1000 },
    { ...settings, title: 'Categories', order: 10, target: { type: 'category', id: 'CHILLING' } },
    { ...settings, title: 'Companion', order: 30, target: { type: 'companion', id: 'local_cp_pubg' } },
  ];
  for (const data of timed) {
    const response = await save(data);
    expect(response.status).toBe(201);
    expect((await publish((await response.json()).id, true)).ok).toBe(true);
  }
  expect((await publish(banner.id, true)).ok).toBe(true);
  const edited = await save({ ...settings, title: 'PUBG event', expectedRevision: 2 }, admin, null, banner.id);
  expect(edited.ok).toBe(true);
  expect((await save({ ...settings, expectedRevision: 2 }, admin, null, banner.id)).status).toBe(409);
  const publicItems = await (await read(publicPath)).json();
  expect(publicItems.map(row => row.title)).toEqual(['Categories', 'PUBG event', 'Companion']);
  const publicBanner = publicItems[1];
  expect(publicBanner.target).toEqual({ type: 'game', id: 'pubg' });
  expect((await read(publicBanner.imageUrl)).headers.get('content-type')).toBe('image/png');
  expect((await publish(banner.id, false)).ok).toBe(true);
  expect((await read(publicBanner.imageUrl)).status).toBe(404);
  expect((await (await read(publicPath)).json()).map(row => row.title)).toEqual(['Categories', 'Companion']);
  expect(app.state().homeBanners.find(row => row.id === banner.id)).toMatchObject({ title: 'PUBG event', published: false });
});
