export type DirectMessage = {
  sequence: number;
  senderId: string;
  content: string;
  createdAt: number;
  deletedAt?: number;
};

export type ConversationOrderStatus = 'CREATED' | 'ACCEPTED' | 'IN_SERVICE' | 'AWAITING_COMPLETION';

export type ConversationSummary = {
  id: string;
  readOnly?: boolean;
  deletedSenderIds?: string[];
  peer: { id: string; displayName: string; avatarUrl: string | null; deleted?: boolean };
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
