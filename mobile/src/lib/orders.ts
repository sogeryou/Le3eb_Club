import type { OrderServiceFields } from '../../../shared/contracts';
import type { MobileMessageKey } from '../../../shared/mobileMessages';

export const orderStatuses = ['CREATED', 'ACCEPTED', 'IN_SERVICE', 'AWAITING_COMPLETION', 'COMPLETED', 'CANCELLED', 'DISPUTED'] as const;
export type OrderStatus = typeof orderStatuses[number];
export const cancellationReasons = ['CANCELLED', 'REJECTED', 'ACCEPT_TIMEOUT', 'START_TIMEOUT', 'COMPANION_STOPPED', 'ADMIN_CANCELLED'] as const;
type CancellationReason = typeof cancellationReasons[number];

/** One row of GET /api/orders and the body of GET /api/orders/:id, as the backend sends it. */
export type MobileOrder = OrderServiceFields & {
  id: string; userId: string; companionId: string; serviceName: string; gameName?: string;
  quantity: number; unitPrice: number; totalPrice: number; status: OrderStatus; createdAt: number; updatedAt?: number; startedAt?: number | null;
  acceptBy?: number; startBy?: number; serverTime?: number;
  buyerStartConfirmedAt?: number; companionStartConfirmedAt?: number;
  autoConfirmAt?: number;
  completionReminderSentAt?: number;
  completionProof?: { id: string; mime: string; submittedAt: number };
  cancellationReason?: string;
  startException?: { reportedBy: 'buyer' | 'companion'; reason: string; reportedAt: number };
  disputeReason?: string;
  disputeAttachments?: { id: string; name: string; mime: string }[];
  peer: { id: string; username: string | null; avatarUrl: string | null };
};
export type OrderPage = { items: MobileOrder[]; nextCursor: string | null };
export type OrderAction = 'accept' | 'reject' | 'start' | 'submit-completion' | 'complete' | 'cancel';

/** Placed, accepted, in service, completed. */
export const orderSteps = ['CREATED', 'ACCEPTED', 'IN_SERVICE', 'COMPLETED'] as const;
/** Index of the last step reached; a cancelled or disputed order keeps the steps it reached before. */
export function reachedStep(order: Pick<MobileOrder, 'status' | 'serviceStartedAt' | 'buyerStartConfirmedAt' | 'companionStartConfirmedAt' | 'startBy'>) {
  if (order.status === 'COMPLETED') return 3;
  if (order.status === 'IN_SERVICE' || order.status === 'AWAITING_COMPLETION' || order.serviceStartedAt !== null) return 2;
  if (order.status === 'ACCEPTED' || order.startBy !== undefined || order.buyerStartConfirmedAt !== undefined || order.companionStartConfirmedAt !== undefined) return 1;
  return 0;
}

/** True when this side has confirmed the start and the other has not. */
export function waitingForPeer(order: MobileOrder) {
  if (order.status !== 'ACCEPTED') return false;
  return (order.viewerRole === 'buyer' ? order.buyerStartConfirmedAt : order.companionStartConfirmedAt) !== undefined;
}

/** The buttons the backend will accept from this side in this status, in display order. */
export function orderActions(order: MobileOrder): OrderAction[] {
  const buyer = order.viewerRole === 'buyer';
  switch (order.status) {
    case 'CREATED': return buyer ? ['cancel'] : ['accept', 'reject'];
    case 'ACCEPTED': return waitingForPeer(order) ? ['cancel'] : ['start', 'cancel'];
    case 'IN_SERVICE': return buyer ? ['complete'] : ['submit-completion'];
    case 'AWAITING_COMPLETION': return buyer && order.completionProof ? ['complete'] : [];
    default: return [];
  }
}

/** After-sales steps the backend accepts now: either side reports a problem before the start, the companion stops a running service, the buyer disputes a finished one. */
export type OrderExtra = 'report-start-issue' | 'abort' | 'dispute';
export function orderExtras(order: MobileOrder): OrderExtra[] {
  if (order.status === 'ACCEPTED') return order.startException ? [] : ['report-start-issue'];
  if (order.status === 'IN_SERVICE') return order.viewerRole === 'companion' ? ['abort'] : [];
  if (order.status === 'AWAITING_COMPLETION') return order.viewerRole === 'buyer' ? ['dispute'] : [];
  return [];
}
export const afterSalesLimits = { reasonMax: 500, files: 3 } as const;
/** What is missing before an after-sales request can be sent. */
export function extraReady(extra: OrderExtra, reason: string, files: number) {
  if (extra === 'abort') return true;
  if (!reason.trim() || reason.trim().length > afterSalesLimits.reasonMax) return false;
  return extra !== 'dispute' || (files >= 1 && files <= afterSalesLimits.files);
}

