import { describe, expect, it, vi } from 'vitest';
import { cancellationReasons, clampQuantity, mergeOrderPages, orderActions, orderDeadline, orderErrorKey, orderHint, orderStatuses, orderTotal, reachedStep, reviewView, unitKey, waitingForPeer, type MobileOrder } from '../../mobile/src/lib/orders.js';
import { orderStatuses as serverStatuses } from '../../backend/domain/orderView.js';
import { MobileClient } from '../../mobile/src/lib/client.js';
import { mobileDictionary, type MobileMessageKey } from '../../shared/mobileMessages.js';

const order = (patch: Partial<MobileOrder>): MobileOrder => ({ id: 'ord_1', userId: 'buyer', companionId: 'cp', serviceName: 'PUBG Mobile', quantity: 2, unitPrice: 7, totalPrice: 14,
  status: 'CREATED', createdAt: 1, serviceUnit: 'hour', serviceStartedAt: null, serviceEndedAt: null, viewerRole: 'buyer', peer: { id: 'cp', username: 'Player', avatarUrl: null }, ...patch });

it('knows every order status the server can send', () => {
  expect([...orderStatuses]).toEqual([...serverStatuses]);
});
it('offers each side only the actions the server accepts in that status', () => {
  expect(orderActions(order({}))).toEqual(['cancel']);
  expect(orderActions(order({ viewerRole: 'companion' }))).toEqual(['accept', 'reject']);
  expect(orderActions(order({ status: 'ACCEPTED' }))).toEqual(['start', 'cancel']);
  expect(orderActions(order({ status: 'ACCEPTED', viewerRole: 'companion', companionStartConfirmedAt: 5 }))).toEqual(['cancel']);
  expect(orderActions(order({ status: 'ACCEPTED', viewerRole: 'buyer', companionStartConfirmedAt: 5 }))).toEqual(['start', 'cancel']);
  expect(orderActions(order({ status: 'IN_SERVICE' }))).toEqual(['complete']);
  expect(orderActions(order({ status: 'IN_SERVICE', viewerRole: 'companion' }))).toEqual(['submit-completion']);
  // The server refuses completion until the buyer has the proof it must echo back.
  expect(orderActions(order({ status: 'AWAITING_COMPLETION' }))).toEqual([]);
  expect(orderActions(order({ status: 'AWAITING_COMPLETION', completionProof: { id: 'p', mime: 'image/png', submittedAt: 9 } }))).toEqual(['complete']);
  expect(orderActions(order({ status: 'AWAITING_COMPLETION', viewerRole: 'companion', completionProof: { id: 'p', mime: 'image/png', submittedAt: 9 } }))).toEqual([]);
  for (const status of ['COMPLETED', 'CANCELLED', 'DISPUTED'] as const) {
    expect(orderActions(order({ status }))).toEqual([]);
    expect(orderActions(order({ status, viewerRole: 'companion' }))).toEqual([]);
  }
});
it('tracks the four steps and keeps the reached step after a cancellation', () => {
  expect(reachedStep(order({}))).toBe(0);
  expect(reachedStep(order({ status: 'ACCEPTED' }))).toBe(1);
  expect(reachedStep(order({ status: 'IN_SERVICE', serviceStartedAt: 3 }))).toBe(2);
  expect(reachedStep(order({ status: 'AWAITING_COMPLETION', serviceStartedAt: 3 }))).toBe(2);
  expect(reachedStep(order({ status: 'COMPLETED', serviceStartedAt: 3 }))).toBe(3);
  expect(reachedStep(order({ status: 'CANCELLED' }))).toBe(0);
  expect(reachedStep(order({ status: 'CANCELLED', startBy: 9 }))).toBe(1);
  expect(reachedStep(order({ status: 'CANCELLED', serviceStartedAt: 3 }))).toBe(2);
});
it('explains the status for each side, including why an order was cancelled', () => {
  expect(orderHint(order({}))).toBe('mobile.hint.buyerCreated');
  expect(orderHint(order({ viewerRole: 'companion' }))).toBe('mobile.hint.companionCreated');
  expect(waitingForPeer(order({ status: 'ACCEPTED', buyerStartConfirmedAt: 4 }))).toBe(true);
  expect(orderHint(order({ status: 'ACCEPTED', buyerStartConfirmedAt: 4 }))).toBe('mobile.hint.waitingPeer');
  expect(orderHint(order({ status: 'AWAITING_COMPLETION', viewerRole: 'companion' }))).toBe('mobile.hint.companionAwaiting');
  expect(orderHint(order({ status: 'CANCELLED', cancellationReason: 'START_TIMEOUT' }))).toBe('mobile.cancelled.START_TIMEOUT');
  expect(orderHint(order({ status: 'CANCELLED', cancellationReason: 'SOMETHING_NEW' }))).toBe('mobile.cancelled.CANCELLED');
  expect(orderDeadline(order({ acceptBy: 50 }))).toEqual({ label: 'mobile.acceptBy', at: 50 });
  expect(orderDeadline(order({ status: 'ACCEPTED', acceptBy: 50, startBy: 90 }))).toEqual({ label: 'mobile.startBy', at: 90 });
  expect(orderDeadline(order({ status: 'IN_SERVICE', startBy: 90 }))).toBeUndefined();
});
it('has a translation in all three languages for every status, reason, event and notification', () => {
  const keys: string[] = [...orderStatuses.map(status => 'mobile.status.' + status), ...cancellationReasons.map(reason => 'mobile.cancelled.' + reason),
    ...['PLACED', 'ACCEPTED', 'STARTED', 'PROOF_SUBMITTED', 'DISPUTED', 'COMPLETED', 'CANCELLED', 'DECLINED', 'STOPPED'].map(kind => 'mobile.event.' + kind),
    ...['CREATED', 'ACCEPTED', 'BUYER_READY', 'COMPANION_READY', 'IN_SERVICE', 'AWAITING_COMPLETION', 'COMPLETION_REMINDER', 'COMPLETED', 'CANCELLED', 'DISPUTED'].map(event => 'mobile.notify.' + event)];
  for (const locale of ['en', 'ar', 'tr'] as const) for (const key of keys) expect(mobileDictionary[locale][key as MobileMessageKey], locale + ' ' + key).toBeTruthy();
});
it('mirrors the server total and quantity limits', () => {
  expect(orderTotal(7, 2)).toBe(14);
  expect(orderTotal(2.5, 3)).toBe(7);
  expect([clampQuantity(0), clampQuantity(101), clampQuantity(3.9), clampQuantity(Number.NaN)]).toEqual([1, 100, 3, 1]);
  expect([unitKey('hour'), unitKey('match'), unitKey('unknown')]).toEqual(['mobile.hour', 'mobile.game', 'mobile.hour']);
});
it('maps server error codes to a message the user can act on', () => {
  expect(orderErrorKey(new Error('WALLET_INSUFFICIENT_BALANCE'))).toBe('mobile.insufficient');
  expect(orderErrorKey(new Error('ORDER_COMPANION_UNAVAILABLE'))).toBe('mobile.companionUnavailable');
  // A review refused for its wording has no message of its own in the App yet: it shows the general one.
  expect(orderErrorKey(new Error('CONTENT_WORDLIST_BLOCKED'))).toBe('mobile.error');
  expect(orderErrorKey(new Error('ORDER_INVALID_TRANSITION'))).toBe('mobile.orderChanged');
  expect(orderErrorKey(new Error('ORDER_PROOF_INVALID'))).toBe('mobile.proofInvalid');
  expect(orderErrorKey(new Error('ORDER_ACTION_BLOCKED'))).toBe('mobile.actionBlocked');
  expect(orderErrorKey(new Error('ORDER_ALREADY_IN_PROGRESS'))).toBe('mobile.ongoingOrder');
  expect(orderErrorKey(new Error('CHAT_REGION_UNAVAILABLE'))).toBe('mobile.chatUnavailable');
  expect(orderErrorKey(new Error('CHAT_ACTION_BLOCKED'))).toBe('mobile.chatUnavailable');
  expect(orderErrorKey(new Error('API_NETWORK'))).toBe('mobile.error');
});
it('does not list an order twice when it moves between pages', () => {
  const first = [order({ id: 'a' }), order({ id: 'b' })];
  expect(mergeOrderPages(first, [order({ id: 'b' }), order({ id: 'c' })]).map(item => item.id)).toEqual(['a', 'b', 'c']);
});
it('uploads the completion screenshot as raw bytes with its image type and the session', async () => {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetcher = vi.fn(async (url: string | URL | Request, init?: RequestInit) => { calls.push({ url: String(url), init: init! }); return Response.json({ id: 'ord_1' }); }) as typeof fetch;
  const client = new MobileClient('http://localhost:3000', { get: async () => JSON.stringify({ token: 't', refreshToken: 'r' }), set: async () => undefined, remove: async () => undefined }, fetcher);
  await client.hydrate();
  const data = new Blob([new Uint8Array([1, 2, 3])]);
  await client.request('/api/orders/ord_1/submit-completion', { method: 'POST', upload: { data, type: 'image/png' } });
  const upload = calls[calls.length - 1];
  expect(upload.url).toBe('http://localhost:3000/api/orders/ord_1/submit-completion');
  expect(upload.init.body).toBe(data);
  expect(new Headers(upload.init.headers).get('Content-Type')).toBe('image/png');
  expect(new Headers(upload.init.headers).get('Authorization')).toBe('Bearer t');
  expect(client.authHeaders()).toEqual({ Authorization: 'Bearer t' });
  await expect(client.request('/api/orders/ord_1/submit-completion', { method: 'POST', body: {}, upload: { data, type: 'image/png' } })).rejects.toThrow('API_UPLOAD_INVALID');
});

