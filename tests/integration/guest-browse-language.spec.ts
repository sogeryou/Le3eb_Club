import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local.js';
import { isolatedApp } from '../helpers/isolatedApp.js';

// Synthetic seed data: one approved companion per region.
const byRegion = { ar: 'local_cp_pubg', tr: 'local_cp_fc', en: 'local_cp_freefire' } as const;

describe.sequential('signed-out browsing follows the interface language', () => {
  let app: Awaited<ReturnType<typeof isolatedApp>>;
  const get = async (route: string, headers: Record<string, string> = {}) => {
    const response = await fetch(app.origin + route, { headers });
    return { status: response.status, body: await response.json() };
  };
  const ids = async (route: string, headers?: Record<string, string>) => ((await get(route, headers)).body as { id: string }[]).map(row => row.id);
  const login = async (name: string) => (await (await fetch(app.origin + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: name + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD }) })).json()).token as string;

  beforeAll(async () => {
    app = await isolatedApp();
    await app.restart({}, () => {
      const state = app.state();
      const place = (userId: string, companionId: string, region: string) => {
        state.users.find((user: { id: string }) => user.id === userId).region = region;
        Object.assign(state.companions.find((row: { id: string }) => row.id === companionId), { region, serviceLanguage: region });
      };
      place('local_player_fc', byRegion.tr, 'tr');
      place('local_player_ff', byRegion.en, 'en');
      state.users.find((user: { id: string }) => user.id === 'local_buyer_2').region = undefined;
      state.homeBanners = (['ar', 'tr', 'en'] as const).map((region, order) => ({ id: 'guest-banner-' + region, region, title: region, order,
        target: { type: 'none' }, startsAt: null, endsAt: null, published: true, revision: 1, imageKey: randomUUID(), mime: 'image/png', createdAt: 1, updatedAt: 1 }));
      mkdirSync(path.join(app.root, 'backend/data/home-banners'), { recursive: true });
      for (const banner of state.homeBanners) writeFileSync(path.join(app.root, 'backend/data/home-banners', banner.imageKey), 'synthetic');
      writeFileSync(path.join(app.root, 'backend/data/storage.json'), JSON.stringify(state));
    });
  }, 60000);
  afterAll(async () => { await app?.stop(); });

  it('lists the region of each of the three languages', async () => {
    for (const [lang, id] of Object.entries(byRegion)) {
      expect(await ids('/api/companions?lang=' + lang)).toEqual([id]);
      expect((await get('/api/companions/rankings?limit=5&lang=' + lang)).body.map((row: { companionId: string }) => row.companionId)).toEqual([id]);
      expect((await get('/api/games?lang=' + lang)).body.filter((game: { onlineCompanions: number }) => game.onlineCompanions > 0)).toHaveLength(1);
      expect(await ids('/api/home/banners?lang=' + lang)).toEqual(['guest-banner-' + lang]);
      expect((await get(`/api/companions/${id}?lang=${lang}`)).status).toBe(200);
      // The picture of a banner follows the same rule as the list it came from.
      for (const region of Object.keys(byRegion)) {
        const picture = await fetch(`${app.origin}/api/home/banners/guest-banner-${region}/image?v=1&lang=${lang}`);
        expect(picture.status, `${region} picture read in ${lang}`).toBe(region === lang ? 200 : 404);
      }
      for (const other of Object.values(byRegion).filter(value => value !== id)) {
        expect((await get(`/api/companions/${other}?lang=${lang}`)).status).toBe(404);
      }
    }
  });

  it('treats anything else as the international region, whatever the browser prefers', async () => {
    const arabicBrowser = { 'Accept-Language': 'ar-SA,ar;q=0.9' };
    for (const value of ['fr', 'zh-CN', 'AR', 'ar-SA', 'tr%20', '', '..%2F', 'ar&lang=tr', '%00', 'x'.repeat(300)]) {
      expect(await ids('/api/companions?lang=' + value, arabicBrowser), value).toEqual([byRegion.en]);
    }
    expect(await ids('/api/companions?lang[]=ar', arabicBrowser)).toEqual([byRegion.en]);
    // The interface language decides, not the browser's preference or another hint.
    expect(await ids('/api/companions?lang=tr', arabicBrowser)).toEqual([byRegion.tr]);
    expect(await ids('/api/companions?lang=tr&region=ar', arabicBrowser)).toEqual([byRegion.tr]);
  });

  it('keeps a signed-in account in its own region whatever language is sent', async () => {
    const arabic = { Authorization: 'Bearer ' + await login('buyer1') };
    const unplaced = { Authorization: 'Bearer ' + await login('buyer2') };
    for (const lang of ['ar', 'tr', 'en', 'fr']) {
      expect(await ids('/api/companions?lang=' + lang, arabic)).toEqual([byRegion.ar]);
      expect(await ids('/api/home/banners?lang=' + lang, arabic)).toEqual(['guest-banner-ar']);
      expect((await get(`/api/companions/${byRegion.tr}?lang=tr`, arabic)).status).toBe(404);
      expect(await ids('/api/companions?lang=' + lang, unplaced)).toEqual([]);
    }
  });

  it('stores nothing about the visitor', async () => {
    const before = JSON.stringify(app.state().users);
    await get('/api/companions?lang=tr', { 'X-Forwarded-For': '203.0.113.9' });
    await get('/api/games?lang=ar');
    expect(JSON.stringify(app.state().users)).toBe(before);
  });
});
