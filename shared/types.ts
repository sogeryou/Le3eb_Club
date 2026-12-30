import type { MoneyPolicySnapshot } from './money.js';
import type { ContentModerationView } from './moderation.js';

export interface Message {
  id: string;
  senderId: string;
  receiverId: string;
  content: string;
  timestamp: number;
  type: 'text' | 'emoji' | 'gift' | 'playlink';
  giftId?: number;
  playlinkId?: string;
}

export interface ChatSession {
  id: string;
  participantId: string;
  lastMessage: string;
  lastTimestamp: number;
  unreadCount: number;
}

export interface IMOrder {
  id: string;
  epalId: string;
  customerId?: string;
  customerName?: string;
  customerAvatar?: string;
  serviceName: string;
  status: 'PENDING' | 'ONGOING' | 'COMPLETED' | 'CANCELLED';
  price: number;
  timestamp: number;
  unit?: string;
  unitPrice?: number;
  quantity?: number;
  endTime?: number;
  reviewed?: boolean;
  reviewRating?: number;
  reviewTags?: string[];
  reviewFeedback?: string;
}

export type Category = 'GAMES' | 'CHILLING' | 'FAVOURITE';

export interface Game {
  group?: import('./gameOptions.js').GameGroup;
  options?: import('./gameOptions.js').GameOptions;
  id: string;
  name: string;
  onlineCompanions?: number;
  imageUrl: string;
  category: Category;
  hasRank?: boolean;
  hasMain?: boolean;
  hasServer?: boolean;
  hasPlatform?: boolean;
}

export interface EPalServiceVariant {
  name: string;
  price: number;
  unit: string;
}

export interface EPalService {
  id: string;
  name: string;
  icon: string;
  posterUrl: string;
  description: string;
  rating: number;
  orderCount: string;
  screenshots: string[];
  variants: EPalServiceVariant[];
  /** Approved voice greeting of the game this service belongs to. Absent: no play key. */
  voiceUrl?: string;
  details?: {
    rank?: string;
    server?: string;
    main?: string;
    style?: string;
    platform?: string;
  };
}

export interface EPalReview {
  accountDeleted?: boolean;
  id: string;
  userName: string;
  userAvatar: string;
  rating: number;
  comment: string;
  date: string;
  timestamp: number;
  tags?: string[];
}

export interface Coupon {
  id: string;
  name: string;
  discount: number;
  type: 'FIXED' | 'PERCENTAGE';
  minSpend?: number;
}

export interface Playlink {
  id: string;
  gameName: string;
  posterUrl: string;
  rank?: string;
  server?: string;
  role?: string;
  nickname?: string;
  platform?: string;
  style?: string;
}

export interface PostComment {
  threadId?: string;
  replyToId?: string;
  accountDeleted?: boolean;
  moderation?: ContentModerationView;
  id: string;
  userId: string;
  userName: string;
  userAvatar: string;
  content: string;
  likes: number;
  timestamp: number;
  replyToUserName?: string;
  deleted?: boolean;
  isLiked?: boolean;
  replies?: PostComment[];
}

export interface Post {
  isFavorited?: boolean;
  accountDeleted?: boolean;
  moderation?: ContentModerationView;
  id: string;
  userId: string;
  userName: string;
  userAvatar: string;
  content: string;
  images?: string[];
  gameId?: string;
  gameName?: string;
  likes: number;
  comments: number;
  commentsList?: PostComment[];
  timestamp: number;
  editedAt?: number;
  isLiked?: boolean;
}

export interface EPal {
  gamePreferences?: Partial<Record<import('./gameOptions.js').GameField, string>>;
  id: string;
  userId?: string;
  name: string;
  avatarUrl: string;
  rating: number;
  orderCount: string;
  price: number;
  /** What `price` is charged per. Left out by older data, which is priced per hour. */
  priceUnit?: import('./serviceUnits.js').ServiceUnit;
  game: string;
  tags: string[];
  gender?: 'Male' | 'Female' | 'Other';
  onlineStatus?: 'Online' | 'Offline' | 'Busy';
  region?: string;
  followersCount?: string;
  followingCount?: string;
  isLegend?: boolean;
  /** Approved voice greeting shown on companion rows. Absent: no play key. */
  voiceUrl?: string;
  /** Approved greetings by game id, for rows listed under one game. */
  voiceByGame?: Record<string, string>;
  services?: EPalService[];
  reviews?: EPalReview[];
  reviewTags?: { name: string; count: number }[];
  playlinks?: Playlink[];
  /** Whether the viewer may open a chat from this profile; absent until the profile has been read. */
  canChat?: boolean;
  /** The companion behind this profile, when chats with it go to a companion and not to a user. */
  chatCompanionId?: string | null;
  bio?: string;
  album?: string[];
  birthday?: string;
  email?: string;
  phone?: string;
}

