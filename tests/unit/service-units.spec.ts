import { describe, expect, it, vi } from 'vitest';
import { createAssetLedgerService, migrateStateToV16 } from '../../backend/domain/assetLedger.js';
import { createOrderFunding } from '../../backend/domain/orderFunding.js';
import { orderServiceFields, serviceEndedAt } from '../../backend/domain/orderView.js';
import { bookableServices, companionServiceUnit } from '../../backend/domain/publicCompanion.js';
import type { CompanionEntity, OrderEntity } from '../../backend/domain/types.js';
import { defaultState } from '../../backend/state/jsonState.js';
import { validateSnapshot } from '../../scripts/pg-import.js';
import { cleanPlayStyle, playStyleLength, playStyleLimit } from '../../shared/gameOptions.js';
import { findCatalogGame, publicPlaylinks, validOptions } from '../../shared/games.js';
import { AdminOperatorPatchSchema, CompanionApplySchema } from '../../shared/schemas.js';
import { normalizeServiceUnit, parseServiceUnit } from '../../shared/serviceUnits.js';

const companion: CompanionEntity = {
  id: 'cp', userId: 'seller', gameName: 'PUBG Mobile', intro: 'Hi', hourlyRate: 7,
  status: 'APPROVED', availability: 'ONLINE', createdAt: 1, updatedAt: 1,
};
const order: OrderEntity = {
  id: 'order-1', userId: 'buyer', companionId: 'cp', serviceName: 'PUBG Mobile',
  quantity: 2, unitPrice: 7, totalPrice: 14, settlementDiamonds: 14, status: 'CREATED', createdAt: 1_000, updatedAt: 1_000,
};

describe('service pricing unit', () => {
  it('knows hour and match, reads older labels, and falls back to hour', () => {
    expect(['hour', 'Hour ', 'hours', '小时'].map(parseServiceUnit)).toEqual(['hour', 'hour', 'hour', 'hour']);
    expect(['match', 'MATCH', 'game', '局'].map(parseServiceUnit)).toEqual(['match', 'match', 'match', 'match']);
    expect([undefined, null, '', 7, 'session', '30min'].map(parseServiceUnit)).toEqual([null, null, null, null, null, null]);
    // Names every JavaScript object inherits are not units.
    for (const inherited of ['constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf', ' Constructor ']) {
      expect(parseServiceUnit(inherited), inherited).toBeNull();
      expect(normalizeServiceUnit(inherited), inherited).toBe('hour');
      expect(AdminOperatorPatchSchema.safeParse({ services: [{ id: 's', name: 'S', unitPrice: 8, unit: inherited }] }).success, inherited).toBe(false);
    }
    expect([undefined, '', 'session', '小时', '局', 'match'].map(normalizeServiceUnit)).toEqual(['hour', 'hour', 'hour', 'hour', 'match', 'match']);
  });

  it('validates the unit on a companion application and on operator-defined services', () => {
    const draft = { gameName: 'PUBG Mobile', intro: 'Hi', hourlyRate: 7 };
    expect(CompanionApplySchema.parse(draft).serviceUnit).toBeUndefined();
    expect(CompanionApplySchema.parse({ ...draft, serviceUnit: 'match' }).serviceUnit).toBe('match');
    for (const serviceUnit of ['Match', 'game', '小时', '', 7]) expect(CompanionApplySchema.safeParse({ ...draft, serviceUnit }).success).toBe(false);
    const service = { id: 's', name: 'Ranked', unitPrice: 8 };
    expect(AdminOperatorPatchSchema.parse({ services: [{ ...service, unit: '小时' }, { ...service, unit: 'match' }] }).services)
      .toEqual([{ ...service, unit: 'hour' }, { ...service, unit: 'match' }]);
    expect(AdminOperatorPatchSchema.safeParse({ services: [{ ...service, unit: 'session' }] }).success).toBe(false);
  });

  it('derives the unit of a companion and of each bookable service, older rows included', () => {
    expect(companionServiceUnit(companion)).toBe('hour');
    expect(bookableServices(companion, 'PUBG Mobile')).toEqual([{ id: 'cp', name: 'PUBG Mobile', unitPrice: 7, unit: 'hour' }]);
    expect(bookableServices({ ...companion, serviceUnit: 'match' }, 'PUBG Mobile')).toEqual([{ id: 'cp', name: 'PUBG Mobile', unitPrice: 7, unit: 'match' }]);
    const legacy = { ...companion, services: [{ id: 'svc_default', name: 'PUBG 陪玩', unitPrice: 7, unit: '小时' }, { id: 'duo', name: 'Duo', unitPrice: 9, unit: '局' }] };
    expect(companionServiceUnit(legacy)).toBe('hour');
    expect(bookableServices(legacy, 'PUBG Mobile').map(service => service.unit)).toEqual(['hour', 'match']);
    // The stored labels are only read differently, never rewritten.
    expect(legacy.services.map(service => service.unit)).toEqual(['小时', '局']);
    expect(companionServiceUnit({ ...legacy, serviceUnit: 'match' })).toBe('match');
  });

  it('keeps both new stored fields inside the strict Postgres import schema', () => {
    const state = defaultState();
    state.users.push({ id: 'seller', username: 'Seller', email: 's@example.invalid', passwordHash: 'h', role: 'PLAYER', createdAt: 1 },
      { id: 'buyer', username: 'Buyer', email: 'b@example.invalid', passwordHash: 'h', role: 'USER', createdAt: 1 });
    state.companions.push({ ...companion, serviceUnit: 'match' });
    state.orders.push({ ...order, serviceUnit: 'match', startedAt: 2_000, serviceEndedAt: 3_000 });
    expect(() => validateSnapshot(state)).not.toThrow();
  });
});

