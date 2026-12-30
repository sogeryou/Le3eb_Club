import type { GiftItem, GiftRequest } from '../../../shared/gifts';
import type { MobileMessageKey } from '../../../shared/mobileMessages';

/** Same ceiling as the server (`MAX_GIFTS`); kept here so the app does not import server-side schema code. */
export const maxGifts = 99;
export const giftQuantity = (value: number) => Math.min(maxGifts, Math.max(1, Math.trunc(value) || 1));
export const giftTotal = (item: Pick<GiftItem, 'price'> | undefined, quantity: number) => item ? item.price * giftQuantity(quantity) : 0;
/** The request carries the price the user saw, so a price change is refused instead of charged. */
export const giftRequest = (requestId: string, companionId: string, item: Pick<GiftItem, 'id' | 'price'>, quantity: number): GiftRequest =>
  ({ requestId, companionId, giftId: item.id, quantity: giftQuantity(quantity), unitPrice: item.price });

const errors: Record<string, MobileMessageKey> = {
  WALLET_INSUFFICIENT_BALANCE: 'mobile.insufficient', WALLET_DEBT_BLOCKED: 'mobile.insufficient',
  GIFT_UNAVAILABLE: 'mobile.giftUnavailable', GIFT_CHANGED: 'mobile.giftChanged', GIFT_REQUEST_MISMATCH: 'mobile.giftChanged', GIFT_BLOCKED: 'mobile.giftBlocked', GIFT_INVALID: 'mobile.invalid',
};
export const giftError = (failure: unknown): MobileMessageKey => errors[failure instanceof Error ? failure.message : ''] ?? 'mobile.error';
/** A changed catalogue or request needs a fresh list and a new request id. */
export const giftNeedsRefresh = (failure: unknown) => failure instanceof Error && /^GIFT_(CHANGED|REQUEST_MISMATCH)$/.test(failure.message);
