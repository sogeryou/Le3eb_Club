import { closeLeave } from './agencyLeave.js';
import { createAssetLedgerService } from './assetLedger.js';
import { createHash, randomUUID } from 'node:crypto';
import type { PersistedState, UserEntity } from './types.js';
import { appendLifecycleAudit } from './lifecycleAudit.js';
import { logger } from '../logging/logger.js';

export const COOLING_MS = 7 * 24 * 60 * 60 * 1000;
export const unavailableForBusiness = (user: UserEntity | undefined) => !user || Boolean(user.deletion);

// Restore recursively: route registrars retain references to collections and rows.
function restore(target: object, snapshot: object) {
  // Policy snapshots are immutable and never changed by this lifecycle. Keep their original references.
  if (Object.isFrozen(target)) return;
  const current = target as Record<string, unknown>;
  const previous = snapshot as Record<string, unknown>;
  for (const key of Object.keys(current)) if (!(key in previous)) delete current[key];
  for (const key of Object.keys(snapshot)) {
    const value = previous[key], existing = current[key];
    if (value && typeof value === 'object' && existing && typeof existing === 'object' &&
      Array.isArray(value) === Array.isArray(existing)) {
      if (Object.isFrozen(existing)) {
        if (JSON.stringify(existing) !== JSON.stringify(value)) current[key] = structuredClone(value);
      } else {
        restore(existing, value);
      }
    }
    else current[key] = structuredClone(value);
  }
  if (Array.isArray(target) && Array.isArray(snapshot)) target.length = snapshot.length;
}

/** All-or-nothing state change: one persist on success, in-place rollback on failure. */
export function createAtomic(state: PersistedState, persist: () => void) {
  return <T>(action: () => T) => {
    const snapshot = structuredClone(state);
    try { const result = action(); persist(); return result; }
    catch (error) { restore(state, snapshot); throw error; }
  };
}

/** One-way reference to a banned device, kept so the ban can be expired after the account is closed. */
export const deviceBanKey = (deviceId: string) => createHash('sha256').update('device-ban:' + deviceId).digest('hex');