describe('order service window', () => {
  function fixture() {
    const state = { ...defaultState(),
      orders: [] as OrderEntity[], walletTransactions: [], diamondWallets: {}, couponGrants: [], auditLogs: [],
      wallets: { buyer: { userId: 'buyer', balance: 100, lastUpdated: 1_000 } },
      riskEvents: [], createRiskEvent: vi.fn(), persistState: vi.fn(), appendAuditLog: vi.fn(),
    };
    migrateStateToV16(state);
    const ctx = { ...state, ledger: createAssetLedgerService(state, () => ctx.persistState()) };
    return { ctx, funding: createOrderFunding(ctx) };
  }
  function inService(funding: ReturnType<typeof createOrderFunding>, id: string) {
    const held = funding.reserve({ ...order, id });
    const accepted = funding.accept(held, 2_000);
    return funding.confirmStart(funding.confirmStart(accepted, 'buyer', 3_000), 'companion', 4_000);
  }

  it('stamps the end of service on every way out of IN_SERVICE, once', () => {
    const { ctx, funding } = fixture();
    const started = inService(funding, 'proof');
    expect(started).toMatchObject({ status: 'IN_SERVICE', startedAt: 4_000 });
    expect(started.serviceEndedAt).toBeUndefined();
    const awaiting = funding.submitCompletion(started, { id: 'p', mime: 'image/png', submittedAt: 5_000 });
    expect(awaiting).toMatchObject({ status: 'AWAITING_COMPLETION', serviceEndedAt: 5_000 });
    // Later steps (buyer confirmation, dispute, operator settlement) keep the time the service actually ended.
    expect(funding.disputeService(awaiting, 'Not what we agreed', [], 6_000).serviceEndedAt).toBe(5_000);
    expect(funding.complete(ctx.orders.find(row => row.id === 'proof')!, 'seller', 7_000, 'admin')).toMatchObject({ completedAt: 7_000, serviceEndedAt: 5_000 });

    expect(funding.complete(inService(funding, 'direct'), 'seller', 8_000)).toMatchObject({ status: 'COMPLETED', serviceEndedAt: 8_000 });
    expect(funding.disputeService(inService(funding, 'in-service-dispute'), 'Issue mid-match', [], 8_500)).toMatchObject({ status: 'DISPUTED', serviceEndedAt: 8_500, serviceDisputedAt: 8_500 });
    expect(funding.cancel(inService(funding, 'stopped'), 'COMPANION_STOPPED', 9_000)).toMatchObject({ status: 'CANCELLED', serviceEndedAt: 9_000 });
    expect(funding.cancel(inService(funding, 'operator'), 'ADMIN_CANCELLED', 10_000, 'admin')).toMatchObject({ serviceEndedAt: 10_000 });
  });

  it('never records an end for an order that did not start, and restores the order if saving fails', () => {
    const { ctx, funding } = fixture();
    const held = funding.reserve({ ...order, id: 'pending' });
    expect(funding.cancel(held, 'REJECTED', 2_000).serviceEndedAt).toBeUndefined();
    const accepted = funding.accept(funding.reserve({ ...order, id: 'accepted' }), 2_000);
    expect(funding.cancel(accepted, 'CANCELLED', 3_000).serviceEndedAt).toBeUndefined();

    const started = inService(funding, 'failing');
    vi.mocked(ctx.persistState).mockImplementationOnce(() => { throw new Error('write failed'); });
    expect(() => funding.cancel(started, 'COMPANION_STOPPED', 9_000)).toThrow('write failed');
    const stored = ctx.orders.find(row => row.id === 'failing')!;
    expect(stored.status).toBe('IN_SERVICE');
    expect(stored.serviceEndedAt).toBeUndefined();
  });

  it('reports the service window with nulls, deriving the end for orders saved before it was stored', () => {
    expect(orderServiceFields(order)).toEqual({ serviceUnit: 'hour', serviceStartedAt: null, serviceEndedAt: null });
    expect(orderServiceFields({ ...order, serviceUnit: '局', status: 'IN_SERVICE', startedAt: 2_000 }))
      .toEqual({ serviceUnit: 'match', serviceStartedAt: 2_000, serviceEndedAt: null });
    const started = { ...order, startedAt: 2_000 };
    expect(serviceEndedAt({ ...started, serviceEndedAt: 2_500, completedAt: 9_000 })).toBe(2_500);
    expect(serviceEndedAt({ ...started, completionProof: { id: 'p', mime: 'image/png', submittedAt: 3_000 }, completedAt: 9_000 })).toBe(3_000);
    expect(serviceEndedAt({ ...started, completedAt: 4_000 })).toBe(4_000);
    expect(serviceEndedAt({ ...started, cancelledAt: 5_000 })).toBe(5_000);
    // Cancelled before the service began: there is no service window at all.
    expect(serviceEndedAt({ ...order, cancelledAt: 5_000 })).toBeNull();
  });
});

