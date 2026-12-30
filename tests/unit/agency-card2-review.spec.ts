import express from 'express';
import request from 'supertest';
import { describe, it, expect, vi } from 'vitest';
import { AgencyPlayerApplicationSchema } from '../../shared/agency.js';
import { registerPlayerApplicationRoutes } from '../../backend/routes/playerApplications.js';
import type { AppContext } from '../../backend/app/context.js';
import type { ApplicationRow } from '../../backend/domain/playerApplications.js';
import { resolveGamePolicy } from '../../backend/domain/companionProfile.js';

vi.mock('../../backend/storage/playerImages.js', () => ({
  ownedImage: () => true,
  mimeFor: () => 'image/png',
  readPlayerImage: async () => ({ mime: 'image/png', bytes: Buffer.from('private') }),
}));

function fixture() {
  const app = express();
  app.use(express.json());
  const relation = { membershipId: 'm1', agencyId: 'agency', ownerId: 'owner' };
  const row: ApplicationRow = {
    id: 'a1', userId: 'buyer', version: 3, status: 'PENDING_REVIEW', gameName: 'Yalla Ludo', region: 'en',
    submittedAt: 100, membershipId: 'm1', agencyId: 'agency',
    form: {
      type: 'FIRST_PLAYER', gameId: 'ludo', policyVersion: resolveGamePolicy('ludo', 'en')!.policyVersion,
      rulesVersion: 'v1', rulesAccepted: true, gameDetails: { introduction: 'Long enough introduction', screenshotKeys: ['secret'] },
      presentation: { coverImageKey: 'uploads/buyer/player_cover/cover.png', coverIntro: 'Welcome' },
      services: [{ unit: 'hour', unitPrice: 10, name: 'A', description: 'Duo' }],
    },
  };
  const users = ['buyer', 'owner', 'newOwner', 'admin', 'noPermission'].map(id => ({
    id, username: id, role: ['admin', 'noPermission'].includes(id) ? 'ADMIN' : 'USER',
    adminRoleTemplate: 'CONTENT_ADMIN', permissions: id === 'admin' ? ['COMPANION_REVIEW'] : [], region: 'en',
  }));
  const ctx = {
    playerApplications: [row], playerDrafts: [], playerIdempotencyRecords: [],
    auditLogs: [], companions: [], companionGames: [], companionServices: [], gamePolicies: [], users,
    playerMembership: () => relation,
    getUserById: (id: string) => users.find(u => u.id === id),
    authMiddleware: (req: express.Request, _res: express.Response, next: express.NextFunction) => {
      Object.assign(req, { authUserId: req.get('test-user') });
      next();
    },
    requireAdmin: () => (_req: express.Request, res: express.Response) => res.sendStatus(403),
    sendError: (res: express.Response, status: number, code: string) => res.status(status).json({ code }),
    persistState: vi.fn(), appendAuditLog: vi.fn(),
  } as unknown as AppContext;
  registerPlayerApplicationRoutes(app, ctx);
  const path = '/api/player/applications/a1';
  const get = (id: string, url = path) => request(app).get(url).set('Authorization', 'Bearer test').set('test-user', id);
  const act = (id: string, action = 'APPROVE') => request(app)
    .post(path + (action === 'WITHDRAW' ? '/withdraw' : '/decision'))
    .set('test-user', id).set('Idempotency-Key', 'test-key-' + id)
    .send({ action, expectedVersion: 3, reason: 'Not enough detail', source: 'PLATFORM', membershipId: 'forged' });
  return { app, row, relation, ctx, get, act };
}