export function createAccountDeletion(state: PersistedState, persist: () => void) {
  const userFor = (id: string) => {
    const user = state.users.find(row => row.id === id);
    if (!user) throw Error('DELETION_USER_NOT_FOUND');
    return user;
  };
  const preview = (id: string, now = Date.now()) => {
    const wallet = state.wallets[id];
    // Contract from wallet branch 77e71f5; no invented historical provenance.
    const balance = wallet?.balance ?? 0;

    const diamonds = state.diamondWallets[id]?.balance ?? 0;
    const pendingRegionRequests = (state.regionRequests ?? [])
      .filter(r => r.userId === id && r.status === 'PENDING' && r.expiresAt > now)
      .map(r => r.id)
      .sort();
    // Exclude derived v15 fields so upgrading a pending v14 request does not change its revision.
    const legacyWallet = wallet && { ...wallet };
    if (legacyWallet) {
      delete legacyWallet.availableCoins;
      delete legacyWallet.frozenCoins;
      delete legacyWallet.purchasedAvailable;
      delete legacyWallet.recoverableDebt;
      delete legacyWallet.frozenPurchased;
      delete legacyWallet.frozenGifted;
    }
    const revision = createHash('sha256').update(JSON.stringify({ wallet: legacyWallet, diamonds: state.diamondWallets[id],
      orders: state.orders.filter(o => o.userId === id || state.companions.some(c => c.id === o.companionId && c.userId === id))
        .map(o => [o.id, o.status, o.settlementDone, o.fundingStatus]),
      pendingWithdrawals: state.withdrawalRequests.filter(w => w.userId === id && (w.status === 'PENDING' || w.status === 'IN_TRANSIT' || (w.status === 'APPROVED' && (state.diamondWallets[id]?.frozenBalance ?? 0) > 0))).map(w => w.id),
      pendingRecharges: state.rechargeOrders.filter(r => r.userId === id && ['PENDING', 'PAID'].includes(r.status)).map(r => r.id),
      ...(pendingRegionRequests.length ? { pendingRegionRequests } : {}),
    })).digest('hex');
    return { balance, diamonds, revision,
      frozenCoins: wallet?.frozenCoins ?? 0 };
  };
  const hasDebt = (id: string, balances = preview(id)) =>
    balances.balance < 0 || (state.wallets[id]?.recoverableDebt ?? 0) > 0 ||
    Boolean(state.debtObligations?.some(d => d.userId === id && d.remainingAmount > 0));
  // Deletion itself disables the ordinary permission resolver during cooling.
  const isAgencyOwner = (id: string) => state.agencies?.some(a => a.status === 'ACTIVE' && a.ownerId === id);
  const check = (id: string, now = Date.now()) => {
    if (isAgencyOwner(id)) throw Error('DELETION_AGENCY_OWNER');
    const balances = preview(id, now);
    if (hasDebt(id, balances)) throw Error('DELETION_BLOCKED_BY_DEBT');
    const companionIds = new Set(state.companions.filter(c => c.userId === id).map(c => c.id));
    if (state.orders.some(o => (o.userId === id || companionIds.has(o.companionId)) &&
      (!['COMPLETED', 'CANCELLED'].includes(o.status) || o.fundingStatus === 'HELD' ||
        (o.status === 'COMPLETED' && !o.settlementDone)))) throw Error('DELETION_PENDING_ORDER');
    if (state.withdrawalRequests.some(w => w.userId === id && (w.status === 'PENDING' || w.status === 'IN_TRANSIT' || (w.status === 'APPROVED' && (state.diamondWallets[id]?.frozenBalance ?? 0) > 0)))) throw Error('DELETION_PENDING_WITHDRAWAL');
    if (state.rechargeOrders.some(r => r.userId === id && ['PENDING', 'PAID'].includes(r.status))) throw Error('DELETION_PENDING_PAYMENT');
    if ((state.regionRequests ?? []).some(r => r.userId === id && r.status === 'PENDING' && r.expiresAt > now)) {
      throw Error('DELETION_PENDING_REGION_CHANGE');
    }
    if (balances.frozenCoins !== 0 || (state.diamondWallets[id]?.frozenBalance ?? 0) > 0) throw Error('DELETION_HELD_FUNDS');
    if ([balances.balance, balances.diamonds, balances.frozenCoins]
      .some(value => !Number.isFinite(value) || value < 0)) throw Error('DELETION_INVALID_FUNDS');
    return balances;
  };
  const atomic = createAtomic(state, persist);
  const audit = (id: string, action: string, requestId: string, now: number) => {
    appendLifecycleAudit(state, id, action, 'user', id, { requestId }, now);
  };
  const snapshotFor = (id: string, now = Date.now()) => {
    const balances = preview(id, now);
    return { coins: balances.balance,
      diamonds: balances.diamonds, revision: balances.revision };
  };
  const conflict = (id: string, phase: 'REQUEST' | 'EXECUTION', reason: string, expectedRevision: string, now: number) => {
    const user = userFor(id);
    if (user.deletionReview) return;
    atomic(() => {
      const riskEventId = 'risk_' + randomUUID();
      const observedRevision = preview(id, now).revision;
      user.deletionReview = { phase, reason, expectedRevision, observedRevision, createdAt: now, riskEventId,
        ...(user.deletion ? { requestId: user.deletion.requestId } : {}) };
      state.riskEvents.unshift({ id: riskEventId, type: 'ACCOUNT_DELETION_CONFLICT', relatedEntityId: id,
        severity: 'HIGH', status: 'OPEN', description: reason, createdAt: now });
      appendLifecycleAudit(state, id, 'ACCOUNT_DELETION_CONFLICT', 'user', id,
        { phase, reason, expectedRevision, observedRevision, riskEventId }, now);
    });
    logger.warn({ userId: id, phase, reason }, 'account_deletion_manual_review_required');
  };
  const request = (id: string, abandonDiamonds: boolean, now = Date.now(), expectedDiamonds?: number, expectedRevision?: string) => {
    try { return atomic(() => {
    const user = userFor(id);
    if (user.deletion) throw Error('DELETION_ALREADY_REQUESTED');
    if (user.role === 'ADMIN') throw Error('DELETION_ACCOUNT_RESTRICTED');
    if (user.deletionReview) throw Error('DELETION_MANUAL_REVIEW_REQUIRED');
    const balances = check(id, now);
    if (expectedRevision !== undefined && expectedRevision !== balances.revision) throw Error('DELETION_ASSETS_CHANGED');
    if (expectedDiamonds !== undefined && expectedDiamonds !== balances.diamonds) throw Error('DELETION_BALANCE_CHANGED');
    if (balances.diamonds > 0 && !abandonDiamonds) throw Error('DELETION_DIAMOND_CONFIRMATION');
    user.deletion = { requestId: randomUUID(), requestedAt: now, executeAfter: now + COOLING_MS,
      confirmedDiamonds: balances.diamonds, assetSnapshot: snapshotFor(id, now) };
    user.authVersion = (user.authVersion ?? 0) + 1;
    for (const [token, session] of Object.entries(state.sessions)) if (session.userId === id) delete state.sessions[token];
    audit(id, 'ACCOUNT_DELETION_REQUESTED', user.deletion.requestId, now);
    return user.deletion;
    }); } catch (error) {
      if (error instanceof Error && error.message === 'DELETION_ASSETS_CHANGED') conflict(id, 'REQUEST', error.message, expectedRevision!, now);
      throw error;
    }
  };
  const cancel = (id: string, requestId: string, now = Date.now()) => atomic(() => {
    const user = userFor(id);
    if (!user.deletion || user.deletion.requestId !== requestId || user.deletion.anonymizedAt || now >= user.deletion.executeAfter) {
      throw Error('DELETION_CANCELLATION_EXPIRED');
    }
    delete user.deletion;
    if (user.deletionReview) {
      const event = state.riskEvents.find(row => row.id === user.deletionReview?.riskEventId);
      if (event) { event.status = 'RESOLVED'; event.resolvedAt = now; }
      delete user.deletionReview;
    }
    audit(id, 'ACCOUNT_DELETION_CANCELLED', requestId, now);
  });
  const executeDue = (now = Date.now()) => {
    let count = 0;
    for (const user of state.users) {
      const deletion = user.deletion;
      if (!deletion || deletion.anonymizedAt || deletion.executeAfter > now || user.deletionReview) continue;
      try {
        const balances = check(user.id, now);
        if (!deletion.assetSnapshot || balances.revision !== deletion.assetSnapshot.revision || balances.diamonds !== deletion.confirmedDiamonds) {
          conflict(user.id, 'EXECUTION', 'DELETION_ASSETS_CHANGED', deletion.assetSnapshot?.revision ?? 'missing', now); continue;
        }
      } catch (error) {
        conflict(user.id, 'EXECUTION', (error as Error).message, deletion.assetSnapshot?.revision ?? 'missing', now); continue;
      }
      atomic(() => {
        const balances = check(user.id, now);
        createAssetLedgerService(state, persist).recordAccountForfeit({
          userId: user.id, requestId: deletion.requestId, timestamp: now,
        }, { persist: false });
        deletion.forfeited = { coins: balances.balance, diamonds: balances.diamonds };
        deletion.anonymizedAt = now;
        // Structured identity is removed; chat free text and external replicas need separately approved handling.
        deletion.retentionReviewRequired = true;
        deletion.avatarCleanupPending = true;
        // The device ID is removed below; keep only a one-way reference while a ban on it exists.
        if (user.deviceId && state.deviceBans.some(ban => ban.deviceId === user.deviceId)) {
          deletion.retention = { ...deletion.retention, deviceBanKeys: [deviceBanKey(user.deviceId)] };
        }
        const tombstone: UserEntity = { id: user.id, username: 'Deleted account', email: `deleted-${randomUUID()}@deleted.invalid`,
          passwordHash: '', role: 'USER', createdAt: user.createdAt, accountStatus: 'FROZEN', authVersion: user.authVersion,
          ...(user.tokenEpoch !== undefined ? { tokenEpoch: user.tokenEpoch } : {}),
          ...(user.region ? { region: user.region } : {}), deletion };
        for (const key of Object.keys(user)) Reflect.deleteProperty(user, key);
        Object.assign(user, tombstone);
        anonymizeAgencyData(state, user.id, now);
        for (const companion of state.companions.filter(c => c.userId === user.id)) {
          companion.intro = ''; companion.services = []; companion.rejectionReason = undefined; companion.availability = 'OFFLINE';
        }
        // Keep collection references held by the routes, discard private forms and evidence links.
        for (const collection of [state.playerApplications, state.playerDrafts]) {
          if (!collection) continue;
          for (let i = collection.length - 1; i >= 0; i--) {
            if (collection[i].userId === user.id) collection.splice(i, 1);
          }
        }
        for (const game of (state.companionGames ?? []).filter(g => g.userId === user.id)) {
          game.introduction = '';
          game.coverIntro = '';
          delete game.coverUrl;
          delete game.coverImageKey;
          delete game.gameAccountId;
          delete game.latestRejectionReason;
          delete game.voiceGreeting;
          game.status = 'REMOVED';
          game.removedAt = now;
          game.updatedAt = now;
        }
        for (const service of (state.companionServices ?? []).filter(s => s.userId === user.id)) {
          service.description = '';
          service.listed = false;
          service.deletedAt = service.deletedAt ?? now;
          service.updatedAt = now;
        }
        for (const conversation of state.conversations) {
          conversation.messages = conversation.messages.map(message => message.senderId === user.id
            ? { sequence: message.sequence, senderId: message.senderId, content: '', createdAt: message.createdAt, deletedAt: now }
            : message);
        }
        deletion.communityMediaIds = [];
        for (const post of state.communityPosts) {
          if (post.favoritedBy) post.favoritedBy = post.favoritedBy.filter(id => id !== user.id);
          if (post.userId === user.id) {
            delete post.favoritedBy;
            if (post.imageMimes.length) deletion.communityMediaIds.push(post.id);
            post.content = ''; post.clientId = ''; post.imageMimes = []; post.accountDeletedAt = now;
          }
          for (const comment of post.comments) if (comment.userId === user.id) {
            comment.content = ''; comment.clientId = ''; comment.accountDeletedAt = now;
          }
        }
        for (const row of state.reviews) if (row.userId === user.id) { row.content = ''; row.accountDeletedAt = now; }
        for (const [token, session] of Object.entries(state.sessions)) if (session.userId === user.id) delete state.sessions[token];
        delete state.dailyRechargeLimits[user.id];
        audit(user.id, 'ACCOUNT_PROFILE_ANONYMIZED', deletion.requestId, now);
      });
      count++;
    }
    return count;
  };
  const review = (id: string, actor: string, observedRevision: string, now = Date.now()) => atomic(() => {
    const user = userFor(id), item = user.deletionReview;
    if (!item || user.deletion?.anonymizedAt) throw Error('DELETION_REVIEW_NOT_FOUND');
    if (preview(id, now).revision !== observedRevision) throw Error('DELETION_REVIEW_STALE');
    if (item.phase === 'EXECUTION') {
      check(id, now);
      if (snapshotFor(id, now).revision !== user.deletion?.assetSnapshot.revision) throw Error('DELETION_RECONCILIATION_REQUIRED');
    }
    const event = state.riskEvents.find(row => row.id === item.riskEventId);
    if (event) Object.assign(event, { status: 'RESOLVED', resolvedAt: now, resolvedBy: actor });
    delete user.deletionReview;
    appendLifecycleAudit(state, actor, 'ACCOUNT_DELETION_REVIEW_RETRY', 'user', id,
      { riskEventId: item.riskEventId, phase: item.phase, observedRevision, reason: 'RECONCILED_TO_CONFIRMED_SNAPSHOT' }, now);
  });
  let cleaning = false;
  const cleanupAvatars = async (purge: (id: string, postIds?: string[], retained?: Set<string>) => Promise<void>) => {
    if (cleaning) return;
    cleaning = true;
    let failed = false;
    try {
      for (const user of state.users) {
        const deletion = user.deletion;
        if (!deletion?.anonymizedAt || !deletion.avatarCleanupPending) continue;
        try {
          const retained = new Set((state.agencies ?? []).flatMap(a =>
            a.status === 'ACTIVE' && a.profile.coverKey?.startsWith('uploads/' + user.id + '/agency_cover/') ? [a.profile.coverKey] : []));
          if (retained.size) await purge(user.id, deletion.communityMediaIds, retained);
          else await purge(user.id, deletion.communityMediaIds);
          atomic(() => { deletion.avatarCleanupPending = false; deletion.communityMediaIds = []; });
        } catch { failed = true; }
      }
    } finally { cleaning = false; }
    if (failed) throw Error('Avatar cleanup incomplete');
  };
  return { preview, hasDebt, isAgencyOwner, check, request, cancel, executeDue, cleanupAvatars, review, snapshotFor };
}

