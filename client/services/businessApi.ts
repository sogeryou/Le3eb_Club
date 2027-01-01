import type { WebPayoutAccount } from '@shared/payoutWeb';
import type { GreetingSettings, GreetingTextId, NewUserList } from '@shared/greetings';
import type { NotificationPreferences } from '@shared/notificationPreferences';
import type { RechargeOrder, RechargePackage, Wallet as WalletType, WalletTransaction } from '@shared/types';
import type { MyReportView, ReportAttachmentInput } from '@shared/moderation';
import type { ServiceUnit } from '@shared/serviceUnits';
import type { ConversationSummary, DirectMessage, MessagePage } from '@shared/directMessages';
import type { PublicMoneyPolicy } from '@shared/money';
import type { Game } from '@shared/types';
import {
  TICKET_IMAGE_MAX_BYTES,
  TICKET_IMAGE_MIMES,
  type SupportTicketView,
  type SystemNotification,
  type InboxNotification,
} from '@shared/tickets';

import type {
  AuthUser,
  AuthSession,
  DeletionLogin,
  DeletionRequestLogin,
  LoginResult,
  OrderServiceFields,
  WelcomeResult,
  RegistrationProfile,
  PublicCompanion,
} from '@shared/contracts';
export type {
  AuthUser,
  AuthSession,
  DeletionLogin,
  DeletionRequestLogin,
  LoginResult,
  WelcomeResult,
  RegistrationProfile,
  PublicCompanion,
} from '@shared/contracts';

export interface CompanionProfile {
  id: string;
  userId: string;
  gameName: string;
  intro: string;
  hourlyRate: number;
  /** What `hourlyRate` is charged per. Older servers leave it out; it then reads as per hour. */
  serviceUnit?: ServiceUnit;
  services?: { id: string; name: string; unitPrice: number; unit: ServiceUnit }[];
  status: 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED';
  rejectionReason?: string;
  availability: 'ONLINE' | 'OFFLINE' | 'BUSY';
}

export interface CompanionRanking {
  rank: number;
  companionId: string;
  gameName: string;
  hourlyRate: number;
  serviceUnit?: ServiceUnit;
  availability: 'ONLINE' | 'OFFLINE' | 'BUSY';
  avgRating: number;
  completedOrderCount: number;
  reviewCount: number;
  completionRate: number;
  totalRevenue: number;
  rankingScore: number;
  poolTag: 'NEW' | 'STABLE' | 'HIGH_PERFORMING';
  scoreBreakdown: {
    quality: number;
    volume: number;
    fulfillment: number;
    revenue: number;
    riskPenalty: number;
  };
}


import { orderListQuery, type OrderListFilter, type OrderPageRequest, type OrderStatus } from '../lib/orderList';
export type { OrderListFilter, OrderPageRequest, OrderStatus } from '../lib/orderList';

/**
 * One order as the signed-in user sees it. The list, the order read, placing an order, every
 * order action and the orders in a chat all return this same view.
 */
export interface BusinessOrder extends OrderServiceFields {
  id: string;
  userId: string;
  companionId: string;
  serviceName: string;
  gameName?: string;
  peer?: { id: string; username: string | null; avatarUrl: string | null };
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  fundingStatus?: 'HELD' | 'SPENT' | 'RELEASED';
  acceptBy?: number;
  acceptedAt?: number;
  startBy?: number;
  buyerStartConfirmedAt?: number;
  companionStartConfirmedAt?: number;
  startTimedOutFor?: 'buyer' | 'companion' | 'both';
  startException?: { reportedBy: 'buyer' | 'companion'; reason: string; reportedAt: number };
  startedAt?: number;
  completedAt?: number;
  serviceDisputedAt?: number;
  disputeReason?: string;
  serverTime?: number;
  /** Set while the buyer's confirmation is awaited: the order confirms itself at this time. */
  autoConfirmAt?: number;
  completionReminderSentAt?: number;
  cancellationReason?: 'CANCELLED' | 'REJECTED' | 'ACCEPT_TIMEOUT' | 'START_TIMEOUT' | 'COMPANION_STOPPED' | 'ADMIN_CANCELLED';
  status: OrderStatus;
  completionProof?: { id: string; mime: string; submittedAt: number };
  createdAt?: number;
  updatedAt?: number;
}

