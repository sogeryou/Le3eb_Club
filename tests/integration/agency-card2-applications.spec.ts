import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PlayerGameEditSchema, playerPrivateImagePath, PlayerApplicationDetailSchema, PlayerDraftDetailSchema, PlayerApplicationDecisionResponseSchema } from '../../shared/playerApplications.js';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local.js';
import { isolatedApp, type IsolatedApp } from '../helpers/isolatedApp.js';

describe.sequential('Card 2 • private versioned applications', () => {
  let app: IsolatedApp;
  let admin: string, buyer: string, other: string;
  const base = '/api/player/applications';
  const call = async (method: string, path: string, token?: string, data?: object, key: string = randomUUID()) => {
    const res = await fetch(app.origin + path, { method, headers: {
      ...(token ? { Authorization: 'Bearer ' + token } : {}), 'Content-Type': 'application/json', 'Idempotency-Key': key,
    }, body: data && JSON.stringify(data) });
    return { status: res.status, cache: res.headers.get('Cache-Control'), body: await res.json().catch(() => null) };
  };
  const getDraft = async (type: string, gameId: string, token = buyer) =>
    call('GET', '/api/player/me/drafts/' + type + '/' + gameId, token);
  const draftRef = async (type: string, gameId: string) => {
    const draft = await getDraft(type, gameId);
    if (draft.status === 404) return {};
    const { draftId, version } = PlayerDraftDetailSchema.parse(draft.body);
    return { draftId, draftVersion: version };
  };
  const privateImages = async (keys: string[]) => {
    for (const key of keys) {
      const path = playerPrivateImagePath(key);
      expect(await call('GET', path, buyer)).toMatchObject({ status: 200, cache: 'private, no-store' });
      for (const viewer of [other, admin]) expect((await call('GET', path, viewer)).status).toBe(404);
    }
  };
  const upload = async (purpose: string) => {
    const { body } = await call('POST', '/api/uploads/signed', buyer, { purpose, mime: 'image/png' });
    const res = await fetch(app.origin + body.url, { method: 'PUT',
      headers: { Authorization: 'Bearer ' + buyer, 'Content-Type': 'image/png' },
      body: Buffer.from('89504e470d0a1a0a', 'hex') });
    expect(res.status).toBe(204);
    return body.key as string;
  };
  const decide = (row: { applicationId: string; version: number }, action = 'APPROVE', token = admin, key?: string) =>
    call('POST', base + '/' + row.applicationId + '/decision', token,
      { expectedVersion: row.version, action, ...(action === 'REJECT' ? { reason: 'Please revise' } : {}) }, key);
  const form = async (type = 'FIRST_PLAYER', gameId = 'ludo') => ({
    type, gameId, rulesAccepted: true, rulesVersion: 'v1',
    policyVersion: (await call('GET', '/api/player/games/' + gameId + '/policy', buyer)).body.policyVersion,
    gameDetails: { gameAccountId: 'private-account', style: 'Calm', introduction: 'A detailed introduction', screenshotKeys: [await upload('player_game_screenshot')] },
    presentation: { coverIntro: 'New introduction', coverImageKey: await upload('player_cover') },
    ...(type === 'EDIT_GAME_PROFILE' ? {} : { services: [{ name: 'Duo', description: 'Play together', unitPrice: 10, unit: 'match' }] }),
  });
  beforeAll(async () => {
    app = await isolatedApp({ seeded: true });
    [admin, buyer, other] = await Promise.all(['admin', 'buyer1', 'buyer2'].map(async name =>
      (await call('POST', '/api/auth/login', undefined, { email: name + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD })).body.token));
  }, 90000);
  afterAll(async () => { await app?.stop(); });

  it('isolates drafts, checks policy and ownership, withdraws to a versioned editable snapshot', async () => {
    const input = await form();
    const keys = [input.presentation.coverImageKey, ...input.gameDetails.screenshotKeys];
    for (const key of keys) expect((await call('GET', playerPrivateImagePath(key), buyer)).status).toBe(404);
    const draft = '/api/player/drafts/test';
    expect((await call('PUT', draft, buyer, { ...input, step: 2 })).body.version).toBe(1);
    await privateImages(keys);
    expect((await getDraft(input.type, input.gameId, other)).status).toBe(404);
    expect((await call('GET', draft, other)).body.error.code).toBe('PLAYER_DRAFT_NOT_FOUND');
    expect((await call('PUT', draft, buyer, { ...input, step: 3 })).status).toBe(409);
    expect((await call('GET', '/api/player/me/center', buyer)).body.eligibilityStatus).toBe('DRAFT');
    expect((await call('POST', base, other, input)).body.error.code).toBe('PLAYER_ATTACHMENT_INVALID');
    const submit = { ...input, draftId: 'test', draftVersion: 1 };
    expect((await call('POST', base, buyer, { ...submit, draftVersion: 2 })).status).toBe(409);
    expect((await call('POST', base, buyer, { ...submit, policyVersion: 'obsolete' })).status).toBe(409);
    const row = (await call('POST', base, buyer, submit, 'first-key')).body;
    expect(row.status).toBe('PENDING_REVIEW');
    expect((await call('POST', base, buyer, submit, 'first-key')).body).toEqual(row);
    expect((await call('POST', base, buyer, { ...submit, gameId: 'brawl' })).status).toBe(409);
    expect((await call('POST', '/api/companions/apply', buyer, { gameName: 'Valorant', intro: 'Other entry', hourlyRate: 10 })).status).toBe(409);
    expect((await call('GET', '/api/player/me/center', buyer)).body.firstApplication.applicationId).toBe(row.applicationId);
    const path = base + '/' + row.applicationId;
    const detail = PlayerApplicationDetailSchema.parse((await call('GET', path, admin)).body);
    expect(detail.viewerScope).toBe('PLATFORM_ADMIN');
    expect(JSON.stringify(detail)).not.toContain(input.gameDetails.screenshotKeys[0]);
    const evidence = detail.gameDetails.evidenceAttachments[0].accessPath;
    expect((await call('GET', evidence, other)).status).toBe(403);
    expect((await call('GET', evidence, admin)).status).toBe(200);
    expect((await call('GET', detail.presentation.coverUrl)).status).toBe(404);
    expect((await call('GET', detail.presentation.coverUrl, other)).status).toBe(404);
    expect((await call('GET', detail.presentation.coverUrl, buyer)).cache).toContain('no-store');
    expect((await call('GET', detail.presentation.coverUrl, admin)).status).toBe(200);
    expect((await call('GET', '/api/admin/player/applications', other)).status).toBe(403);
    expect((await call('GET', '/api/admin/player/applications', admin)).body).toMatchObject({ items: [{ applicationId: row.applicationId }], nextCursor: null });
    expect((await decide(row, 'APPROVE', buyer)).body.error.code).toBe('PLAYER_SELF_REVIEW_FORBIDDEN');
    expect((await decide(row, 'APPROVE', other)).status).toBe(403);
    expect((await decide({ ...row, version: 99 })).body.error.code).toBe('PLAYER_APPLICATION_VERSION_CONFLICT');
    expect((await call('POST', path + '/decision', admin, { action: 'REJECT', expectedVersion: row.version })).status).toBe(422);
    expect((await call('POST', path + '/withdraw', other, { expectedVersion: row.version })).status).toBe(404);
    const withdrawn = await call('POST', path + '/withdraw', buyer, { expectedVersion: row.version });
    expect(withdrawn.body.status).toBe('WITHDRAWN');
    expect((await decide(row)).body.error.code).toBe('PLAYER_APPLICATION_NOT_PENDING');
    const restored = PlayerDraftDetailSchema.parse((await call('GET', draft, buyer)).body);
    expect(restored.form.presentation).toEqual(input.presentation);
    await privateImages(keys);
    expect((await call('GET', '/api/companions/me', buyer)).body).toBeNull();
    const second = (await call('POST', base, buyer, { ...submit, draftVersion: restored.version })).body;
    expect((await decide(second, 'REJECT')).body.status).toBe('REJECTED');
    expect((await call('GET', '/api/player/me/center', buyer)).body.firstApplication.decision.reason).toBe('Please revise');
    const rejectedPath = base + '/' + second.applicationId;
    const history = (await call('GET', rejectedPath, buyer)).body;
    const rejected = PlayerDraftDetailSchema.parse((await getDraft(input.type, input.gameId)).body);
    expect(rejected.form).toMatchObject({ gameDetails: input.gameDetails, presentation: input.presentation, services: input.services });
    await privateImages(keys);
    const edited = { ...rejected.form, gameDetails: { ...rejected.form.gameDetails, introduction: 'Revised application details' } };
    const saved = await call('PUT', draft, buyer, { ...edited, expectedVersion: rejected.version });
    expect(saved.status).toBe(200);
    expect((await call('POST', base, buyer, { ...submit, draftVersion: rejected.version })).status).toBe(409);
    const third = (await call('POST', base, buyer, { ...submit, ...edited, draftVersion: saved.body.version })).body;
    expect((await call('GET', rejectedPath, buyer)).body).toEqual(history);
    await privateImages(keys);
    expect(third.version).toBeGreaterThan(second.version);
    expect((await decide(second)).status).toBe(409);
    const approved = await decide(third, 'APPROVE', admin, 'approval-key');
    expect(PlayerApplicationDecisionResponseSchema.parse(approved.body)).toMatchObject({ workStatus: 'OFFLINE', listed: true });
    expect((await decide(third, 'APPROVE', admin, 'approval-key')).body).toEqual(approved.body);
    expect((await decide(third, 'REJECT', admin, 'approval-key')).status).toBe(409);
    expect((await call('GET', detail.presentation.coverUrl)).status).toBe(200);
    await app.restart();
    expect((await call('GET', base + '/' + second.applicationId, buyer)).body.decision.reason).toBe('Please revise');
    const summary = (await call('GET', '/api/player/me/games', buyer)).body.games;
    expect(summary).toHaveLength(1);
    expect(JSON.stringify(summary)).not.toContain('private-account');
    const prefill = '/api/player/me/games/ludo/edit';
    const response = await call('GET', prefill, buyer);
    expect(response.cache).toContain('no-store');
    expect(PlayerGameEditSchema.parse(response.body)).toMatchObject({
      gameDetails: edited.gameDetails, presentation: input.presentation, approvedProfileVersion: 1,
    });
    for (const viewer of [admin, other]) expect((await call('GET', prefill, viewer)).status).toBe(404);
    expect((await call('GET', rejectedPath, buyer)).body).toEqual(history);
    const legacy = (await call('POST', '/api/auth/login', undefined, {
      email: 'pubg@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD,
    })).body.token;
    const old = await call('GET', '/api/player/me/games/pubg/edit', legacy);
    expect(PlayerGameEditSchema.parse(old.body)).toMatchObject({ presentation: { coverImageKey: null }, gameDetails: { screenshotKeys: [] } });
  }, 90000);

  it('keeps approved games online on rejection, rejects legacy switches and preserves later price edits', async () => {
    expect((await call('PATCH', '/api/player/me/work-status', buyer, { workStatus: 'ONLINE' })).status).toBe(200);
    const before = (await call('GET', '/api/companions/me', buyer)).body;
    expect((await call('POST', '/api/companions/apply', buyer, { gameName: 'Valorant', intro: before.intro, hourlyRate: 10 })).body.error.code).toBe('PLAYER_APPLICATION_REQUIRED');
    const add = await form('ADD_GAME', 'brawl');
    const rejected = (await call('POST', base, buyer, add)).body;
    expect((await call('GET', '/api/player/me/games', buyer)).body.games[1]).toMatchObject({
      status: 'PENDING_REVIEW', pendingApplicationId: rejected.applicationId, services: [],
    });
    expect((await decide(rejected, 'REJECT')).status).toBe(200);
    expect((await call('GET', '/api/player/me/games', buyer)).body.games[1]).toMatchObject({
      status: 'REJECTED', latestRejectionReason: 'Please revise', services: [],
    });
    expect((await call('GET', '/api/companions/me', buyer)).body).toMatchObject({ availability: 'ONLINE', gameName: before.gameName, services: before.services });
    expect((await call('GET', '/api/player/me/games/brawl/edit', buyer)).status).toBe(404);
    const accepted = (await call('POST', base, buyer, { ...add, ...await draftRef(add.type, add.gameId) })).body;
    expect((await decide(accepted)).status).toBe(200);
    expect((await call('POST', base, buyer, add)).status).toBe(409);
    const edit = await form('EDIT_GAME_PROFILE');
    const firstEdit = (await call('POST', base, buyer, edit)).body;
    expect((await decide(firstEdit, 'REJECT')).body.status).toBe('REJECTED');
    expect((await call('GET', '/api/player/me/games', buyer)).body.games[0]).toMatchObject({
      status: 'APPROVED', approvedProfileVersion: 1, latestRejectionReason: 'Please revise', coverUrl: before.games[0].coverUrl,
    });
    const row = (await call('POST', base, buyer, { ...edit, ...await draftRef(edit.type, edit.gameId) })).body;
    const prefill = (await call('GET', '/api/player/me/games/ludo/edit', buyer)).body;
    expect(prefill.presentation.coverImageKey).not.toBe(edit.presentation.coverImageKey);
    expect(prefill.gameDetails.screenshotKeys).not.toEqual(edit.gameDetails.screenshotKeys);
    const old = before.games[0];
    expect((await call('GET', old.coverUrl)).status).toBe(200);
    expect((await call('PATCH', '/api/player/services/' + old.services[0].serviceId, buyer, { unitPrice: 18 })).status).toBe(200);
    expect((await decide(row)).body.status).toBe('APPROVED');
    expect((await call('GET', old.coverUrl)).status).toBe(404);
    const games = (await call('GET', '/api/player/me/games', buyer)).body.games;
    expect(games).toHaveLength(2);
    expect(games[0]).toMatchObject({ approvedProfileVersion: 2, services: [{ unitPrice: 18 }] });
    expect((await call('DELETE', '/api/player/games/brawl', buyer)).status).toBe(200);
    expect((await call('GET', games[1].coverUrl)).status).toBe(404);
    expect((await call('GET', '/api/player/me/games/brawl/edit', buyer)).status).toBe(404);
  });

  it('enforces both default price ranges and rechecks a game-specific override before approval', async () => {
    const input = await form('ADD_GAME', 'brawl');
    const submit = async (unit: string, unitPrice: number, policyVersion = input.policyVersion) =>
      call('POST', base, buyer, { ...input, ...await draftRef(input.type, input.gameId), policyVersion, services: [{ ...input.services[0], unit, unitPrice }] });
    for (const unit of ['hour', 'match']) {
      for (const price of [4, 61]) {
        expect(await submit(unit, price)).toMatchObject({
          status: 422, body: { error: { code: 'PLAYER_VALIDATION_FAILED', details: { field: 'unitPrice' } } },
        });
      }
      for (const price of [5, 60]) {
        const pending = await submit(unit, price);
        expect(pending.status).toBe(201);
        expect((await decide(pending.body, 'REJECT')).status).toBe(200);
      }
    }
    const original = await submit('match', 5);
    expect(original.status).toBe(201);
    const update = await call('PATCH', '/api/admin/game-policies/brawl', admin, {
      priceRanges: [
        { unit: 'hour', minCoins: 5, maxCoins: 60, enabled: true },
        { unit: 'match', minCoins: 10, maxCoins: 80, enabled: true },
      ],
      reason: 'Adjust match pricing for Brawl Stars only',
    });
    expect(update.status).toBe(200);
    expect((await decide(original.body)).body.error.code).toBe('PLAYER_POLICY_VERSION_STALE');
    expect((await decide(original.body, 'REJECT')).status).toBe(200);
    const version = update.body.policyVersion;
    expect((await submit('match', 80)).body.error.code).toBe('PLAYER_POLICY_VERSION_STALE');
    expect((await submit('hour', 80, version)).status).toBe(422);
    expect((await submit('match', 9, version)).status).toBe(422);
    expect((await submit('match', 81, version)).status).toBe(422);
    const valid = await submit('match', 80, version);
    expect(valid.status).toBe(201);
    expect((await decide(valid.body)).status).toBe(200);
    const unaffected = await call('GET', '/api/player/games/ludo/policy', buyer);
    expect(unaffected.body.priceRanges).toEqual(['hour', 'match'].map(unit =>
      ({ unit, minCoins: 5, maxCoins: 60, enabled: true })));
  }, 30000);
});