function anonymizeAgencyData(state: PersistedState, id: string, now: number) {
  for (const m of state.agencyMemberships ?? []) {
    if (m.userId !== id) continue;
    for (const row of m.leaveRequests ?? []) { row.note = ''; delete row.appealNote; }
    if (m.leftAt != null) continue;
    closeLeave(m, now);
    m.leftAt = now;
    m.leaveMethod = 'ACCOUNT_DELETED';
  }
  const redacted = () => ({ name: 'Deleted account', intro: '' });
  const creations = new Set<string>();
  for (const row of state.agencyApplications ?? []) {
    if (row.userId !== id) continue;
    if (row.status === 'PENDING_REVIEW') {
      row.status = row.expiresAt != null && row.expiresAt <= now ? 'EXPIRED' : 'WITHDRAWN';
      row.version++;
    }
    if (row.type !== 'CREATE_AGENCY') continue;
    creations.add(row.id);
    // The approval can share the same profile object with the live agency.
    row.profile = redacted();
    for (const old of row.history ?? []) old.profile = redacted();
  }
  for (const row of state.agencyInvitations ?? []) {
    if ((row.userId !== id && row.senderId !== id) || row.status !== 'PENDING') continue;
    row.status = row.expiresAt <= now ? 'EXPIRED' : 'INVALID';
    row.respondedAt = now;
    row.version++;
  }
  // Reviewer retries must not resurrect the deleted applicant's cached form or identity.
  for (const write of state.agencyWrites ?? []) {
    const body = write.responseBody;
    if (!body) continue;
    if (typeof body.applicationId === 'string' && creations.has(body.applicationId)) {
      body.profile = { ...redacted(), coverUrl: null };
    }
    if ((body.member as { userId?: string } | undefined)?.userId === id) {
      body.note = '';
      delete body.appealNote;
    }
    for (const field of ['applicant', 'invitee', 'member']) {
      const person = body[field] as { userId?: string } | undefined;
      if (person?.userId === id) body[field] = { ...person, nickname: 'Deleted account', avatarUrl: null };
    }
  }
}