describe('free-text play style', () => {
  const pubg = findCatalogGame('pubg')!;
  const fc = findCatalogGame('fc')!;

  it('cleans invisible characters and whitespace and counts characters, not bytes', () => {
    expect(cleanPlayStyle('  Rush\t\n B  ')).toBe('Rush B');
    expect(cleanPlayStyle('a\u200B\u202Eb\u0000c\uFEFF')).toBe('ab c');
    expect(cleanPlayStyle(' \u200B\u00AD ')).toBe('');
    expect(cleanPlayStyle('é')).toBe('é');
    expect(playStyleLength('😀'.repeat(20))).toBe(playStyleLimit);
    expect(playStyleLength('هجوم سريع')).toBe(9);
  });

  it('keeps the joiners and variation selectors that emoji and Persian need, and nothing else invisible', () => {
    const family = '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}\u200D\u{1F466}';
    const heart = '\u2764\uFE0F';
    const keycap = '1\uFE0F\u20E3';
    const persian = '\u0645\u06CC\u200C\u062E\u0648\u0627\u0647\u0645'; // می‌خواهم, with a zero-width non-joiner
    for (const kept of [family + ' team', heart, keycap, heart + '\u200D\u{1F525}', persian, '\u{1F44D}\u{1F3FD}']) {
      expect(cleanPlayStyle(kept), kept).toBe(kept);
      expect(cleanPlayStyle(`  \u200B${kept}\u2060\t`), kept).toBe(kept);
    }
    // Control, bidirectional-override and other invisible characters still go.
    expect(cleanPlayStyle(`a\u0000\u202E\u200B\u2060\uFEFF\u00AD\u{E0041}b ${heart}`)).toBe(`a b ${heart}`);
    // A joiner or selector with nothing to act on is dropped, so invisible-only input is still empty.
    for (const empty of ['\u200D', '\u200C\u200C', '\uFE0F', ' \u200D\uFE0F \u200C ', '\u200B\u200D\u2060']) expect(cleanPlayStyle(empty), JSON.stringify(empty)).toBe('');
    expect(cleanPlayStyle('\u200Da\u200D\u200D\u200Db\u200C \uFE0Fc\uFE0F\uFE0F\u200D')).toBe('a\u200Db c\uFE0F');
    // The limit counts code points, kept joiners and selectors included.
    expect(playStyleLength(family)).toBe(7);
    expect(playStyleLength(keycap)).toBe(3);
    expect(validOptions(pubg, { style: family + family + ' squad' })).toEqual({ style: family + family + ' squad' });
    expect(validOptions(pubg, { style: family + family + family })).toEqual({});
  });

  it('keeps any style up to 20 characters on every game and drops longer ones', () => {
    expect(validOptions(pubg, { style: 'Sneaky flanker', rank: 'Gold' })).toEqual({ rank: 'Gold', style: 'Sneaky flanker' });
    expect(validOptions(fc, { style: ' Tiki-taka ' })).toEqual({ style: 'Tiki-taka' });
    expect(validOptions(pubg, { style: 'x'.repeat(20) })).toEqual({ style: 'x'.repeat(20) });
    expect(validOptions(pubg, { style: 'x'.repeat(21) })).toEqual({});
    expect(validOptions(pubg, { style: '   ' })).toEqual({});
    // Other fields are still fixed choices.
    expect(validOptions(pubg, { rank: 'Iron', role: 'Sniper' })).toEqual({ role: 'Sniper' });
  });

  it('still reads every value of the old fixed style list', () => {
    for (const style of ['Aggressive', 'Steady', 'Team-player', 'Carry']) {
      expect(publicPlaylinks([{ id: 'pubg', gameName: 'PUBG Mobile', posterUrl: '', nickname: 'Nova', style }])[0].style).toBe(style);
    }
    expect(pubg.options?.style).toEqual(['Aggressive', 'Steady', 'Team-player', 'Carry']);
  });
});
