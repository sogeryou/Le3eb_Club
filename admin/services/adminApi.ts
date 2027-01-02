import type { WebPayoutAccount } from '@shared/payoutWeb';
import type { AdminBanner, BannerSettings } from '@shared/homeBanners';
import { apiUrl, readJsonResponse } from '@shared/apiClient';
import type { ModerationAppealView, ModerationTakedownReasonCode, ReportAttachmentView } from '@shared/moderation';
import type { SupportTicketView, TicketStatus } from '@shared/tickets';
import type { RefundTraceResult } from '../../backend/domain/assetLedger';
import type { AdminRoleTemplate } from '../../backend/domain/types';

let adminRegionFilter = "";
export function setAdminRegionFilter(region: string) { adminRegionFilter = region; }

type AuthUser = {
  id: string;
  username: string;
  email: string;
  role: 'USER' | 'PLAYER' | 'ADMIN';
  permissions?: string[];
};

type Method = 'GET' | 'POST' | 'PATCH';

export type RefundChannel = 'APPLE_PAY' | 'GOOGLE_PAY';
/**
 * Answer of the store refund and chargeback endpoints. Coins moved only when balanceEffect is POSTED;
 * the amounts are present only then. currentBalance and recoverableDebt come with a chargeback.
 */
export type RefundRecoveryResult = {
  status: 'REFUNDED';
  balanceEffect: 'NONE' | 'POSTED';
  ledgerId?: string;
  alreadyRecorded: boolean;
  reviewRequired: boolean;
  recoveryCoins?: number;
  reclaimed?: number;
  debtCreated?: number;
  currentBalance?: number;
  recoverableDebt?: number;
};
export type AdminWithdrawal = {
  accountMask?: string; payoutMethod?: string; network?: string; accountRequired?: boolean; accountUnavailable?: boolean;
  id: string;
  userId: string;
  username?: string;
  diamondAmount: number;
  feeUsd: number;
  payoutUsd: number;
  channel: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED' | 'PAID' | 'IN_TRANSIT' | 'FAILED_NOT_SENT' | 'FAILED_RETURNED';
  createdAt: number;
  reviewedAt?: number;
  adminNote?: string;
  cancelledAt?: number;
  paidAt?: number;
  orderRef?: string;
  /** When the transfer was sent; the request then awaits arrival with the diamonds still frozen. */
  sentAt?: number;
  failedAt?: number;
  confirmation?: 'RECEIVED' | 'CHAIN_SUCCESS';
  /** Only on a request awaiting arrival: sent more than 10 days ago, and whether the user needs a manual check. */
  overdue?: boolean;
  manualReview?: boolean;
  refundIncomeReview?: boolean;
};
export type DiamondPolicyRules = {
  diamondsPerUsd: number;
  withdrawMinUsd: number;
  withdrawStepUsd: number;
  withdrawPlatformFeeRate: number;
  maxWithdrawDiamonds: number;
  withdrawWeeklyLimit: number;
  exchangeDiamonds: number;
  exchangeCoins: number;
};
export type DiamondPolicyState = { version: number; rules: DiamondPolicyRules };
type ListQuery = {
  page?: number;
  pageSize?: number;
  cursor?: string;
  q?: string;
  status?: string;
  severity?: string;
  start?: number;
  end?: number;
  actorUserId?: string;
  action?: string;
  sortBy?: string;
  sortDir?: 'asc' | 'desc';
  userId?: string;
};

export type PagedResult<T> = { items: T[]; total: number; page: number; pageSize: number; nextCursor?: string | null; mode?: 'page' | 'cursor' };

