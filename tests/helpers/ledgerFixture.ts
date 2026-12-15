import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { seedLocal } from '../../scripts/seed-local.js';
import { createAssetLedgerService } from '../../backend/domain/assetLedger.js';
import { createAccountDeletion, COOLING_MS } from '../../backend/domain/accountDeletion.js';
import type { PersistedState } from '../../backend/domain/types.js';
import { isolatedApp } from './isolatedApp.js';

export async function ledgerFixture(client = false, pendingReview = false, includeReward = false) {
  const root = mkdtempSync(path.join(tmpdir(), 'ledger-v15-'));
  const file = path.join(root, 'storage.json');
  try {
    await seedLocal(file, { NODE_ENV: 'test', LE3EB_LOCAL_SEED: '1' }, true);
    const state: PersistedState = JSON.parse(readFileSync(file, 'utf8'));
    const service = createAssetLedgerService(state, () => {});
    const deletion = createAccountDeletion(state, () => {});
    const now = Date.now();
    for (const [index, userId] of ['local_buyer_1','local_buyer_2'].entries()) {
      const rechargeOrderId = 'purchase-' + index;
      const orderId = 'completed-' + index;
      const timestamp = now - COOLING_MS - 30000;
      state.rechargeOrders.push({ id: rechargeOrderId, transactionId: 'receipt-' + index, userId, status: 'SUCCESS',
        coins: 100, amount: 2, packageId: 'usd_2', paymentMethod: 'APPLE_PAY', timestamp });
      service.recordRecharge({ userId, amount: 100, rechargeOrderId, description: 'Recharge', timestamp });
      state.orders.push({ id: orderId, userId, companionId: 'local_cp_pubg', serviceName: 'PUBG', quantity: 1, unitPrice: 80,
        totalPrice: 80, status: 'COMPLETED', createdAt: timestamp + 1, settlementDone: true, settlementDiamonds: 80 });
      service.recordOrderComplete({ buyerUserId: userId, companionUserId: 'local_player_pubg', orderId,
        totalPrice: 80, held: false, settlementDiamonds: 80, timestamp: timestamp + 2 });
      if (includeReward) service.recordRewardGrant({ userId, rewardId: 'reward-' + index, amount: 30, linkedRechargeOrderId: rechargeOrderId,
        timestamp: timestamp + 3, description: 'Reward' });
      if (!index && pendingReview) {
        try { deletion.request(userId, false, now, undefined, '0'.repeat(64)); }
        catch (error) {
          if (!(error instanceof Error) || error.message !== 'DELETION_ASSETS_CHANGED') throw error;
        }
      }
      if (index) {
        deletion.request(userId, false, now - COOLING_MS - 1);
        service.recordRefundClawback({ userId, rechargeOrderId, amount: 100, description: 'Refund', timestamp: now - 1000 });
        state.rechargeOrders[index].status = 'REFUNDED';
        deletion.executeDue(now);
      }
    }
    writeFileSync(file, JSON.stringify(state));
    return await isolatedApp({ client, restoreFrom: file, seeded: false, startupTimeoutMs: 60000,
      env: { MONEY_POLICY_JSON: JSON.stringify({ coinsPerUsd: 50, rechargeAmountsUsd: [1,2,5,10] }) } });
  } finally { rmSync(root, { recursive: true, force: true }); }
}
