export type GiftItem = {
  id: string;
  icon: string;
  name: { en: string; ar: string; tr: string };
  price: number;
  enabled: boolean;
};

export const MAX_GIFTS = 99;
export const giftCatalog: GiftItem[] = [
  { id: 'rose', icon: '🌹', name: { en: 'Rose', ar: 'وردة', tr: 'Gül' }, price: 1, enabled: true },
  { id: 'coffee', icon: '☕', name: { en: 'Coffee', ar: 'قهوة', tr: 'Kahve' }, price: 5, enabled: true },
  { id: 'star', icon: '🌟', name: { en: 'Star', ar: 'نجمة', tr: 'Yıldız' }, price: 20, enabled: true },
  { id: 'crown', icon: '👑', name: { en: 'Crown', ar: 'تاج', tr: 'Taç' }, price: 50, enabled: true },
];

export type GiftRequest = {
  requestId: string;
  companionId: string;
  giftId: string;
  quantity: number;
  unitPrice: number;
};

export type GiftMessage = Pick<GiftItem, 'icon' | 'name'> & { quantity: number };
export type GiftReceipt = GiftMessage & Omit<GiftRequest, 'requestId'> & {
  policyId: string;
  diamonds: number;
  giftIncomeUsd: number;
  payment?: { requestId: string; coins: number } | { requestId: string; gifted: number; purchased: number };
};
