import { payoutEnv, wise } from './payoutFixture.js';
import { binding, seal } from '../../backend/domain/payoutAccount.js';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect } from 'vitest';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local.js';
import { isolatedApp } from './isolatedApp.js';

// A seeded disposable app with one record in every admin queue: a pending
// companion application, a disputed and a cancelled order, a pending review,
// an open risk event, two pending withdrawals and a pending report. buyer1
// holds 100 diamonds. Each call starts a fresh app, so tests can mutate freely.

type Row = { id: string; [key: string]: unknown };

const NOW = Date.now();
export const FIXTURES = {
  pendingCompanion: {
    id: 'fx_cp_pending', userId: 'local_buyer_2', gameName: 'PUBG Mobile', intro: 'fixture',
    hourlyRate: 7, status: 'PENDING_REVIEW', availability: 'OFFLINE', createdAt: NOW, updatedAt: NOW,
  },
  disputedOrder: {
    id: 'fx_order_disputed', userId: 'local_buyer_1', companionId: 'local_cp_pubg', serviceName: 'Duo',
    quantity: 1, unitPrice: 7, totalPrice: 7, status: 'DISPUTED', createdAt: NOW, updatedAt: NOW,
  },
  createdOrder: {
    id: 'fx_order_created', userId: 'local_buyer_1', companionId: 'local_cp_pubg', serviceName: 'Duo',
    quantity: 1, unitPrice: 7, totalPrice: 7, status: 'CANCELLED', createdAt: NOW, updatedAt: NOW,
  },
  review: {
    id: 'fx_review', orderId: 'fx_order_disputed', userId: 'local_buyer_1', companionId: 'local_cp_pubg',
    rating: 5, content: 'fixture review', status: 'PENDING', createdAt: NOW,
  },
  riskEvent: {
    id: 'fx_risk', type: 'HIGH_FREQUENCY_RECHARGE', relatedEntityId: 'local_buyer_1', severity: 'LOW',
    status: 'OPEN', description: 'fixture', createdAt: NOW,
  },
  withdrawal: {
    id: 'fx_withdrawal', userId: 'local_buyer_1', diamondAmount: 60, feeUsd: 0, payoutUsd: 0.4,
    channel: 'BANK', status: 'PENDING', createdAt: NOW,
  },
  withdrawalTooLarge: {
    id: 'fx_withdrawal_large', userId: 'local_buyer_1', diamondAmount: 100_000, feeUsd: 0, payoutUsd: 600,
    channel: 'BANK', status: 'PENDING', createdAt: NOW,
  },
  report: {
    id: 'fx_report', reporterUserId: 'local_buyer_1', targetType: 'USER', targetId: 'local_buyer_2',
    reason: 'fixture', status: 'PENDING', createdAt: NOW,
  },
};

export async function startAdminFixtureApp() {
  const seeded = await isolatedApp({ secondReviewer: true });
  const state = seeded.state();
  await seeded.stop();
  state.companions.push(FIXTURES.pendingCompanion);
  state.orders.push(FIXTURES.disputedOrder, FIXTURES.createdOrder);
  state.reviews.push(FIXTURES.review);
  state.riskEvents.push(FIXTURES.riskEvent);
  const old = process.env.PAYOUT_KEYRING;
  try {
    process.env.PAYOUT_KEYRING = payoutEnv.PAYOUT_KEYRING;
    for (const row of [FIXTURES.withdrawal, FIXTURES.withdrawalTooLarge]) {
      state.withdrawalRequests.push({ ...row, accountSnapshot: seal(JSON.stringify(wise), binding(row)) });
    }
  } finally {
    if (old === undefined) delete process.env.PAYOUT_KEYRING;
    else process.env.PAYOUT_KEYRING = old;
  }
  state.moderationReports.push(FIXTURES.report);
  state.schemaVersion = 14; // Import the synthetic opening balances on restart.
  state.companionGames = [];
  state.companionServices = [];
  state.diamondWallets.local_buyer_1.balance = 100;
  const fixtureDir = mkdtempSync(path.join(tmpdir(), 'le3eb-admin-fixture-'));
  const fixture = path.join(fixtureDir, 'storage.json');
  writeFileSync(fixture, JSON.stringify(state));
  const app = await isolatedApp({ seeded: false, restoreFrom: fixture, env: payoutEnv });

  const call = async (method: string, url: string, token?: string, data?: object) => {
    const response = await fetch(app.origin + url, {
      method, headers: { 'Idempotency-Key': crypto.randomUUID(), 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      ...(data ? { body: JSON.stringify(data) } : {}),
    });
    return { status: response.status, body: await response.json() };
  };
  const login = async (email: string) => {
    const result = await call('POST', '/api/auth/login', undefined, { email, password: LOCAL_SEED_PASSWORD });
    expect(result.status).toBe(200);
    return result.body.token as string;
  };
  const tokens = {
    super: await login('admin@local.le3eb.invalid'),
    content: await login('content-admin@local.le3eb.invalid'),
    buyer: await login('buyer1@local.le3eb.invalid'),
  };
  return {
    app, call, tokens,
    find: (collection: string, id: string): Row => app.state()[collection].find((row: Row) => row.id === id),
    audit: (action: string, targetId: string): Row | undefined =>
      app.state().auditLogs.find((log: Row) => log.action === action && log.targetId === targetId),
    stop: async () => {
      await app.stop();
      rmSync(fixtureDir, { recursive: true, force: true });
    },
  };
}