export function orderHint(order: MobileOrder): MobileMessageKey {
  const buyer = order.viewerRole === 'buyer';
  switch (order.status) {
    case 'CREATED': return buyer ? 'mobile.hint.buyerCreated' : 'mobile.hint.companionCreated';
    case 'ACCEPTED': return waitingForPeer(order) ? 'mobile.hint.waitingPeer' : 'mobile.hint.accepted';
    case 'IN_SERVICE': return 'mobile.hint.inService';
    case 'AWAITING_COMPLETION': return buyer ? 'mobile.hint.buyerAwaiting' : 'mobile.hint.companionAwaiting';
    case 'COMPLETED': return 'mobile.hint.completed';
    case 'DISPUTED': return 'mobile.hint.disputed';
    default: return `mobile.cancelled.${cancellationReasons.includes(order.cancellationReason as CancellationReason) ? order.cancellationReason as CancellationReason : 'CANCELLED'}`;
  }
}

/** The deadline that applies now, if any. */
export function orderDeadline(order: MobileOrder): { label: MobileMessageKey; at: number } | undefined {
  if (order.status === 'CREATED' && order.acceptBy !== undefined) return { label: 'mobile.acceptBy', at: order.acceptBy };
  if (order.status === 'ACCEPTED' && order.startBy !== undefined) return { label: 'mobile.startBy', at: order.startBy };
  return undefined;
}

export const orderIsLive = (status: OrderStatus) => status === 'CREATED' || status === 'ACCEPTED' || status === 'IN_SERVICE' || status === 'AWAITING_COMPLETION';

/** The server floors the coin total; this mirrors it for the confirm screen. */
export const orderTotal = (unitPrice: number, quantity: number) => Math.floor(unitPrice * quantity);
export const clampQuantity = (value: number) => Math.min(100, Math.max(1, Math.floor(value) || 1));

export function orderErrorKey(error: unknown): MobileMessageKey {
  const code = error instanceof Error ? error.message : '';
  if (/WALLET_INSUFFICIENT_BALANCE|WALLET_DEBT_BLOCKED/.test(code)) return 'mobile.insufficient';
  if (/ORDER_SELF_BOOKING/.test(code)) return 'mobile.selfOrder';
  if (/ORDER_ALREADY_IN_PROGRESS/.test(code)) return 'mobile.ongoingOrder';
  if (/CHAT_PEER_NOT_FOUND|CHAT_SELF_NOT_ALLOWED|CHAT_ACTION_BLOCKED|CHAT_REGION_UNAVAILABLE/.test(code)) return 'mobile.chatUnavailable';
  if (/ORDER_COMPANION|ORDER_SERVICE_UNAVAILABLE|ORDER_RELATION_UNAVAILABLE|ORDER_GAME_REQUIRES_REVIEW|PRICE_OUT_OF_LEVEL_BAND|COMPANION_NOT_FOUND|CHAT_COMPANION_NOT_APPROVED/.test(code)) return 'mobile.companionUnavailable';
  if (/ORDER_INVALID_TRANSITION|ORDER_PROOF_REVIEW_REQUIRED|ORDER_SETTLEMENT_CLOSED|REVIEW_ALREADY_EXISTS/.test(code)) return 'mobile.orderChanged';
  if (/ORDER_DISPUTE_ATTACHMENTS_INVALID/.test(code)) return 'mobile.disputeLimits';
  if (/ORDER_PROOF_INVALID|API_UPLOAD_INVALID/.test(code)) return 'mobile.proofInvalid';
  if (/ACTION_BLOCKED|FORBIDDEN|CHAT_REGION|REVIEW_BUYER_ONLY/.test(code)) return 'mobile.actionBlocked';
  if (/REVIEW_FEEDBACK_INVALID|VALIDATION_ERROR/.test(code)) return 'mobile.invalid';
  if (/SESSION_EXPIRED/.test(code)) return 'mobile.expired';
  return 'mobile.error';
}

/** Appends a page and drops rows already shown, so a row that moved between pages is not listed twice. */
export function mergeOrderPages(current: MobileOrder[], page: MobileOrder[]) {
  const seen = new Set(current.map(order => order.id));
  return [...current, ...page.filter(order => !seen.has(order.id))];
}

/** Orders are priced per hour or per match; anything else the server sends is read as an hour, as the server does. */
export const unitKey = (unit: string): MobileMessageKey => unit === 'match' || unit === 'game' ? 'mobile.game' : 'mobile.hour';

/**
 * What a completed order shows about the buyer's review. `review` is undefined until the buyer's reviews are read,
 * so the action never shows on an order that already has one. Only the buyer of a completed order can rate.
 */
export function reviewView(order: { status: string; viewerRole?: string }, review: unknown, open: boolean): 'none' | 'shown' | 'offer' | 'form' {
  if (order.status !== 'COMPLETED' || order.viewerRole !== 'buyer' || review === undefined) return 'none';
  if (review) return 'shown';
  return open ? 'form' : 'offer';
}