export interface RechargePackage {
  id: string;
  amount: number; // USD
  coins: number;
  bonus?: number;
  grossCoins?: number;
  channelFeeUsd?: number;
  moneyPolicy?: MoneyPolicySnapshot;
  sandboxOnly?: boolean;
}

export type RechargeStatus = 'PENDING' | 'PAID' | 'SUCCESS' | 'FAILED' | 'REFUNDED';

export interface RechargeOrder {
  bonus?: number; // Existing sandbox quotes persist this field alongside coins.
  storeRefundEvents?: { channel: 'GOOGLE_PAY' | 'APPLE_PAY'; eventId: string; ledgerId: string; recordedAt: number }[];
  id: string;
  userId: string;
  packageId: string;
  amount: number;
  coins: number;
  paymentMethod: 'GOOGLE_PAY' | 'APPLE_PAY';
  status: RechargeStatus;
  transactionId?: string;
  timestamp: number;
  riskFlag?: boolean;
  riskReason?: string;
  grossCoins?: number;
  channelFeeUsd?: number;
  moneyPolicy?: MoneyPolicySnapshot;
  sandboxOnly?: boolean;
}

export interface WalletTransaction {
  gift?: import('./gifts.js').GiftReceipt;
  id: string;
  userId?: string;
  type: 'RECHARGE' | 'DEBT_REPAY' | 'ORDER_HOLD' | 'ORDER_RELEASE' | 'ORDER_PAY' | 'REFUND' | 'REWARD_GRANT' | 'ADMIN_ADJUST' | 'EXCHANGE' | 'WITHDRAW' | 'INCOME' | 'GIFT_PAY' | 'REGION_CLEAR' | 'ACCOUNT_FORFEIT' | 'STORE_REFUND';
  balanceEffect?: 'NONE';
  currency?: 'COIN' | 'DIAMOND';
  amount: number; // Coins or Diamonds
  balanceSource?: 'frozen';
  /** Signed part of `amount` that moved through the gifted coin bucket; the rest is purchased. */
  giftedAmount?: number;
  giftedBalanceAfter?: number;
  balanceAfter?: number;
  repaidDebtAmount?: number;
  remainingDebtAfter?: number;
  referenceId?: string; // Order ID or Recharge ID
  timestamp: number;
  description: string;
}

export interface Wallet {
  userId: string;
  balance: number; // Net coins, already reduced by outstanding debt.
  availableCoins?: number;
  /** Legacy v15 storage fields are read only during migration. */
  giftedBalance?: number;
  purchasedAvailable?: number;
  recoverableDebt?: number;
  frozenPurchased?: number;
  frozenGifted?: number;
  purchasedBalance?: number;
  purchasedDebt?: number;
  spendingBlockedByDebt?: boolean;
  frozenCoins?: number;
  /** Diamonds the user can spend, and diamonds held by open withdrawal requests. */
  diamondAvailable?: number;
  diamondFrozen?: number;
  lastUpdated: number;
}

export interface PlayerRanking {
  level: number;
  score: number;
  justLeveledUpThisWeek: boolean;
  weeksWithoutOrder: number;
  weeklyPointsBreakdown: {
    activity: number;
    service: number;
    decay: number;
    penalty: number;
  };
  weeklyStats: {
    logins: number;
    posts: number;
    greetings: number;
    responseRate: number;
    acceptanceRate: number;
    newUsersServed: number;
    repeatUsersServed: number;
    rating: number;
    totalStars: number;
    giftIncome: number;
    totalIncome: number;
    noOrderWeeks: number;
    consecutiveL1Weeks: number;
  };
  status: 'ACTIVE' | 'SUSPENDED';
  lastUpdateTimestamp: number;
}

export interface Notification {
  id: string;
  title: string;
  content: string;
  time: string;
  timestamp: number;
  type: 'ORDER' | 'SOCIAL' | 'SYSTEM';
  unread: boolean;
  orderId?: string;
}