describe('order after-sales', () => {
  it('offers only what the backend accepts from this side in this status', async () => {
    const { orderExtras, extraReady } = await import('../../mobile/src/lib/orders');
    const order = (status: string, viewerRole: string, more = {}) => ({ status, viewerRole, ...more }) as never;
    expect(orderExtras(order('ACCEPTED', 'buyer'))).toEqual(['report-start-issue']);
    expect(orderExtras(order('ACCEPTED', 'companion'))).toEqual(['report-start-issue']);
    expect(orderExtras(order('ACCEPTED', 'buyer', { startException: { reportedBy: 'buyer', reason: 'x', reportedAt: 1 } }))).toEqual([]);
    expect(orderExtras(order('IN_SERVICE', 'companion'))).toEqual(['abort']);
    // A buyer's appeal during the service is not offered: that rule is still undecided.
    expect(orderExtras(order('IN_SERVICE', 'buyer'))).toEqual([]);
    expect(orderExtras(order('AWAITING_COMPLETION', 'buyer'))).toEqual(['dispute']);
    expect(orderExtras(order('AWAITING_COMPLETION', 'companion'))).toEqual([]);
    for (const status of ['CREATED', 'COMPLETED', 'CANCELLED', 'DISPUTED']) expect(orderExtras(order(status, 'buyer'))).toEqual([]);
    expect(extraReady('abort', '', 0)).toBe(true);
    expect(extraReady('report-start-issue', ' ', 0)).toBe(false);
    expect(extraReady('report-start-issue', 'late', 0)).toBe(true);
    expect(extraReady('dispute', 'bad', 0)).toBe(false);
    expect(extraReady('dispute', 'bad', 3)).toBe(true);
    expect(extraReady('dispute', 'x'.repeat(501), 1)).toBe(false);
  });
});