export type ModerationTargetRef = { targetType: 'COMMUNITY_POST' | 'COMMUNITY_COMMENT'; targetId: string; postId: string };
function moderationTargetPath(target: ModerationTargetRef) {
  const post = `/api/admin/moderation/posts/${encodeURIComponent(target.postId)}`;
  return target.targetType === 'COMMUNITY_POST' ? post : `${post}/comments/${encodeURIComponent(target.targetId)}`;
}
export type ModerationContentStatus = 'ACTIVE' | 'TAKEN_DOWN' | 'DELETED' | 'MISSING';
export type AdminModerationReport = {
  id: string; reporterUserId: string; reporterUsername?: string;
  targetType: 'USER' | 'ORDER' | 'COMPANION' | 'COMMUNITY_POST' | 'COMMUNITY_COMMENT'; targetId: string; targetPostId?: string;
  reason: string; status: 'PENDING' | 'RESOLVED' | 'DISMISSED'; createdAt: number; resolvedAt?: number;
  resolutionNote?: string; actionTaken?: 'NONE' | 'TAKEDOWN' | 'RESTORE';
  attachments?: ReportAttachmentView[]; targetModerationStatus?: ModerationContentStatus; targetAccountDeleted?: boolean;
};
export type AdminModerationContent = {
  targetType: 'COMMUNITY_POST' | 'COMMUNITY_COMMENT'; targetId: string; postId: string;
  authorUserId: string; authorUsername: string; content: string; timestamp: number;
  targetModerationStatus: 'ACTIVE' | 'TAKEN_DOWN';
  /** Admin-only image paths; each is read with the admin token. */
  images: string[];
};
export type AdminModerationAppeal = ModerationAppealView & {
  authorUsername?: string; takedownReasonCode: ModerationTakedownReasonCode; takedownSupportNote?: string;
  targetModerationStatus: ModerationContentStatus; targetAccountDeleted: boolean;
};

function toQuery(params: ListQuery = {}) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') query.set(key, String(value));
  });
  const str = query.toString();
  return str ? `?${str}` : '';
}

export type IncomeCase = {
  incomeLotId: string; purchaseId: string; sourceId: string; userId: string; recipientId: string;
  frozen: number; pending: number; manual: number; uncertain: boolean; canRecover: boolean;
};
export type FinanceReview = {
  purchaseId?: string; incomeLotId?: string;
  id: string; userId: string; submittedBy: string; sourceId?: string; recipientId?: string;
  kind: 'ADJUST' | 'VOUCHER' | 'GIFT' | 'ORDER' | 'INCOME_RECOVER' | 'INCOME_RELEASE';
  status: 'PENDING' | 'VERIFY' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN';
  coinDelta: number; diamondDelta: number; reason: string; canApprove?: boolean; canReject?: boolean; holdReason?: string; evidenceRecorded?: boolean;
  returnedDiamonds?: number; decisionReason?: string; decidedBy?: string;
};

