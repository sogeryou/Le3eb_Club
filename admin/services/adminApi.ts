import type { AdminBanner, BannerSettings } from '@shared/homeBanners';
import { apiUrl, readJsonResponse } from '@shared/apiClient';
import type { RefundTraceResult } from '../../backend/domain/assetLedger';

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
  id: string;
  userId: string;
  username?: string;
  diamondAmount: number;
  feeUsd: number;
  payoutUsd: number;
  channel: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED' | 'PAID';
  createdAt: number;
  reviewedAt?: number;
  adminNote?: string;
  cancelledAt?: number;
  paidAt?: number;
  orderRef?: string;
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

type PagedResult<T> = { items: T[]; total: number; page: number; pageSize: number; nextCursor?: string | null; mode?: 'page' | 'cursor' };

function toQuery(params: ListQuery = {}) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') query.set(key, String(value));
  });
  const str = query.toString();
  return str ? `?${str}` : '';
}

async function request<T>(path: string, method: Method, token: string, body?: unknown): Promise<T> {
  if (method === "GET" && adminRegionFilter) path += (path.includes("?") ? "&" : "?") + "region=" + encodeURIComponent(adminRegionFilter);
  const response = await fetch(apiUrl(path), {
    method,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  return readJsonResponse<T>(response);
}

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
  logout(token: string) {
    return request<{ ok: boolean }>('/api/auth/logout', 'POST', token);
  },
  roleTemplates(token: string) {
    return request<Record<string, string[]>>('/api/admin/role-templates', 'GET', token);
  },
  updateAdminRoleTemplate(token: string, userId: string, roleTemplate: 'SUPER_ADMIN' | 'FINANCE_ADMIN' | 'RISK_ADMIN' | 'CONTENT_ADMIN') {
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
  adjustUserWallet(token: string, userId: string, body: { coinDelta?: number; diamondDelta?: number; reason: string }) {
    return request(`/api/admin/operations/users/${userId}/wallet-adjust`, 'POST', token, body);
  },
  grantUserVoucher(token: string, userId: string, body: { coins: number; code?: string }) {
    return request(`/api/admin/operations/users/${userId}/voucher`, 'POST', token, body);
  },
  setUserAccountStatus(token: string, userId: string, body: { accountStatus: 'ACTIVE' | 'FROZEN' | 'RISK_HOLD'; banModules?: Record<string, boolean> }) {
    return request(`/api/admin/operations/users/${userId}/account-status`, 'POST', token, body);
  },
  updateUserProfile(token: string, userId: string, body: { username?: string; gender?: 'M' | 'F' | 'U'; phone?: string; country?: string }) {
    return request(`/api/admin/operations/users/${userId}/profile`, 'POST', token, body);
  },
  listWithdrawals(token: string, params?: ListQuery) {
    return request<PagedResult<AdminWithdrawal>>(`/api/admin/operations/withdrawals${toQuery(params)}`, 'GET', token);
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
  resolveModerationReport(token: string, id: string, body: { status: 'RESOLVED' | 'DISMISSED'; note?: string }) {
    return request(`/api/admin/operations/reports/${id}/resolve`, 'POST', token, body);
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