describe('Card 2 • shared owner/platform decision', () => {
  it('does not rebind to a new membership while verifying uploads', async () => {
    const { app, row, relation, ctx } = fixture();
    ctx.playerApplications.length = 0;
    ctx.playerMembership = vi.fn().mockReturnValueOnce(relation).mockReturnValue({ ...relation, membershipId: 'm2' });
    const result = await request(app).post('/api/player/applications')
      .set('test-user', 'buyer').set('Idempotency-Key', 'test-membership-change').send(row.form);
    expect(result.status).toBe(409);
    expect(result.body.code).toMatch(/VERSION_CONFLICT/);
    expect(ctx.playerApplications).toHaveLength(0);
  });

  it('keeps an owner submission platform-only after a transfer', async () => {
    const { app, row, relation, ctx } = fixture();
    ctx.playerApplications.length = 0;
    relation.ownerId = 'buyer';
    const result = await request(app).post('/api/player/applications')
      .set('test-user', 'buyer').set('Idempotency-Key', 'test-owner-submission').send(row.form);
    expect(result.status).toBe(201);
    const path = '/api/player/applications/' + result.body.applicationId;
    relation.ownerId = 'newOwner';
    expect((await request(app).get(path).set('test-user', 'newOwner')).status).toBe(403);
    expect((await request(app).get(path).set('test-user', 'admin')).status).toBe(200);
  });

  it('scopes the queue and replay to the current owner and original uninterrupted membership', async () => {
    const { get, act, relation, ctx } = fixture();
    const queue = '/api/agencies/agency/player-applications';
    expect((await get('owner', queue)).body.items.map(item => AgencyPlayerApplicationSchema.parse(item))).toHaveLength(1);
    expect((await get('buyer', queue)).status).toBe(403);
    expect((await act('noPermission')).status).toBe(403);
    expect((await act('buyer')).status).toBe(403);
    const evidence = '/api/player/applications/a1/evidence/0';
    const cover = '/api/player/covers/' + encodeURIComponent('uploads/buyer/player_cover/cover.png');
    expect((await get('owner', evidence)).status).toBe(200);
    expect((await get('owner', cover)).status).toBe(200);
    relation.ownerId = 'newOwner';
    expect((await get('owner', evidence)).status).toBe(404);
    expect((await get('owner', cover)).status).toBe(404);
    expect((await get('owner')).status).toBe(403);
    expect((await act('owner')).status).toBe(403);
    expect((await act('newOwner')).body.source).toBe('OWNER');
    relation.membershipId = 'm2';
    expect((await get('newOwner')).status).toBe(403);
    expect((await act('newOwner')).status).toBe(403);
    expect((await get('admin')).status).toBe(200);
    delete ctx.playerMembership;
    expect((await get('newOwner', queue)).status).toBe(403);
  });

  it.each(['APPROVE', 'REJECT'])('limits reviewed screenshots to the current term after %s', async action => {
    const { get, act, relation, ctx } = fixture();
    const path = '/api/player/applications/a1/evidence/0';
    expect((await act('admin', action)).status).toBe(200);
    const check = async (id: string, status: number) => {
      const response = await get(id, path);
      expect(response.status).toBe(status);
      expect(response.headers['cache-control']).toBe('private, no-store');
    };
    await check('owner', 200);
    await check('noPermission', 404);
    relation.ownerId = 'newOwner';
    await check('owner', 404);
    await check('newOwner', 200);
    ctx.playerMembership = vi.fn().mockReturnValueOnce(relation).mockReturnValue(undefined);
    await check('newOwner', 404);
    ctx.playerMembership = () => ({ ...relation, membershipId: 'another-term' });
    await check('newOwner', 404);
    await check('buyer', 200);
    await check('admin', 200);
  });

  it('stops publishing a cover for a suspended player or deleted account', async () => {
    const { ctx, get, act, row } = fixture();
    const cover = '/api/player/covers/' + encodeURIComponent(row.form.presentation.coverImageKey!);
    expect((await act('admin')).status).toBe(200);
    expect((await get('newOwner', cover)).status).toBe(200);
    ctx.companions[0].suspended = true;
    expect((await get('newOwner', cover)).status).toBe(404);
    ctx.companions[0].suspended = false;
    Object.assign(ctx.users[0], { deletion: { status: 'DELETED' } });
    expect((await get('newOwner', cover)).status).toBe(404);
    expect((await get('admin', '/api/player/applications/a1/evidence/0')).status).toBe(404);
  });

  it('does not replace a more recent draft on rejection or decision replay', async () => {
    const { ctx, act } = fixture();
    const draft = { id: 'new', draftId: 'draft', userId: 'buyer', version: 9, savedAt: 999,
      form: { type: 'FIRST_PLAYER' as const, gameId: 'ludo', step: 1 as const, gameDetails: { rank: 'Updated' } } };
    const before = structuredClone(draft);
    ctx.playerDrafts.push(draft);
    expect((await act('admin', 'REJECT')).status).toBe(200);
    expect((await act('admin', 'REJECT')).status).toBe(200);
    expect(ctx.playerDrafts).toEqual([before]);
  });

  it('rolls back publication and the replay key when persistence fails', async () => {
    const { ctx, act, row } = fixture();
    vi.mocked(ctx.persistState).mockImplementationOnce(() => { throw Error('disk unavailable'); });
    expect((await act('owner')).status).toBe(500);
    expect(row.status).toBe('PENDING_REVIEW');
    expect(ctx.companions).toHaveLength(0);
    expect(ctx.companionGames).toHaveLength(0);
    expect(ctx.companionServices).toHaveLength(0);
    expect(ctx.playerIdempotencyRecords).toHaveLength(0);
    expect((await act('admin', 'REJECT')).status).toBe(200);
  });

  it.each(['owner', 'admin', 'buyer'])('serializes competing decisions and withdrawal with %s dispatched first', async first => {
    const { act, ctx, row } = fixture();
    const ids = [first, ...['owner', 'admin', 'buyer'].filter(id => id !== first)];
    const responses = await Promise.all(ids.map(id => act(id, id === 'owner' ? 'APPROVE' : id === 'admin' ? 'REJECT' : 'WITHDRAW')));
    expect(responses.map(r => r.status).sort()).toEqual([200, 409, 409]);
    expect(row.version).toBe(4);
    expect(ctx.persistState).toHaveBeenCalledTimes(1);
    expect(ctx.appendAuditLog).toHaveBeenCalledTimes(1);
    expect(ctx.playerDrafts).toHaveLength(row.status === 'APPROVED' ? 0 : 1);
    for (const rows of [ctx.companions, ctx.companionGames, ctx.companionServices]) {
      expect(rows).toHaveLength(row.status === 'APPROVED' ? 1 : 0);
    }
    if (row.status === 'APPROVED') expect(row.decision?.source).toBe('OWNER');
    if (row.status === 'REJECTED') expect(row.decision?.source).toBe('PLATFORM');
  });
});