describe('review after completion can be skipped and left later', () => {
  it('offers the review only to the buyer of a completed order that has none', () => {
    const done = order({ status: 'COMPLETED' });
    expect(reviewView(done, undefined, false)).toBe('none'); // reviews not read yet
    expect(reviewView(done, null, false)).toBe('offer');
    expect(reviewView(done, null, true)).toBe('form');
    expect(reviewView(done, { id: 'r1' }, true)).toBe('shown');
    expect(reviewView(order({ status: 'COMPLETED', viewerRole: 'companion' }), null, true)).toBe('none');
    expect(reviewView(order({ status: 'AWAITING_COMPLETION' }), null, true)).toBe('none');
  });
  it('uses the website wording in all three languages', async () => {
    const { TR_SOURCE_LABELS } = await import('../../client/i18n/source-tr.js');
    const pairs: [MobileMessageKey, string, string][] = [['mobile.rate', 'Rate this service', 'تقييم الخدمة'], ['mobile.skip', 'Skip', 'تخطّي'],
      ['mobile.submitRating', 'Submit Review', 'إرسال التقييم'], ['mobile.feedback', 'Your feedback', 'تعليقك'],
      ['mobile.reviewFailed', 'Could not submit your review. Try again.', 'تعذر إرسال التقييم. حاول مجدداً.']];
    for (const [key, en, ar] of pairs) {
      expect(mobileDictionary.en[key]).toBe(en);
      expect(mobileDictionary.ar[key]).toBe(ar);
      expect(mobileDictionary.tr[key]).toBe(TR_SOURCE_LABELS[en]);
    }
    expect(orderErrorKey(new Error('REVIEW_ALREADY_EXISTS'))).toBe('mobile.orderChanged');
  });
});