export interface BusinessReview {
  id: string;
  orderId: string;
  companionId: string;
  userId: string;
  createdAt: number;
  rating: number;
  content: string;
  accountDeleted?: boolean;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
}

/** A withdrawal request as the wallet routes return it. */
export interface WithdrawalRecord {
  checkEmail?: boolean;
  id: string;
  diamondAmount: number;
  feeUsd: number;
  payoutUsd: number;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED' | 'PAID' | 'IN_TRANSIT' | 'FAILED_NOT_SENT' | 'FAILED_RETURNED';
  createdAt: number;
  reviewedAt?: number;
  cancelledAt?: number;
  paidAt?: number;
  sentAt?: number;
  failedAt?: number;
  /** The reason given to the user; sent for a rejected request and for one whose diamonds were returned. */
  adminNote?: string;
}

export interface BusinessDashboard {
  giftIncomeUsd: number;
  userId: string;
  role: AuthUser['role'];
  wallet: WalletType;
  diamondWallet: { balance: number };
  companion: CompanionProfile | null;
  orderSummary: { total: number; created: number; inService: number; completed: number; disputed: number };
  reviewSummary: { total: number; approved: number; rejected: number };
}

import { BUSINESS_TOKEN_KEY } from '../router/routes';
import { apiUrl, readJsonResponse } from '@shared/apiClient';

type HttpMethod = 'DELETE' | 'GET' | 'POST' | 'PATCH' | 'PUT';

export type LoginMethods = { email: string; googleLinked: boolean; emailLinked: boolean; canUnlinkGoogle: boolean };
export type LoginMethodPurpose = 'link_google' | 'link_email' | 'unlink_google';

async function request<T>(path: string, method: HttpMethod, body?: unknown, token?: string, headers?: Record<string, string>): Promise<T> {
  // Sign-in requests carry region hints; login-method changes take exact fields only.
  if (path.startsWith("/api/auth/") && !path.startsWith("/api/auth/login-methods") && body && typeof body === "object") body = { ...body, regionSignals: { platform: "web", systemLanguage: navigator.language, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone } };
  const response = await fetch(apiUrl(path), {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {})
  });
  if (response.status === 204) return undefined as T;
  return readJsonResponse<T>(response);
}

