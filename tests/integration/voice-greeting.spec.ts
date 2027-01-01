import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PlayerApplicationDetailSchema, PlayerDraftDetailSchema } from '../../shared/playerApplications.js';
import { ownVoicePath, publicVoicePath } from '../../shared/voiceGreeting.js';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local.js';
import { isolatedApp, type IsolatedApp } from '../helpers/isolatedApp.js';
import { sampleVoice } from '../helpers/voiceFixture.js';

/**
 * The voice greeting against a disposable server with development storage: what an upload may be,
 * who may hear a recording at each stage, that a replacement under review leaves the approved one
 * playing, and when the files are deleted.
 */
describe.sequential('Companion voice greeting', () => {
  let app: IsolatedApp;
  let admin: string, limitedAdmin: string, player: string, stranger: string;
  const base = '/api/player/applications';
  const call = async (method: string, url: string, token?: string, data?: object) => {
    const res = await fetch(app.origin + url, { method, headers: {
      ...(token ? { Authorization: 'Bearer ' + token } : {}), 'Content-Type': 'application/json', 'Idempotency-Key': randomUUID(),
    }, body: data && JSON.stringify(data) });
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  const audio = async (url: string, token?: string, range?: string) => {
    const res = await fetch(app.origin + url, { headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(range ? { Range: range } : {}) } });
    return { status: res.status, type: res.headers.get('Content-Type'), cache: res.headers.get('Cache-Control'),
      range: res.headers.get('Content-Range'), bytes: Buffer.from(await res.arrayBuffer()) };
  };
  const put = async (token: string, bytes: Buffer, mime = 'audio/wav', asToken = token) => {
    const signed = await call('POST', '/api/uploads/signed', token, { purpose: 'player_voice', mime: 'audio/wav' });
    expect(signed.status).toBe(200);
    const res = await fetch(app.origin + signed.body.url, { method: 'PUT', headers: { Authorization: 'Bearer ' + asToken, 'Content-Type': mime }, body: bytes });
    return { status: res.status, key: signed.body.key as string };
  };
  const voice = async (seconds: number, token = player) => {
    const result = await put(token, sampleVoice(seconds));
    expect(result.status).toBe(204);
    return result.key;
  };
  const image = async (purpose: string) => {
    const { body } = await call('POST', '/api/uploads/signed', player, { purpose, mime: 'image/png' });
    const res = await fetch(app.origin + body.url, { method: 'PUT', headers: { Authorization: 'Bearer ' + player, 'Content-Type': 'image/png' },
      body: Buffer.from('89504e470d0a1a0a', 'hex') });
    expect(res.status).toBe(204);
    return body.key as string;
  };
  const stored = (key: string) => existsSync(path.join(app.root, 'backend/data/player-images', key));
  /** File removal runs after the response; give it a moment. */
  const gone = async (key: string) => {
    for (let i = 0; i < 40 && stored(key); i++) await new Promise(resolve => setTimeout(resolve, 50));
    return !stored(key);
  };
  const form = async (type: 'ADD_GAME' | 'EDIT_GAME_PROFILE', voiceGreeting: object | null) => {
    const draft = await call('GET', '/api/player/me/drafts/' + type + '/fc', player);
    const ref = draft.status === 200 ? PlayerDraftDetailSchema.parse(draft.body) : null;
    const policy = (await call('GET', '/api/player/games/fc/policy', player)).body;
    const required = Object.fromEntries(policy.fields.filter((f: { required: boolean }) => f.required)
      .map((f: { field: string; options: string[] }) => [f.field, f.options[0]]));
    return {
      type, gameId: 'fc', rulesAccepted: true, rulesVersion: 'v1',
      ...(ref ? { draftId: ref.draftId, draftVersion: ref.version } : {}),
      policyVersion: policy.policyVersion,
      gameDetails: { ...required, introduction: 'Calm FC player for weekend league.', screenshotKeys: [await image('player_game_screenshot')] },
      presentation: { coverIntro: 'Weekend league partner', coverImageKey: await image('player_cover'), voiceGreeting },
      ...(type === 'ADD_GAME' ? { services: [{ name: 'Duo', description: 'Play together', unitPrice: 10, unit: 'match' }] } : {}),
    };
  };
  const decide = (row: { applicationId: string; version: number }, action: 'APPROVE' | 'REJECT') =>
    call('POST', base + '/' + row.applicationId + '/decision', admin, { expectedVersion: row.version, action, ...(action === 'REJECT' ? { reason: 'Too noisy' } : {}) });
  const fcGame = async () => {
    const me = (await call('GET', '/api/companions/me', player)).body;
    // Listings are per region, so they are read as a buyer of the same region; the audio itself needs no sign-in.
    const card = (await call('GET', '/api/companions/' + me.id, stranger)).body;
    return { card, game: card.games.find((g: { gameId: string }) => g.gameId === 'fc') };
  };

  beforeAll(async () => {
    app = await isolatedApp({ seeded: true });
    // One admin without the review permission, to prove a pending recording stays closed to them.
    await app.restart({}, () => {
      const file = path.join(app.root, 'backend/data/storage.json');
      const state = JSON.parse(readFileSync(file, 'utf8'));
      state.users.find((u: { id: string }) => u.id === 'local_content_admin').permissions = ['BANNER_MANAGE'];
      writeFileSync(file, JSON.stringify(state));
    });
    [admin, limitedAdmin, player, stranger] = await Promise.all(['admin', 'content-admin', 'pubg', 'buyer1'].map(async name =>
      (await call('POST', '/api/auth/login', undefined, { email: name + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD })).body.token));
  }, 120000);
  afterAll(async () => { await app?.stop(); });

  let first: string;
  let second: string;

  it('takes only a real 5–30 second WAV, whatever the upload says it is', async () => {
    expect((await call('POST', '/api/uploads/signed', player, { purpose: 'player_voice', mime: 'audio/mpeg' })).status).toBe(400);
    expect((await call('POST', '/api/uploads/signed', undefined, { purpose: 'player_voice', mime: 'audio/wav' })).status).toBe(401);
    expect((await put(player, sampleVoice(3))).status).toBe(415);
    expect((await put(player, sampleVoice(31))).status).toBe(415);
    expect((await put(player, Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(64)]))).status).toBe(415);
    expect((await put(player, sampleVoice(6), 'image/png')).status).toBe(415);
    // Somebody else's key is not theirs to fill.
    expect((await put(player, sampleVoice(6), 'audio/wav', stranger)).status).toBe(403);
    const ok = await put(player, sampleVoice(6));
    expect(ok.status).toBe(204);
    expect(stored(ok.key)).toBe(true);
    // Nothing refers to it yet: not readable by address, by anyone.
    expect((await audio(publicVoicePath(ok.key))).status).toBe(404);
    expect((await audio(ownVoicePath(ok.key), player)).status).toBe(404);
  });

  it('refuses a greeting without a stored recording, and one that belongs to someone else', async () => {
    const foreign = await voice(6, stranger);
    for (const greeting of [{ durationSec: 10 }, { durationSec: 10, audioKey: foreign }, { durationSec: 10, audioKey: 'uploads/local_player_pubg/player_voice/' + 'f'.repeat(32) + '.wav' }]) {
      const refused = await call('POST', base, player, await form('ADD_GAME', greeting));
      expect(refused.status).toBe(422);
      expect(refused.body.error).toMatchObject({ code: 'PLAYER_ATTACHMENT_INVALID', details: { field: 'voiceGreeting' } });
    }
  });

  it('keeps a pending recording to the applicant and the reviewers, and measures the duration itself', async () => {
    first = await voice(6);
    // The client claims 30 seconds; the stored file is 6.
    const row = (await call('POST', base, player, await form('ADD_GAME', { durationSec: 30, audioKey: first }))).body;
    expect(row.status).toBe('PENDING_REVIEW');
    const voicePath = base + '/' + row.applicationId + '/voice';

    expect((await audio(publicVoicePath(first))).status).toBe(404);
    expect((await audio(publicVoicePath(first), stranger)).status).toBe(404);
    expect((await audio(voicePath)).status).toBe(401);
    expect((await audio(voicePath, stranger)).status).toBe(404);
    expect((await audio(voicePath, limitedAdmin)).status).toBe(404);
    expect((await audio(ownVoicePath(first), admin)).status).toBe(404);

    const mine = await audio(ownVoicePath(first), player);
    expect(mine).toMatchObject({ status: 200, type: 'audio/wav', cache: 'private, no-store' });
    const heard = await audio(voicePath, admin);
    expect(heard).toMatchObject({ status: 200, type: 'audio/wav', cache: 'private, no-store' });
    expect(heard.bytes.equals(sampleVoice(6))).toBe(true);
    // Safari asks for ranges before it plays.
    expect(await audio(voicePath, admin, 'bytes=0-1')).toMatchObject({ status: 206, range: `bytes 0-1/${heard.bytes.length}` });
    expect((await audio(voicePath, admin, 'bytes=44-')).bytes.length).toBe(heard.bytes.length - 44);
    expect((await audio(voicePath, admin, `bytes=${heard.bytes.length}-`)).status).toBe(416);

    const detail = PlayerApplicationDetailSchema.parse((await call('GET', base + '/' + row.applicationId, admin)).body);
    expect(detail.presentation.voiceGreeting).toEqual({ durationSec: 6, accessPath: voicePath });
    expect(JSON.stringify(detail)).not.toContain(first);

    expect((await decide(row, 'APPROVE')).body.status).toBe('APPROVED');
  });

  it('plays an approved greeting to anyone and lists it with the companion', async () => {
    const open = await audio(publicVoicePath(first));
    expect(open).toMatchObject({ status: 200, type: 'audio/wav' });
    expect(open.bytes.equals(sampleVoice(6))).toBe(true);
    expect(await audio(publicVoicePath(first), undefined, 'bytes=0-1')).toMatchObject({ status: 206 });
    const { card, game } = await fcGame();
    expect(game.voice).toEqual({ url: publicVoicePath(first), durationSec: 6 });
    // The seeded PUBG profile has no recording, so the companion row falls to the game that has one.
    expect(card.voice).toEqual(game.voice);
    expect(card.games.find((g: { gameId: string }) => g.gameId === 'pubg').voice).toBeNull();
    const listed = (await call('GET', '/api/companions', stranger)).body.find((c: { id: string }) => c.id === card.id);
    expect(listed.voice).toEqual(game.voice);
    const edit = (await call('GET', '/api/player/me/games/fc/edit', player)).body;
    expect(edit.presentation.voiceGreeting).toEqual({ durationSec: 6, audioKey: first });
  });

  it('keeps the approved recording playing while its replacement is under review, then swaps and deletes the old file', async () => {
    second = await voice(8);
    const row = (await call('POST', base, player, await form('EDIT_GAME_PROFILE', { durationSec: 8, audioKey: second }))).body;
    expect(row.status).toBe('PENDING_REVIEW');
    expect((await audio(publicVoicePath(first))).bytes.equals(sampleVoice(6))).toBe(true);
    expect((await audio(publicVoicePath(second))).status).toBe(404);
    expect((await fcGame()).game.voice.url).toBe(publicVoicePath(first));
    expect((await audio(base + '/' + row.applicationId + '/voice', admin)).bytes.equals(sampleVoice(8))).toBe(true);

    expect((await decide(row, 'APPROVE')).body.status).toBe('APPROVED');
    expect((await audio(publicVoicePath(first))).status).toBe(404);
    expect((await audio(publicVoicePath(second))).bytes.equals(sampleVoice(8))).toBe(true);
    expect((await fcGame()).game.voice).toEqual({ url: publicVoicePath(second), durationSec: 8 });
    expect(await gone(first)).toBe(true);
    expect(stored(second)).toBe(true);
    // Once decided, only the platform keeps the reviewer's path, and only while the recording is the public one.
    expect((await audio(base + '/' + row.applicationId + '/voice', admin)).status).toBe(200);
    expect((await audio(base + '/' + row.applicationId + '/voice', limitedAdmin)).status).toBe(404);
    expect((await audio(base + '/' + row.applicationId + '/voice', stranger)).status).toBe(404);
  });

  it('never publishes a rejected recording; it stays in the applicant draft until the form drops it', async () => {
    const third = await voice(10);
    const row = (await call('POST', base, player, await form('EDIT_GAME_PROFILE', { durationSec: 10, audioKey: third }))).body;
    expect((await decide(row, 'REJECT')).body.status).toBe('REJECTED');
    expect((await audio(publicVoicePath(third))).status).toBe(404);
    expect((await audio(publicVoicePath(second))).status).toBe(200);
    expect((await audio(base + '/' + row.applicationId + '/voice', admin)).status).toBe(404);
    expect((await audio(ownVoicePath(third), player)).status).toBe(200);
    const draft = PlayerDraftDetailSchema.parse((await call('GET', '/api/player/me/drafts/EDIT_GAME_PROFILE/fc', player)).body);
    expect(draft.form.presentation?.voiceGreeting).toEqual({ durationSec: 10, audioKey: third });
    expect(stored(third)).toBe(true);

    // Resubmitted without a greeting: the rejected file goes now, the approved one when this is approved.
    const cleared = (await call('POST', base, player, await form('EDIT_GAME_PROFILE', null))).body;
    expect(cleared.status).toBe('PENDING_REVIEW');
    expect(await gone(third)).toBe(true);
    expect((await call('GET', base + '/' + cleared.applicationId, admin)).body.presentation.voiceGreeting).toBeNull();
    expect((await audio(publicVoicePath(second))).status).toBe(200);
    expect((await decide(cleared, 'APPROVE')).body.status).toBe('APPROVED');
    expect((await audio(publicVoicePath(second))).status).toBe(404);
    expect(await gone(second)).toBe(true);
    const { card, game } = await fcGame();
    expect(game.voice).toBeNull();
    expect(card.voice).toBeNull();
  });

  it('stops playing and deletes the file when the game is removed', async () => {
    const fourth = await voice(7);
    const row = (await call('POST', base, player, await form('EDIT_GAME_PROFILE', { durationSec: 7, audioKey: fourth }))).body;
    expect((await decide(row, 'APPROVE')).body.status).toBe('APPROVED');
    expect((await audio(publicVoicePath(fourth))).status).toBe(200);
    expect((await call('DELETE', '/api/player/games/fc', player)).body).toMatchObject({ removed: true });
    expect((await audio(publicVoicePath(fourth))).status).toBe(404);
    expect(await gone(fourth)).toBe(true);
  });
});
