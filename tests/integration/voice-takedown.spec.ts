import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ROLE_TEMPLATES } from '../../backend/domain/types.js';
import { PlayerApplicationDetailSchema, PlayerDraftDetailSchema, PLAYER_VOICE_REMOVAL_REASON_MAX } from '../../shared/playerApplications.js';
import { ownVoicePath, publicVoicePath } from '../../shared/voiceGreeting.js';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local.js';
import { isolatedApp, type IsolatedApp } from '../helpers/isolatedApp.js';
import { sampleVoice } from '../helpers/voiceFixture.js';

/**
 * Platform takedown of one approved voice greeting, against a disposable server: who may do it,
 * that the recording stops playing at once and its file goes, that nothing else about the game
 * changes, that the companion is told once, and that a replacement under review is left alone.
 */
describe.sequential('Voice greeting takedown', () => {
  let app: IsolatedApp;
  let admin: string, content: string, finance: string, risk: string, player: string, buyer: string;
  const base = '/api/player/applications';
  const call = async (method: string, url: string, token?: string, data?: object, key = randomUUID()) => {
    const res = await fetch(app.origin + url, { method, headers: {
      ...(token ? { Authorization: 'Bearer ' + token } : {}), 'Content-Type': 'application/json', 'Idempotency-Key': key,
    }, body: data && JSON.stringify(data) });
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  const audio = async (url: string, token?: string) =>
    (await fetch(app.origin + url, { headers: token ? { Authorization: 'Bearer ' + token } : {} })).status;
  const upload = async (purpose: string, mime: string, bytes: Buffer) => {
    const { body } = await call('POST', '/api/uploads/signed', player, { purpose, mime });
    const res = await fetch(app.origin + body.url, { method: 'PUT', headers: { Authorization: 'Bearer ' + player, 'Content-Type': mime }, body: bytes });
    expect(res.status).toBe(204);
    return body.key as string;
  };
  const voice = (seconds: number) => upload('player_voice', 'audio/wav', sampleVoice(seconds));
  const image = (purpose: string) => upload(purpose, 'image/png', Buffer.from('89504e470d0a1a0a', 'hex'));
  const stored = (key: string) => existsSync(path.join(app.root, 'backend/data/player-images', key));
  const gone = async (key: string) => {
    for (let i = 0; i < 40 && stored(key); i++) await new Promise(resolve => setTimeout(resolve, 50));
    return !stored(key);
  };
  const submit = async (type: 'ADD_GAME' | 'EDIT_GAME_PROFILE', audioKey: string | null) => {
    const draft = await call('GET', '/api/player/me/drafts/' + type + '/fc', player);
    const ref = draft.status === 200 ? PlayerDraftDetailSchema.parse(draft.body) : null;
    const policy = (await call('GET', '/api/player/games/fc/policy', player)).body;
    const required = Object.fromEntries(policy.fields.filter((f: { required: boolean }) => f.required)
      .map((f: { field: string; options: string[] }) => [f.field, f.options[0]]));
    const row = (await call('POST', base, player, {
      type, gameId: 'fc', rulesAccepted: true, rulesVersion: 'v1',
      ...(ref ? { draftId: ref.draftId, draftVersion: ref.version } : {}),
      policyVersion: policy.policyVersion,
      gameDetails: { ...required, introduction: 'Calm FC player for weekend league.', screenshotKeys: [await image('player_game_screenshot')] },
      presentation: { coverIntro: 'Weekend league partner', coverImageKey: await image('player_cover'),
        voiceGreeting: audioKey ? { durationSec: 6, audioKey } : null },
      ...(type === 'ADD_GAME' ? { services: [{ name: 'Duo', description: 'Play together', unitPrice: 10, unit: 'match' }] } : {}),
    })).body;
    expect(row.status).toBe('PENDING_REVIEW');
    return row as { applicationId: string; version: number };
  };
  const approve = async (row: { applicationId: string; version: number }) =>
    expect((await call('POST', base + '/' + row.applicationId + '/decision', admin, { expectedVersion: row.version, action: 'APPROVE' })).body.status).toBe('APPROVED');
  const remove = (token: string | undefined, applicationId: string, body: object = { reason: 'Background music' }, key?: string) =>
    call('POST', '/api/admin/player/applications/' + applicationId + '/voice/removal', token, body, key);
  const fcGame = async () => {
    const me = (await call('GET', '/api/companions/me', player)).body;
    const card = (await call('GET', '/api/companions/' + me.id, buyer)).body;
    return { card, game: card.games.find((g: { gameId: string }) => g.gameId === 'fc') };
  };
  const notices = async () => ((await call('GET', '/api/notifications/system', player)).body as Array<{ kind: string; preview?: string; read: boolean }>)
    .filter(item => item.kind === 'PLAYER_VOICE_REMOVED');
  const audits = async () => ((await call('GET', '/api/admin/dashboard', admin)).body.latestAuditLogs as Array<{ action: string; targetId: string; actorUserId: string; metadata?: Record<string, unknown> }>)
    .filter(log => log.action === 'PLAYER_VOICE_REMOVED');

  beforeAll(async () => {
    app = await isolatedApp({ seeded: true });
    // Two more admins: a finance admin, and a risk admin who was handed the review permission by hand.
    await app.restart({}, () => {
      const file = path.join(app.root, 'backend/data/storage.json');
      const state = JSON.parse(readFileSync(file, 'utf8'));
      const model = state.users.find((u: { id: string }) => u.id === 'local_content_admin');
      state.users.push(
        { ...model, id: 'local_finance_admin', email: 'finance-admin@local.le3eb.invalid', username: '[LOCAL] Finance Admin',
          adminRoleTemplate: 'FINANCE_ADMIN', permissions: [...ROLE_TEMPLATES.FINANCE_ADMIN] },
        { ...model, id: 'local_risk_admin', email: 'risk-admin@local.le3eb.invalid', username: '[LOCAL] Risk Admin',
          adminRoleTemplate: 'RISK_ADMIN', permissions: [...ROLE_TEMPLATES.RISK_ADMIN, 'COMPANION_REVIEW'] },
      );
      writeFileSync(file, JSON.stringify(state));
    });
    [admin, content, finance, risk, player, buyer] = await Promise.all(['admin', 'content-admin', 'finance-admin', 'risk-admin', 'pubg', 'buyer1'].map(async name =>
      (await call('POST', '/api/auth/login', undefined, { email: name + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD })).body.token));
    for (const token of [admin, content, finance, risk, player, buyer]) expect(token).toBeTruthy();
  }, 120000);
  afterAll(async () => { await app?.stop(); });

  let first: string;
  let firstRow: { applicationId: string; version: number };
  let before: { game: Record<string, unknown>; services: unknown };

  it('shows the takedown only to the platform reviewers, and only for the recording that is public', async () => {
    first = await voice(6);
    firstRow = await submit('ADD_GAME', first);
    const voicePath = base + '/' + firstRow.applicationId + '/voice';
    // Under review: nothing to take down yet.
    expect((await call('GET', base + '/' + firstRow.applicationId, admin)).body.presentation.voiceGreeting).toEqual({ durationSec: 6, accessPath: voicePath });
    expect((await remove(admin, firstRow.applicationId)).status).toBe(404);
    await approve(firstRow);

    for (const token of [admin, content]) {
      const detail = PlayerApplicationDetailSchema.parse((await call('GET', base + '/' + firstRow.applicationId, token)).body);
      expect(detail.presentation.voiceGreeting).toEqual({ durationSec: 6, accessPath: voicePath, removable: true });
      expect(await audio(voicePath, token)).toBe(200);
    }
    // The applicant still reads their own application, without the control.
    expect((await call('GET', base + '/' + firstRow.applicationId, player)).body.presentation.voiceGreeting).toEqual({ durationSec: 6, accessPath: voicePath });
    for (const token of [finance, risk, buyer]) {
      expect((await call('GET', base + '/' + firstRow.applicationId, token)).status).toBe(403);
      expect(await audio(voicePath, token)).toBe(404);
    }
    const { game } = await fcGame();
    before = { game, services: (await call('GET', '/api/player/me/games', player)).body };
  });

  it('refuses everyone else and a missing or overlong reason, and changes nothing', async () => {
    expect((await remove(undefined, firstRow.applicationId)).status).toBe(401);
    for (const token of [finance, buyer, player]) expect((await remove(token, firstRow.applicationId)).status).toBe(403);
    // A permission added by hand to another role does not count: the role must be a content or super admin.
    expect((await remove(risk, firstRow.applicationId)).status).toBe(403);
    for (const body of [{}, { reason: '   ' }, { reason: 7 }]) {
      expect(await remove(admin, firstRow.applicationId, body)).toMatchObject({ status: 422, body: { error: { code: 'PLAYER_REASON_REQUIRED', details: { field: 'reason' } } } });
    }
    expect((await remove(admin, firstRow.applicationId, { reason: 'x'.repeat(PLAYER_VOICE_REMOVAL_REASON_MAX + 1) })).status).toBe(422);
    expect((await remove(admin, firstRow.applicationId, { reason: 'ok', gameId: 'pubg' })).status).toBe(422);
    expect((await remove(admin, 'missing')).status).toBe(404);

    expect(await audio(publicVoicePath(first))).toBe(200);
    expect(await notices()).toEqual([]);
    expect(await audits()).toEqual([]);
  });

  it('stops the recording at once, deletes the file, tells the companion once and logs it', async () => {
    const key = randomUUID();
    const done = await remove(content, firstRow.applicationId, { reason: '  Background music  ' }, key);
    expect(done).toEqual({ status: 200, body: { applicationId: firstRow.applicationId, gameId: 'fc', removed: true } });

    expect(await audio(publicVoicePath(first))).toBe(404);
    expect(await audio(base + '/' + firstRow.applicationId + '/voice', admin)).toBe(404);
    expect(await audio(ownVoicePath(first), player)).toBe(404);
    expect(await gone(first)).toBe(true);
    const { card, game } = await fcGame();
    expect(game.voice).toBeNull();
    expect(card.voice).toBeNull();
    expect((await call('GET', '/api/companions', buyer)).body.find((c: { id: string }) => c.id === card.id).voice).toBeNull();
    // Nothing else about the game moved: same profile, same services, still bookable.
    expect({ ...game, voice: before.game.voice }).toEqual(before.game);
    expect((await call('GET', '/api/player/me/games', player)).body).toEqual(before.services);
    expect((await call('GET', '/api/player/me/games/fc/edit', player)).body.presentation.voiceGreeting).toBeNull();

    expect(await notices()).toEqual([expect.objectContaining({ kind: 'PLAYER_VOICE_REMOVED', preview: expect.stringMatching(/ · Background music$/), read: false })]);
    const logs = await audits();
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ actorUserId: 'local_content_admin', targetId: firstRow.applicationId,
      metadata: { userId: 'local_player_pubg', gameId: 'fc', reason: 'Background music', audioKey: first, durationSec: 6 } });

    // The same request again, a new request, and another admin: all fine, nothing new.
    expect(await remove(content, firstRow.applicationId, { reason: '  Background music  ' }, key)).toEqual(done);
    for (const token of [content, admin]) {
      expect(await remove(token, firstRow.applicationId, { reason: 'Again' })).toEqual({ status: 200, body: { ...done.body, removed: false } });
    }
    expect(await notices()).toHaveLength(1);
    expect(await audits()).toHaveLength(1);
    const detail = PlayerApplicationDetailSchema.parse((await call('GET', base + '/' + firstRow.applicationId, admin)).body);
    expect(detail.presentation.voiceGreeting).toBeNull();
    expect(detail.status).toBe('APPROVED');
  });

  it('lets the companion record again, which goes through review like any other', async () => {
    const second = await voice(7);
    const row = await submit('EDIT_GAME_PROFILE', second);
    expect(await audio(publicVoicePath(second))).toBe(404);
    await approve(row);
    expect(await audio(publicVoicePath(second))).toBe(200);
    expect((await fcGame()).game.voice).toMatchObject({ url: publicVoicePath(second) });

    // A replacement is under review while the approved one is taken down: only the approved one goes.
    const third = await voice(8);
    const pending = await submit('EDIT_GAME_PROFILE', third);
    expect(await remove(admin, row.applicationId, { reason: 'Contact details' })).toMatchObject({ status: 200, body: { removed: true } });
    expect(await audio(publicVoicePath(second))).toBe(404);
    expect(await gone(second)).toBe(true);
    expect(stored(third)).toBe(true);
    expect(await audio(base + '/' + pending.applicationId + '/voice', admin)).toBe(200);
    expect(await audio(ownVoicePath(third), player)).toBe(200);
    const open = PlayerApplicationDetailSchema.parse((await call('GET', base + '/' + pending.applicationId, admin)).body);
    expect(open).toMatchObject({ status: 'PENDING_REVIEW', allowedActions: ['APPROVE', 'REJECT'] });
    expect(open.presentation.voiceGreeting).toEqual({ durationSec: 8, accessPath: base + '/' + pending.applicationId + '/voice' });
    expect((await notices()).map(item => item.preview)).toEqual([expect.stringMatching(/ · Contact details$/), expect.stringMatching(/ · Background music$/)]);

    await approve({ applicationId: pending.applicationId, version: open.version });
    expect(await audio(publicVoicePath(third))).toBe(200);
    // The first application's recording was replaced long ago: still a quiet no-op.
    expect(await remove(admin, firstRow.applicationId)).toMatchObject({ status: 200, body: { removed: false } });
    expect(await audio(publicVoicePath(third))).toBe(200);
    expect(await notices()).toHaveLength(2);
    expect(await audits()).toHaveLength(2);
  });
});
