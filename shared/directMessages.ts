export type DirectMessage = {
  gift?: import('./gifts.js').GiftMessage;
  /** A fixed greeting line; clients show it in the reader's language. */
  greeting?: { textId: import('./greetings.js').GreetingTextId };
  sequence: number;
  senderId: string;
  content: string;
  createdAt: number;
  deletedAt?: number;
};

export type ConversationOrderStatus = 'CREATED' | 'ACCEPTED' | 'IN_SERVICE' | 'AWAITING_COMPLETION';

export const activeStatus = (status: string): status is ConversationOrderStatus =>
  status === 'CREATED' || status === 'ACCEPTED' || status === 'IN_SERVICE' || status === 'AWAITING_COMPLETION';

export type ConversationSummary = {
  id: string;
  readOnly?: boolean;
  /** The viewer sent a greeting here and cannot write again until the other person replies. */
  awaitingGreetingReply?: boolean;
  /** The other person started this conversation with a greeting. */
  greetedByPeer?: boolean;
  deletedSenderIds?: string[];
  peer: { giftCompanionId?: string; id: string; displayName: string; avatarUrl: string | null; deleted?: boolean };
  lastMessage: DirectMessage | null;
  unreadCount: number;
  orderStatus?: ConversationOrderStatus;
  hasNewOrder?: boolean;
  updatedAt: number;
};

export type ConversationOrderEvent = {
  orderId: string;
  serviceName: string;
  kind: 'PLACED' | 'ACCEPTED' | 'STARTED' | 'PROOF_SUBMITTED' | 'DISPUTED' | 'COMPLETED' | 'CANCELLED' | 'DECLINED' | 'STOPPED';
  createdAt: number;
};

export type MessagePage = { conversation: ConversationSummary; messages: DirectMessage[]; orderEvents: ConversationOrderEvent[]; hasOlder: boolean };