async function request<T>(path: string, method: Method, token: string, body?: unknown, key?: string): Promise<T> {
  if (method === "GET" && adminRegionFilter) path += (path.includes("?") ? "&" : "?") + "region=" + encodeURIComponent(adminRegionFilter);
  const response = await fetch(apiUrl(path), {
    method,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(key ? { 'Idempotency-Key': key } : {})
    },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  return readJsonResponse<T>(response);
}

/** What the order details dialog reads from GET /api/admin/orders/:id. Times are Unix milliseconds. */
export type AdminOrderDetail = {
  id: string; status: string; serviceName: string; totalPrice: number; userId: string; companionId: string; createdAt: number;
  completedAt?: number; disputeReason?: string; completionProof?: { submittedAt: number };
  autoConfirmAt?: number; completionReminderSentAt?: number; serverTime: number;
};

export const adminApi = {
  financeRead<T>(token: string, path: string) {
    return request<T>('/api/admin/finance/' + path, 'GET', token);
  },
  async login(email: string, password: string) {
    const response = await fetch(apiUrl('/api/auth/login'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    return readJsonResponse<{ token: string; user: AuthUser }>(response);
  },
  dashboard(token: string) {
    return request('/api/admin/dashboard', 'GET', token);
  },
  /** Weekly level settlement at a glance; needs the companion review permission. */
  settlementStatus(token: string) {
    return request<SettlementStatusView>('/api/admin/companion-levels/status', 'GET', token);
  },
  retrySettlement(token: string) {
    return request<{ status: SettlementStatusView }>('/api/admin/companion-levels/retry', 'POST', token, {});
  },
  logout(token: string) {
    return request<{ ok: boolean }>('/api/auth/logout', 'POST', token);
  },
  roleTemplates(token: string) {
    return request<Record<string, string[]>>('/api/admin/role-templates', 'GET', token);
  },
  updateAdminRoleTemplate(token: string, userId: string, roleTemplate: AdminRoleTemplate) {
    return request(`/api/admin/users/${userId}/role-template`, 'POST', token, { roleTemplate });
  },
  listCompanions(token: string, params?: ListQuery) {
    return request<PagedResult<any>>(`/api/admin/companions${toQuery(params)}`, 'GET', token);
  },
  resolveCompanionGame(token: string, companionId: string, gameId: string) {
    return request(`/api/admin/companions/${companionId}/game`, 'PATCH', token, { gameId });
  },
  reviewCompanion(token: string, companionId: string, action: 'APPROVE' | 'REJECT', reason?: string, expectedUpdatedAt?: number) {
    return request(`/api/admin/companions/${companionId}/review`, 'POST', token, { action, reason, expectedUpdatedAt });
  },
  listHomeBanners(token: string) {
    return request<AdminBanner[]>('/api/admin/home-banners', 'GET', token);
  },
  async saveHomeBanner(token: string, settings: BannerSettings, image: File | null, existing?: AdminBanner) {
    const form = new FormData();
    form.set('metadata', JSON.stringify({ ...settings, expectedRevision: existing?.revision }));
    if (image) form.set('image', image);
    const path = existing ? `/api/admin/home-banners/${encodeURIComponent(existing.id)}` : '/api/admin/home-banners';
    const response = await fetch(apiUrl(path), {
      method: existing ? 'PATCH' : 'POST', headers: { Authorization: `Bearer ${token}` }, body: form,
    });
    return readJsonResponse<AdminBanner>(response);
  },
  setHomeBannerPublication(token: string, id: string, published: boolean) {
    return request<AdminBanner>(`/api/admin/home-banners/${encodeURIComponent(id)}/publication`, 'POST', token, { published });
  },
  async getHomeBannerImage(token: string, id: string, signal: AbortSignal) {
    const response = await fetch(apiUrl(`/api/admin/home-banners/${encodeURIComponent(id)}/image`), {
      headers: { Authorization: `Bearer ${token}` }, signal,
    });
    if (!response.ok) return readJsonResponse<never>(response);
    return response.blob();
  },
  listOrders(token: string, params?: ListQuery) {
    return request<PagedResult<any>>(`/api/admin/orders${toQuery(params)}`, 'GET', token);
  },
  /** One order with the server's clock, so a deadline can be read without trusting this device's time. */
  getOrder(token: string, orderId: string) {
    return request<AdminOrderDetail>(`/api/admin/orders/${encodeURIComponent(orderId)}`, 'GET', token);
  },
  operateOrder(token: string, orderId: string, action: 'FORCE_CANCEL' | 'RESOLVE_DISPUTE' | 'SETTLE_DISPUTE') {
    return request(`/api/admin/orders/${orderId}/action`, 'POST', token, { action });
  },
  async getOrderCompletionProof(token: string, orderId: string, attachmentId?: string) {
    const path = attachmentId ? `dispute-attachments/${encodeURIComponent(attachmentId)}` : 'completion-proof';
    const response = await fetch(apiUrl(`/api/admin/orders/${encodeURIComponent(orderId)}/${path}`), { headers: { Authorization: `Bearer ${token}` } });
    if (!response.ok) await readJsonResponse<never>(response);
    return response.blob();
  },
  listReviews(token: string, params?: ListQuery) {
    return request<PagedResult<any>>(`/api/admin/reviews${toQuery(params)}`, 'GET', token);
  },
  moderateReview(token: string, reviewId: string, action: 'APPROVE' | 'REJECT', reason?: string) {
    return request(`/api/admin/reviews/${reviewId}/moderate`, 'POST', token, { action, reason });
  },
  listRiskEvents(token: string, params?: ListQuery) {
    return request<PagedResult<any>>(`/api/admin/risk-events${toQuery(params)}`, 'GET', token);
  },
  resolveRiskEvent(token: string, eventId: string) {
    return request(`/api/admin/risk-events/${eventId}/resolve`, 'POST', token);
  },
  listDeletionConflicts(token: string) {
    return request<{
      items: Array<{
        userId: string;
        accountStatus: string;
        phase: 'REQUEST' | 'EXECUTION';
        reason: string;
        riskEventId: string;
        requestId: string | null;
        createdAt: number;
        expectedRevision: string;
        observedRevision: string;
        confirmedSnapshot: { coins: number; diamonds: number; revision: string } | null;
        currentSnapshot: { coins: number; diamonds: number; revision: string };
        blocker: string | null;
        reconciliationRequired: boolean;
      }>;
    }>('/api/admin/account-deletion/conflicts', 'GET', token);
  },
  retryDeletionConflict(token: string, userId: string, observedRevision: string) {
    return request<{ ok: boolean; userId: string; executed: boolean }>(
      `/api/admin/account-deletion/conflicts/${encodeURIComponent(userId)}/retry`,
      'POST',
      token,
      { observedRevision },
    );
  },
  /** FINANCE_RECON. Records a full refund the store already executed. It recovers coins and may create debt. */
  recordStoreRefund(token: string, body: { transactionId: string; channel: RefundChannel; eventId: string; executed: true; fullRefund: true }) {
    return request<RefundRecoveryResult>('/api/admin/finance/store-refunds', 'POST', token, body);
  },
  /** RECHARGE_MANUAL. Records a full chargeback. The body is the transaction ID alone; any other field is refused. */
  recordChargeback(token: string, transactionId: string) {
    return request<RefundRecoveryResult>('/api/recharge/chargeback', 'POST', token, { transactionId });
  },
  /** FINANCE_RECON. Read-only: what a refund or chargeback did, by recharge order, transaction, ledger entry or event ID. */
  refundTrace(token: string, lookupId: string) {
    return request<RefundTraceResult>(`/api/admin/finance/refunds/${encodeURIComponent(lookupId)}/trace`, 'GET', token);
  },
  reconcile(token: string, start: number, end: number) {
    return request(`/api/admin/finance/reconciliation?start=${start}&end=${end}`, 'GET', token);
  },
  auditLogs(token: string, params?: ListQuery) {
    return request<PagedResult<any>>(`/api/admin/audit-logs${toQuery(params)}`, 'GET', token);
  },
  auditLogReport(token: string, start: number, end: number) {
    return request<{ range: { start: number; end: number }; totalLogs: number; actors: Array<{ actorUserId: string; actionCount: number; lastActionAt: number; actionTypes: Record<string, number> }> }>(
      `/api/admin/audit-logs/report?start=${start}&end=${end}`,
      'GET',
      token
    );
  },
  async exportAuditLogs(token: string, start: number, end: number) {
    const response = await fetch(apiUrl(`/api/admin/audit-logs/export?start=${start}&end=${end}`), {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!response.ok) {
      const payload = await response.text();
      throw new Error(payload || 'Export failed');
    }
    return response.text();
  },

  listOperationsUsers(token: string, params?: ListQuery) {
    return request<PagedResult<any>>(`/api/admin/operations/users${toQuery(params)}`, 'GET', token);
  },
  getOperationsUser(token: string, userId: string) {
    return request<unknown>(`/api/admin/operations/users/${userId}`, 'GET', token);
  },
  financeReviews(token: string) {
    return request<{ items: FinanceReview[]; incomeCases: IncomeCase[] }>('/api/admin/finance/reviews', 'GET', token);
  },
  submitReview(token: string, userId: string, kind: FinanceReview['kind'], body: object, key: string) {
    const user = '/api/admin/operations/users/' + encodeURIComponent(userId);
    const path = kind.startsWith('INCOME_') ? '/api/admin/finance/reviews/income' : kind === 'ADJUST' ? user + '/wallet-adjust' : kind === 'VOUCHER' ? user + '/voucher' : '/api/admin/finance/reviews/refunds';
    return request<FinanceReview>(path, 'POST', token, body, key);
  },
  reviewEvidence(token: string, id: string, reference: string) {
    return request('/api/admin/finance/reviews/' + encodeURIComponent(id) + '/evidence', 'POST', token, { reference });
  },
  decideReview(token: string, id: string, action: 'APPROVE' | 'REJECT' | 'WITHDRAW', reason: string) {
    return request<FinanceReview>('/api/admin/finance/reviews/' + encodeURIComponent(id) + '/decision', 'POST', token, { action, reason });
  },
  setUserAccountStatus(token: string, userId: string, body: { accountStatus: 'ACTIVE' | 'FROZEN' | 'RISK_HOLD'; banModules?: Record<string, boolean> }) {
    return request(`/api/admin/operations/users/${userId}/account-status`, 'POST', token, body);
  },
  updateUserProfile(token: string, userId: string, body: { username?: string; gender?: 'M' | 'F' | 'U'; phone?: string; country?: string }) {
    return request(`/api/admin/operations/users/${userId}/profile`, 'POST', token, body);
  },
  withdrawalAccount(token: string, id: string) {
    return request<{ id: string; account: WebPayoutAccount; orderRef?: string }>(
      `/api/admin/operations/withdrawals/${encodeURIComponent(id)}/account`, 'GET', token);
  },
  listWithdrawals(token: string, params?: ListQuery) {
    return request<PagedResult<AdminWithdrawal> & { overdueCount?: number; manualReviewCount?: number }>(`/api/admin/operations/withdrawals${toQuery(params)}`, 'GET', token);
  },
  reviewWithdrawal(token: string, id: string, body: { decision: 'APPROVE' | 'REJECT'; note?: string }) {
    return request(`/api/admin/operations/withdrawals/${id}/review`, 'POST', token, body);
  },
  /** SUPER_ADMIN only. Checks that an approved request may be paid right now; it moves no money. */
  withdrawalPayoutCheck(token: string, id: string) {
    return request<{ id: string; payoutUsd: number; checkedAt: number; manualOnly: true }>(
      `/api/admin/operations/withdrawals/${encodeURIComponent(id)}/payout-check`, 'POST', token, {});
  },
  /** SUPER_ADMIN only. Records a transfer that was already sent outside the system. */
  withdrawalMarkPaid(token: string, id: string, body: { orderRef: string; paidAt: number }) {
    return request<AdminWithdrawal>(`/api/admin/operations/withdrawals/${encodeURIComponent(id)}/mark-paid`, 'POST', token, body);
  },
  /** The sent transfer arrived: the frozen diamonds are deducted and the request becomes paid. */
  withdrawalConfirmPaid(token: string, id: string, body: { orderRef: string; confirmation: 'RECEIVED' | 'CHAIN_SUCCESS' }) {
    return request<AdminWithdrawal>(`/api/admin/operations/withdrawals/${encodeURIComponent(id)}/confirm-paid`, 'POST', token, body);
  },
  /** The sent transfer came back in full: the diamonds go back to the user. */
  withdrawalConfirmReturn(token: string, id: string, body: { orderRef: string; reason: string }) {
    return request<AdminWithdrawal>(`/api/admin/operations/withdrawals/${encodeURIComponent(id)}/confirm-return`, 'POST', token, { ...body, confirmation: 'RETURNED' });
  },
  /** An approved request whose transfer was never sent: the diamonds go back to the user. */
  withdrawalFailUnsent(token: string, id: string, body: { reason: string }) {
    return request<AdminWithdrawal>(`/api/admin/operations/withdrawals/${encodeURIComponent(id)}/fail-unsent`, 'POST', token, { ...body, confirmation: 'NOT_SENT' });
  },
  /** SUPER_ADMIN only. */
  diamondPolicy(token: string) {
    return request<DiamondPolicyState>('/api/admin/finance/diamond-policy', 'GET', token);
  },
  updateDiamondPolicy(token: string, body: { expectedVersion: number; rules: Partial<DiamondPolicyRules>; reason: string }) {
    return request<DiamondPolicyState>('/api/admin/finance/diamond-policy', 'PATCH', token, body);
  },
  listModerationReports(token: string, params?: ListQuery) {
    return request<PagedResult<any>>(`/api/admin/operations/reports${toQuery(params)}`, 'GET', token);
  },
  resolveModerationReport(token: string, id: string, body: {
    status: 'RESOLVED' | 'DISMISSED'; note?: string; action?: 'NONE' | 'TAKEDOWN' | 'RESTORE';
    reasonCode?: ModerationTakedownReasonCode; supportNote?: string;
  }) {
    return request(`/api/admin/operations/reports/${encodeURIComponent(id)}/resolve`, 'POST', token, body);
  },
  /** Take a community post or comment down outside a pending report. */
  takedownContent(token: string, target: ModerationTargetRef, body: { reasonCode: ModerationTakedownReasonCode; supportNote?: string; reportId?: string }) {
    return request(moderationTargetPath(target) + '/takedown', 'POST', token, body);
  },
  restoreContent(token: string, target: ModerationTargetRef, body: { note?: string }) {
    return request(moderationTargetPath(target) + '/restore', 'POST', token, body);
  },
  listModerationAppeals(token: string, params?: ListQuery & { targetType?: string }) {
    return request<PagedResult<AdminModerationAppeal>>(`/api/admin/moderation/appeals${toQuery(params)}`, 'GET', token);
  },
  decideModerationAppeal(token: string, id: string, body: { decision: 'APPROVE_RESTORE' | 'REJECT'; note?: string }) {
    return request(`/api/admin/moderation/appeals/${encodeURIComponent(id)}/decision`, 'POST', token, body);
  },
  /**
   * The reported or appealed post or comment as it stands now, for REVIEW_MODERATE. Taken-down
   * content and content from other regions are included; 404 MODERATION_CONTENT_UNAVAILABLE
   * covers everything that cannot be shown.
   */
  moderationContent(token: string, source: 'report' | 'appeal', id: string) {
    const base = source === 'report' ? '/api/admin/operations/reports/' : '/api/admin/moderation/appeals/';
    return request<AdminModerationContent>(base + encodeURIComponent(id) + '/content', 'GET', token);
  },
  listTickets(token: string, status?: TicketStatus) {
    return request<SupportTicketView[]>(`/api/admin/tickets${toQuery({ status })}`, 'GET', token);
  },
  getTicket(token: string, id: string) {
    return request<SupportTicketView>(`/api/admin/tickets/${encodeURIComponent(id)}`, 'GET', token);
  },
  /** Without an assignee the server assigns the ticket to the caller. */
  assignTicket(token: string, id: string) {
    return request<SupportTicketView>(`/api/admin/tickets/${encodeURIComponent(id)}/assign`, 'POST', token, {});
  },
  replyTicket(token: string, id: string, body: string) {
    return request<SupportTicketView>(`/api/admin/tickets/${encodeURIComponent(id)}/reply`, 'POST', token, { body });
  },
  resolveTicket(token: string, id: string, note?: string) {
    return request<SupportTicketView>(`/api/admin/tickets/${encodeURIComponent(id)}/resolve`, 'POST', token, note ? { note } : {});
  },
  reportsOverview(token: string, start: number, end: number) {
    return request<unknown>(`/api/admin/reports/overview?start=${start}&end=${end}`, 'GET', token);
  },
  reportsRecharges(token: string, params?: ListQuery) {
    return request<PagedResult<any>>(`/api/admin/reports/recharges${toQuery(params)}`, 'GET', token);
  },
  reportsOrders(token: string, params?: ListQuery) {
    return request<PagedResult<any>>(`/api/admin/reports/orders${toQuery(params)}`, 'GET', token);
  },
  reportsWithdrawals(token: string, params?: ListQuery) {
    return request<PagedResult<any>>(`/api/admin/reports/withdrawals${toQuery(params)}`, 'GET', token);
  },
  reportsCompanions(token: string, start: number, end: number) {
    return request<{ range: { start: number; end: number }; items: any[] }>(`/api/admin/reports/companions?start=${start}&end=${end}`, 'GET', token);
  },
  reportsRechargeRisk(token: string, start: number, end: number) {
    return request<{ range: { start: number; end: number }; items: any[] }>(`/api/admin/reports/recharge-risk?start=${start}&end=${end}`, 'GET', token);
  },
  patchCompanionOperator(token: string, companionId: string, body: { hourlyRate?: number; services?: Array<{ id: string; name: string; unitPrice: number; unit: string }> }) {
    return request(`/api/admin/companions/${companionId}/operator`, 'PATCH', token, body);
  }
};

export type SettlementStatusView = import('../../backend/domain/companionLevelService').SettlementStatus & { nextRetryAt: number | null; withoutLock: boolean };