export const businessApi = {
  gifts() { return request<import('@shared/gifts').GiftItem[]>('/api/gifts/catalog', 'GET'); },
  sendGift(token: string, body: import('@shared/gifts').GiftRequest) {
    return request<{ referenceId: string }>('/api/gifts/send', 'POST', body, token);
  },
  deletionPreview(token: string) {
    return request<{ balance: number; diamonds: number; revision: string; blocker: string | null; reviewRequired?: boolean }>('/api/account/deletion', 'GET', undefined, token);
  },
  sendDeletionCode(token: string) { return request<{ cooldownSec: number }>('/api/account/deletion/code', 'POST', {}, token); },
  requestDeletion(token: string, code: string, abandonDiamonds: boolean, diamondBalance: number, assetRevision?: string) {
    return request<{ executeAfter: number }>('/api/account/deletion', 'POST', {
      code, confirmCoins: true, abandonDiamonds, diamondBalance, ...(assetRevision ? { assetRevision } : {}),
    }, token);
  },
  cancelDeletion(token: string) { return request('/api/account/deletion/cancel', 'POST', {}, token); },
  confirmWelcomeEmail(email: string, code: string, deviceId?: string, googleTicket?: string) {
    return request<WelcomeResult>('/api/auth/welcome/email', 'POST', { email, code, deviceId, googleTicket });
  },
  /** Settings > Login methods: what this account can sign in with. */
  loginMethods(token: string) { return request<LoginMethods>('/api/auth/login-methods', 'GET', undefined, token); },
  /** Sends a 6-digit code to the signed-in account's own email for a login-method change. */
  sendLoginMethodCode(token: string, email: string, purpose: LoginMethodPurpose, locale?: string) {
    return request<{ cooldownSec: number; expiresInSec: number }>('/api/auth/email-code/send', 'POST', { email, purpose, locale }, token);
  },
  linkGoogle(token: string, email: string, code: string, googleTicket: string) {
    return request<LoginMethods>('/api/auth/login-methods/google', 'POST', { email, code, googleTicket }, token);
  },
  linkEmailLogin(token: string, email: string, code: string) {
    return request<LoginMethods>('/api/auth/login-methods/email', 'POST', { email, code }, token);
  },
  /** Signs out every device, this one included. */
  unlinkGoogle(token: string, email: string, code: string) {
    return request<LoginMethods>('/api/auth/login-methods/google/unlink', 'POST', { email, code }, token);
  },
  startGoogleAuth() {
    return request<{ clientId: string; nonce: string }>('/api/auth/welcome/google/start', 'POST', {});
  },
  confirmGoogleAuth(credential: string, nonce: string, deviceId?: string) {
    return request<WelcomeResult>('/api/auth/welcome/google', 'POST', { credential, nonce, deviceId });
  },
  async uploadRegistrationAvatar(ticket: string, file: File) {
    const response = await fetch(apiUrl('/api/auth/welcome/avatar'), {
      method: 'POST', headers: { 'Content-Type': file.type, Authorization: 'Bearer ' + ticket }, body: file,
    });
    if (response.status === 413 || response.status === 415) throw new Error('AUTH_AVATAR_INVALID');
    if (!response.ok) await readJsonResponse<never>(response);
  },
  completeWelcomeRegistration(ticket: string, profile: RegistrationProfile, useDefaultAvatar: boolean, deviceId?: string) {
    return request<AuthSession>('/api/auth/welcome/complete', 'POST', { ...profile, genderConfirmed: true, useDefaultAvatar, deviceId, regionSignals: { platform: "web", systemLanguage: navigator.language, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone } }, ticket);
  },
  getDashboard(token: string) {
    return request<BusinessDashboard>('/api/dashboard/business', 'GET', undefined, token);
  },
  updateCompanionAvailability(token: string, id: string, availability: CompanionProfile['availability']) {
    return request<CompanionProfile>(`/api/companions/${encodeURIComponent(id)}/availability`, 'PATCH', { availability }, token);
  },
  submitReport(token: string, targetType: 'USER' | 'ORDER' | 'COMPANION', targetId: string, reason: string, attachments?: ReportAttachmentInput[]) {
    return request<{ id: string; status: string; attachments?: Array<{ id: string; mime: string; name?: string; url: string }> }>(
      '/api/moderation/reports',
      'POST',
      { targetType, targetId, reason, ...(attachments?.length ? { attachments } : {}) },
      token,
    );
  },
  async uploadReportAttachment(token: string, file: File): Promise<ReportAttachmentInput> {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || !file.size || file.size > 5 * 1024 * 1024) {
      throw new Error('UPLOAD_MIME_INVALID');
    }
    const signed = await request<{ url: string; key: string; maxBytes: number; headers?: { 'If-None-Match'?: string } }>(
      '/api/uploads/signed',
      'POST',
      { purpose: 'report_attachment', mime: file.type },
      token,
    );
    if (file.size > signed.maxBytes) throw new Error('UPLOAD_SIZE_INVALID');
    const local = signed.url.startsWith('/api/uploads/dev-put?');
    if (!local && !signed.url.startsWith('https://')) throw new Error('UPLOAD_LOCATION_INVALID');
    const upload = await fetch(local ? apiUrl(signed.url) : signed.url, {
      method: 'PUT',
      body: file,
      redirect: 'error',
      headers: local
        ? { 'Content-Type': file.type, Authorization: `Bearer ${token}` }
        : { 'Content-Type': file.type, ...(signed.headers?.['If-None-Match'] === '*' ? { 'If-None-Match': '*' } : {}) },
    });
    if (!upload.ok) throw new Error('UPLOAD_FAILED');
    return { key: signed.key, ...(file.name ? { name: file.name } : {}) };
  },
  register(username: string, email: string, password: string, deviceId?: string) {
    return request<unknown>('/api/auth/register', 'POST', { username, email, password, deviceId });
  },
  login(email: string, password: string, deviceId?: string) {
    return request<LoginResult>('/api/auth/login', 'POST', { email, password, deviceId });
  },
  sendEmailCode(email: string, purpose: 'login' | 'register' | 'reset_password' = 'login', deviceId?: string, locale?: string) {
    return request<{ ok: boolean; purpose: 'login' | 'register' | 'reset_password'; expiresInSec: number; cooldownSec: number }>(
      '/api/auth/email-code/send',
      'POST',
      { email, purpose, deviceId, locale }
    );
  },
  loginWithEmailCode(email: string, code: string, username?: string, deviceId?: string) {
    return request<LoginResult>('/api/auth/email-code/login', 'POST', { email, code, username, deviceId });
  },
  setPassword(token: string, newPassword: string, confirmPassword: string) {
    return request<{ ok: boolean; session: AuthSession }>(
      '/api/auth/password/set',
      'POST',
      { newPassword, confirmPassword },
      token,
    );
  },
  changePassword(token: string, currentPassword: string, newPassword: string, confirmPassword: string) {
    return request<{ ok: boolean; session: AuthSession }>(
      '/api/auth/password/change',
      'POST',
      { currentPassword, newPassword, confirmPassword },
      token,
    );
  },
  resetPassword(email: string, code: string, newPassword: string, confirmPassword: string, deviceId?: string) {
    return request<{ ok: boolean }>(
      '/api/auth/password/reset',
      'POST',
      { email, code, newPassword, confirmPassword, deviceId },
    );
  },
  createTicket(token: string, subject: string, body: string, attachments?: Array<{ key: string; name?: string }>) {
    return request<SupportTicketView>('/api/tickets', 'POST', { subject, body, ...(attachments?.length ? { attachments } : {}) }, token);
  },
  listMyTickets(token: string) {
    return request<SupportTicketView[]>('/api/tickets', 'GET', undefined, token);
  },
  getMyTicket(token: string, id: string) {
    return request<SupportTicketView>(`/api/tickets/${encodeURIComponent(id)}`, 'GET', undefined, token);
  },
  replyToTicket(token: string, id: string, body: string, attachments?: Array<{ key: string; name?: string }>) {
    return request<SupportTicketView>(`/api/tickets/${encodeURIComponent(id)}/replies`, 'POST', { body, ...(attachments?.length ? { attachments } : {}) }, token);
  },
  async uploadTicketAttachment(token: string, file: File) {
    if (!(TICKET_IMAGE_MIMES as readonly string[]).includes(file.type) || !file.size || file.size > TICKET_IMAGE_MAX_BYTES) {
      throw new Error('UPLOAD_MIME_INVALID');
    }
    const signed = await request<{ url: string; key: string; maxBytes: number; headers?: { 'If-None-Match'?: string } }>(
      '/api/uploads/signed',
      'POST',
      { purpose: 'ticket_attachment', mime: file.type },
      token,
    );
    if (file.size > signed.maxBytes) throw new Error('UPLOAD_MIME_INVALID');
    const local = signed.url.startsWith('/api/uploads/dev-put?');
    if (!local && !signed.url.startsWith('https://')) throw new Error('TICKET_UPLOAD_FAILED');
    const upload = await fetch(local ? apiUrl(signed.url) : signed.url, {
      method: 'PUT',
      body: file,
      redirect: 'error',
      headers: local
        ? { 'Content-Type': file.type, Authorization: `Bearer ${token}` }
        : { 'Content-Type': file.type, ...(signed.headers?.['If-None-Match'] === '*' ? { 'If-None-Match': '*' } : {}) },
    });
    if (!upload.ok) throw new Error('TICKET_UPLOAD_FAILED');
    return { key: signed.key, name: file.name || undefined };
  },
  getNotificationPreferences(token: string) {
    return request<NotificationPreferences>('/api/notifications/preferences', 'GET', undefined, token);
  },
  updateNotificationPreferences(token: string, changes: Partial<NotificationPreferences>) {
    return request<NotificationPreferences>('/api/notifications/preferences', 'PUT', changes, token);
  },
  /** New users an approved companion can greet, and how many greetings are left today. */
  listNewUsers(token: string) {
    return request<NewUserList>('/api/greetings/new-users', 'GET', undefined, token);
  },
  sendGreeting(token: string, userId: string, textId: GreetingTextId) {
    return request<{ conversationId: string; limit: number; remaining: number }>('/api/greetings', 'POST', { userId, textId }, token);
  },
  /** The signed-in companion's own level; buyers and unapproved applicants get COMPANION_LEVEL_FORBIDDEN. */
  getCompanionLevel(token: string) {
    return request<import('../../backend/domain/companionLevelService').CompanionLevelSummaryResponse>('/api/companions/me/level', 'GET', undefined, token);
  },
  getCompanionTasks(token: string) {
    return request<import('../../backend/domain/companionLevelService').CompanionTaskProgressResponse>('/api/companions/me/tasks', 'GET', undefined, token);
  },
  getGreetingSettings(token: string) {
    return request<GreetingSettings>('/api/greetings/settings', 'GET', undefined, token);
  },
  updateGreetingSettings(token: string, allowGreetings: boolean) {
    return request<GreetingSettings>('/api/greetings/settings', 'PUT', { allowGreetings }, token);
  },
  /** System inbox including order rows (ORDER_CHANGED). */
  listSystemNotifications(token: string) {
    return request<InboxNotification[]>('/api/notifications/system?includeOrders=true', 'GET', undefined, token);
  },
  /** Without an id only ticket and content rows are marked, unless includeOrders marks order rows too. */
  markSystemNotificationsRead(token: string, id?: string, includeOrders = false) {
    return request<void>(`/api/notifications/system/read${includeOrders ? '?includeOrders=true' : ''}`, 'PUT', id ? { id } : {}, token);
  },
  getSession(token: string) {
    return request<AuthSession['user']>('/api/auth/session', 'GET', undefined, token);
  },
  logout(token: string) {
    return request<{ ok: boolean }>('/api/auth/logout', 'POST', undefined, token);
  },
  /** `serviceUnit` says what the rate is charged per; left out, the server keeps the saved unit (per hour on a first application). */
  getMyCompanion(token: string) {
    return request<CompanionProfile | null>('/api/companions/me', 'GET', undefined, token);
  },
  listCompanions(token: string) {
    return request<CompanionProfile[]>('/api/companions?available=true', 'GET', undefined, token);
  },
  discoverCompanions(token?: string) {
    return request<PublicCompanion[]>('/api/companions', 'GET', undefined, token);
  },
  listGames(token?: string) {
    return request<Game[]>('/api/games', 'GET', undefined, token);
  },
  async uploadAvatar(token: string, file: File) {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || !file.size || file.size > 5 * 1024 * 1024) {
      throw new Error('Choose a JPEG, PNG or WebP image up to 5 MB.');
    }
    const signed = await request<{ url: string; key: string; maxBytes: number; headers?: { 'If-None-Match'?: string } }>('/api/uploads/signed', 'POST', { purpose: 'avatar', mime: file.type }, token);
    if (file.size > signed.maxBytes) throw new Error('Image is too large.');
    const local = signed.url.startsWith('/api/uploads/dev-put?');
    if (!local && !signed.url.startsWith('https://')) throw new Error('Upload location is invalid.');
    const upload = await fetch(local ? apiUrl(signed.url) : signed.url, {
      method: 'PUT', body: file, redirect: 'error',
      headers: local ? { 'Content-Type': file.type, Authorization: `Bearer ${token}` }
        : { 'Content-Type': file.type, ...(signed.headers?.['If-None-Match'] === '*' ? { 'If-None-Match': '*' } : {}) },
    });
    if (!upload.ok) throw new Error('Image upload failed.');
    return request<{ avatarUrl: string }>('/api/uploads/commit', 'POST', { purpose: 'avatar', key: signed.key }, token);
  },
  getCompanion(id: string, token?: string) {
    return request<PublicCompanion>(`/api/companions/${encodeURIComponent(id)}`, 'GET', undefined, token);
  },
  listCompanionRankings(token: string, limit = 20) {
    const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
    return request<CompanionRanking[]>(`/api/companions/rankings?limit=${safeLimit}`, 'GET', undefined, token);
  },
  createOrder(token: string, companionId: string, serviceName: string, quantity: number, requestId?: string, serviceId?: string) {
    return request<BusinessOrder>('/api/orders', 'POST', { companionId, serviceName, quantity, requestId, serviceId }, token);
  },
  updateOrder(token: string, orderId: string, action: 'accept' | 'start' | 'abort' | 'cancel' | 'reject' | 'report-start-issue', reason?: string) {
    return request<BusinessOrder>(`/api/orders/${orderId}/${action}`, 'POST', { reason }, token);
  },
  confirmOrderCompletion(token: string, orderId: string, proofId?: string) {
    return request<BusinessOrder>(`/api/orders/${encodeURIComponent(orderId)}/complete`, 'POST', { proofId }, token);
  },
  async disputeOrder(token: string, orderId: string, reason: string, files: File[]) {
    const body = new FormData();
    body.set('reason', reason);
    files.forEach(file => body.append('attachments', file));
    const response = await fetch(apiUrl(`/api/orders/${encodeURIComponent(orderId)}/dispute`), {
      method: 'POST', headers: { Authorization: `Bearer ${token}` }, body,
    });
    if (response.status === 413) throw new Error('ORDER_DISPUTE_ATTACHMENTS_INVALID');
    return readJsonResponse<BusinessOrder>(response);
  },
  async submitOrderCompletion(token: string, orderId: string, screenshot: File) {
    const response = await fetch(apiUrl(`/api/orders/${encodeURIComponent(orderId)}/submit-completion`), {
      method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': screenshot.type }, body: screenshot,
    });
    return readJsonResponse<BusinessOrder>(response);
  },
  async getOrderCompletionProof(token: string, orderId: string) {
    const response = await fetch(apiUrl(`/api/orders/${encodeURIComponent(orderId)}/completion-proof`), { headers: { Authorization: `Bearer ${token}` } });
    if (!response.ok) await readJsonResponse<never>(response);
    return response.blob();
  },
  playerWork(token: string) {
    return request<import('@shared/playerWork').PlayerWork>('/api/player/me/work-stats', 'GET', undefined, token);
  },
  /** The signed-in user's orders, oldest first, filtered by the server. */
  listOrders(token: string, filter?: OrderListFilter) {
    return request<BusinessOrder[]>(`/api/orders${orderListQuery(filter)}`, 'GET', undefined, token);
  },
  /**
   * One page of the signed-in user's orders, newest first. A cursor the server no longer finds
   * in this filtered list fails with ORDER_FILTER_INVALID: start again from the first page.
   */
  listOrderPage(token: string, page: OrderPageRequest) {
    return request<{ items: BusinessOrder[]; nextCursor: string | null }>(`/api/orders${orderListQuery(page)}`, 'GET', undefined, token);
  },
  /** One order, for its buyer or its companion. Fails with ORDER_NOT_FOUND or ORDER_FORBIDDEN. */
  getOrder(token: string, orderId: string) {
    return request<BusinessOrder>(`/api/orders/${encodeURIComponent(orderId)}`, 'GET', undefined, token);
  },
  /** Every report the signed-in user has filed, newest first. */
  listMyReports(token: string) {
    return request<MyReportView[]>('/api/moderation/reports', 'GET', undefined, token);
  },
  getMoneyPolicy() {
    return request<PublicMoneyPolicy>('/api/money/policy', 'GET', undefined, localStorage.getItem(BUSINESS_TOKEN_KEY) ?? undefined);
  },
  openConversation(token: string, target: { companionId: string } | { orderId: string } | { userId: string }) {
    return request<ConversationSummary>('/api/conversations', 'POST', target, token);
  },
  listConversations(token: string) {
    return request<ConversationSummary[]>('/api/conversations', 'GET', undefined, token);
  },
  conversationMessages(token: string, id: string, page?: { before: number } | { after: number }) {
    const query = page ? ('after' in page ? `?after=${page.after}` : `?before=${page.before}`) : '';
    return request<MessagePage & { orders: BusinessOrder[]; serverTime: number }>(`/api/conversations/${encodeURIComponent(id)}/messages${query}`, 'GET', undefined, token);
  },
  sendConversationMessage(token: string, id: string, content: string, clientId: string) {
    return request<DirectMessage>(`/api/conversations/${encodeURIComponent(id)}/messages`, 'POST', { content, clientId }, token);
  },
  markConversationRead(token: string, id: string, through: number) {
    return request<{ unreadCount: number }>(`/api/conversations/${encodeURIComponent(id)}/read`, 'POST', { through }, token);
  },
  createReview(token: string, orderId: string, rating: number, content: string) {
    return request<BusinessReview>('/api/reviews', 'POST', { orderId, rating, content }, token);
  },
  listReviews(token: string) {
    return request<BusinessReview[]>('/api/reviews', 'GET', undefined, token);
  },
  listRechargePackages() {
    return request<RechargePackage[]>('/api/recharge/packages', 'GET', undefined, localStorage.getItem(BUSINESS_TOKEN_KEY) ?? undefined);
  },
  createRechargeOrder(token: string, packageId: string, paymentMethod: 'GOOGLE_PAY' | 'APPLE_PAY', policyId?: string) {
    return request<RechargeOrder>('/api/recharge/create', 'POST', { packageId, paymentMethod, policyId }, token);
  },
  verifyRecharge(token: string, orderId: string, transactionId: string, status: 'SUCCESS' | 'FAILED') {
    return request<{ status: 'SUCCESS' | 'PENDING' | 'FAILED'; alreadyProcessed?: boolean; coins?: number; message?: string }>(
      '/api/recharge/verify',
      'POST',
      { orderId, transactionId, status },
      token
    );
  },
  getWalletBalance(token: string) {
    return request<WalletType>('/api/wallet/balance', 'GET', undefined, token);
  },
  listWalletTransactions(token: string) {
    return request<WalletTransaction[]>('/api/wallet/transactions', 'GET', undefined, token);
  },
  payoutAccount(token: string) {
    return request<{ account: WebPayoutAccount | null; options: { wise: boolean; usdtNetworks: string[] } }>(
      '/api/wallet/payout-account', 'GET', undefined, token);
  },
  forgetPayoutAccount(token: string) {
    return request<void>('/api/wallet/payout-account', 'DELETE', undefined, token);
  },
  /** Holds the diamonds and opens a manual payout request. Retrying with the same key returns the same request. */
  requestWithdrawal(token: string, diamondAmount: number, policyId: string, idempotencyKey: string, payout?: { account: WebPayoutAccount; confirmed: true; remember: boolean }) {
    return request<WithdrawalRecord>('/api/wallet/withdraw-requests', 'POST', { diamondAmount, policyId, channel: 'manual', ...payout }, token, { 'Idempotency-Key': idempotencyKey });
  },
  /** The signed-in user's own requests, newest first. Pass `nextCursor` back for the next page. */
  listWithdrawals(token: string, cursor?: string) {
    return request<{ items: WithdrawalRecord[]; nextCursor: string | null }>(
      `/api/wallet/withdraw-requests?limit=20${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`, 'GET', undefined, token);
  },
  /** Only a pending request can be cancelled; its diamonds go back to the balance. */
  cancelWithdrawal(token: string, id: string) {
    return request<WithdrawalRecord>(`/api/wallet/withdraw-requests/${encodeURIComponent(id)}/cancel`, 'POST', {}, token);
  },
  /** Turns diamonds into coins; `repaidDebt` is the part of those coins that went to refund debt. */
  exchangeDiamonds(token: string, diamondAmount: number, policyId: string, idempotencyKey: string) {
    return request<{ exchangeId: string; diamonds: number; coins: number; repaidDebt: number }>('/api/wallet/exchange', 'POST', { diamondAmount, policyId }, token, { 'Idempotency-Key': idempotencyKey });
  },
};
