import { createHash, randomUUID } from 'node:crypto';
import type { PersistedState, UserEntity } from './types.js';

export const COOLING_MS = 7 * 24 * 60 * 60 * 1000;
export const unavailableForBusiness = (user: UserEntity | undefined) => !user || Boolean(user.deletion);

// Restore recursively: route registrars retain references to collections and rows.
function restore(target: object, snapshot: object) {
  const current = target as Record<string, unknown>;
  const previous = snapshot as Record<string, unknown>;
  for (const key of Object.keys(current)) if (!(key in previous)) delete current[key];
  for (const key of Object.keys(snapshot)) {
    const value = previous[key], existing = current[key];
    if (value && typeof value === 'object' && existing && typeof existing === 'object' &&
      Array.isArray(value) === Array.isArray(existing)) restore(existing, value);
    else current[key] = structuredClone(value);
  }
  if (Array.isArray(target) && Array.isArray(snapshot)) target.length = snapshot.length;
}

export function createAccountDeletion(state: PersistedState, persist: () => void) {
  const userFor = (id: string) => {
    const user = state.users.find(row => row.id === id);
    if (!user) throw Error('DELETION_USER_NOT_FOUND');
    return user;
  };
  const preview = (id: string) => {
    const wallet = state.wallets[id];
    // Contract from wallet branch 77e71f5; no invented historical provenance.
    const balance = wallet?.balance ?? 0;
    const giftedBalance = wallet?.giftedBalance ?? 0;
    const diamonds = state.diamondWallets[id]?.balance ?? 0;
    return { purchasedBalance: balance - giftedBalance, giftedBalance, diamonds,
      frozenCoins: wallet?.frozenCoins ?? 0 };
  };
  const check = (id: string) => {
    const companionIds = new Set(state.companions.filter(c => c.userId === id).map(c => c.id));
    if (state.orders.some(o => (o.userId === id || companionIds.has(o.companionId)) &&
      (!['COMPLETED', 'CANCELLED'].includes(o.status) || o.fundingStatus === 'HELD' ||
        (o.status === 'COMPLETED' && !o.settlementDone)))) throw Error('DELETION_PENDING_ORDER');
    if (state.withdrawalRequests.some(w => w.userId === id && w.status === 'PENDING')) throw Error('DELETION_PENDING_WITHDRAWAL');
    if (state.rechargeOrders.some(r => r.userId === id && ['PENDING', 'PAID'].includes(r.status))) throw Error('DELETION_PENDING_PAYMENT');
    const balances = preview(id);
    if (balances.frozenCoins !== 0) throw Error('DELETION_HELD_FUNDS');
    if (Object.values(balances).some(value => !Number.isFinite(value) || value < 0)) throw Error('DELETION_INVALID_FUNDS');
    return balances;
  };
  const atomic = <T>(action: () => T) => {
    const snapshot = structuredClone(state);
    try { const result = action(); persist(); return result; }
    catch (error) { restore(state, snapshot); throw error; }
  };
  const audit = (id: string, action: string, requestId: string, now: number) => {
    const prevHash = state.auditLogs[0]?.hash || 'GENESIS';
    const metadata = { requestId };
    const hash = createHash('sha256').update(`${prevHash}:${id}:${action}:user:${id}:${now}:${JSON.stringify(metadata)}`).digest('hex');
    state.auditLogs.unshift({ id: 'audit_' + randomUUID(), actorUserId: id, action, targetType: 'user', targetId: id,
      metadata, timestamp: now, prevHash, hash });
  };
  const request = (id: string, abandonDiamonds: boolean, now = Date.now(), expectedDiamonds?: number) => atomic(() => {
    const user = userFor(id);
    if (user.deletion) throw Error('DELETION_ALREADY_REQUESTED');
    if (user.role === 'ADMIN' || (user.accountStatus && user.accountStatus !== 'ACTIVE')) throw Error('DELETION_ACCOUNT_RESTRICTED');
    const balances = check(id);
    if (expectedDiamonds !== undefined && expectedDiamonds !== balances.diamonds) throw Error('DELETION_BALANCE_CHANGED');
    if (balances.diamonds > 0 && !abandonDiamonds) throw Error('DELETION_DIAMOND_CONFIRMATION');
    user.deletion = { requestId: randomUUID(), requestedAt: now, executeAfter: now + COOLING_MS, confirmedDiamonds: balances.diamonds };
    user.authVersion = (user.authVersion ?? 0) + 1;
    for (const [token, session] of Object.entries(state.sessions)) if (session.userId === id) delete state.sessions[token];
    audit(id, 'ACCOUNT_DELETION_REQUESTED', user.deletion.requestId, now);
    return user.deletion;
  });
  const cancel = (id: string, requestId: string, now = Date.now()) => atomic(() => {
    const user = userFor(id);
    if (!user.deletion || user.deletion.requestId !== requestId || user.deletion.anonymizedAt || now >= user.deletion.executeAfter) {
      throw Error('DELETION_CANCELLATION_EXPIRED');
    }
    delete user.deletion;
    audit(id, 'ACCOUNT_DELETION_CANCELLED', requestId, now);
  });
  const executeDue = (now = Date.now()) => {
    let count = 0;
    for (const user of state.users) {
      const deletion = user.deletion;
      if (!deletion || deletion.anonymizedAt || deletion.executeAfter > now) continue;
      try { if (check(user.id).diamonds !== deletion.confirmedDiamonds) continue; } catch { continue; }
      atomic(() => {
        const balances = check(user.id);
        for (const [currency, amount] of [['COIN', state.wallets[user.id]?.balance ?? 0], ['DIAMOND', balances.diamonds]] as const) {
          if (amount > 0) state.walletTransactions.unshift({ id: `forfeit_${deletion.requestId}_${currency}`, userId: user.id,
            type: 'ACCOUNT_FORFEIT', currency, amount: -amount, balanceAfter: 0,
            ...(currency === 'COIN' ? { giftedAmount: -balances.giftedBalance, giftedBalanceAfter: 0 } : {}),
            referenceId: deletion.requestId, timestamp: now, description: 'Account closure forfeiture' });
        }
        const wallet = state.wallets[user.id];
        if (wallet) {
          wallet.balance = 0;
          if ('giftedBalance' in wallet) wallet.giftedBalance = 0;
          wallet.lastUpdated = now;
        }
        if (state.diamondWallets[user.id]) Object.assign(state.diamondWallets[user.id], { balance: 0, lastUpdated: now });
        deletion.forfeited = { purchasedCoins: balances.purchasedBalance, giftedCoins: balances.giftedBalance, diamonds: balances.diamonds };
        deletion.anonymizedAt = now;
        // Structured identity is removed; chat free text and external replicas need separately approved handling.
        deletion.retentionReviewRequired = true;
        deletion.avatarCleanupPending = true;
        const tombstone: UserEntity = { id: user.id, username: 'Deleted account', email: `deleted-${randomUUID()}@deleted.invalid`,
          passwordHash: '', role: 'USER', createdAt: user.createdAt, accountStatus: 'FROZEN', authVersion: user.authVersion, deletion };
        for (const key of Object.keys(user)) Reflect.deleteProperty(user, key);
        Object.assign(user, tombstone);
        for (const companion of state.companions.filter(c => c.userId === user.id)) {
          companion.intro = ''; companion.services = []; companion.rejectionReason = undefined; companion.availability = 'OFFLINE';
        }
        for (const conversation of state.conversations) {
          conversation.messages = conversation.messages.map(message => message.senderId === user.id
            ? { sequence: message.sequence, senderId: message.senderId, content: '', createdAt: message.createdAt, deletedAt: now }
            : message);
        }
        for (const [token, session] of Object.entries(state.sessions)) if (session.userId === user.id) delete state.sessions[token];
        delete state.dailyRechargeLimits[user.id];
        audit(user.id, 'ACCOUNT_PROFILE_ANONYMIZED', deletion.requestId, now);
      });
      count++;
    }
    return count;
  };
  let cleaning = false;
  const cleanupAvatars = async (purge: (id: string) => Promise<void>) => {
    if (cleaning) return;
    cleaning = true;
    let failed = false;
    try {
      for (const user of state.users) {
        const deletion = user.deletion;
        if (!deletion?.anonymizedAt || !deletion.avatarCleanupPending) continue;
        try {
          await purge(user.id);
          atomic(() => { deletion.avatarCleanupPending = false; });
        } catch { failed = true; }
      }
    } finally { cleaning = false; }
    if (failed) throw Error('Avatar cleanup incomplete');
  };
  return { preview, check, request, cancel, executeDue, cleanupAvatars };
}
