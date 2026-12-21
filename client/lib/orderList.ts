import type { OrderServiceFields } from '@shared/contracts';

export type OrderStatus = 'CREATED' | 'ACCEPTED' | 'IN_SERVICE' | 'AWAITING_COMPLETION' | 'COMPLETED' | 'CANCELLED' | 'DISPUTED';

/** Server-side filters of GET /api/orders. Leaving one out does not filter on it. */
export type OrderListFilter = {
  /** Which side of the order the signed-in user is on. */
  role?: OrderServiceFields['viewerRole'];
  /** Only orders in one of these statuses. */
  status?: readonly OrderStatus[];
  /** No orders in any of these statuses. */
  excludeStatus?: readonly OrderStatus[];
  /**
   * ALL leaves out plainly cancelled orders; COMPLETED is completed orders plus disputes that
   * support closed by cancelling the order. Statuses still come back as stored.
   */
  tab?: 'ALL' | 'COMPLETED';
  /** Ordered at or after this moment (ms). */
  from?: number;
  /** Ordered at or before this moment (ms). */
  to?: number;
  /** Part of the service name or the order ID, any case. */
  q?: string;
};

/** One page of the list: newest first, `cursor` is the previous page's `nextCursor`. */
export type OrderPageRequest = OrderListFilter & { limit: number; cursor?: string };

/** The query string for an order list filter, e.g. `?role=buyer&excludeStatus=CREATED`; empty without filters. */
export function orderListQuery(filter: OrderListFilter | OrderPageRequest = {}): string {
  const page = filter as Partial<OrderPageRequest>;
  const parts = [
    filter.role ? `role=${filter.role}` : '',
    filter.status?.length ? `status=${filter.status.join(',')}` : '',
    filter.excludeStatus?.length ? `excludeStatus=${filter.excludeStatus.join(',')}` : '',
    filter.tab ? `tab=${filter.tab}` : '',
    filter.from !== undefined ? `from=${filter.from}` : '',
    filter.to !== undefined ? `to=${filter.to}` : '',
    filter.q?.trim() ? `q=${encodeURIComponent(filter.q.trim())}` : '',
    page.limit !== undefined ? `limit=${page.limit}` : '',
    page.cursor ? `cursor=${encodeURIComponent(page.cursor)}` : '',
  ].filter(Boolean);
  return parts.length ? `?${parts.join('&')}` : '';
}

// The statuses each tab of the order list asks the server for; All and Completed are picked by
// the server's own `tab` filter, which also knows that a dispute closed by support counts as completed.
export const orderTabStatuses = {
  ALL: [],
  IN_SERVICE: ['ACCEPTED', 'IN_SERVICE', 'AWAITING_COMPLETION', 'DISPUTED'],
  DISPUTED: ['DISPUTED'],
  COMPLETED: [],
} as const satisfies Record<string, readonly OrderStatus[]>;
export type OrderTab = keyof typeof orderTabStatuses;

/** The server-side filter for one tab of the list: whose orders, and in which statuses. */
export function orderListFilter(owner: 'buyer' | 'customer', tab: OrderTab): OrderListFilter {
  const status = orderTabStatuses[tab] ?? [];
  return {
    role: owner === 'buyer' ? 'buyer' : 'companion',
    // Plainly cancelled orders are never listed.
    tab: tab === 'COMPLETED' ? 'COMPLETED' : 'ALL',
    ...(status.length ? { status } : {}),
    // A buyer's order joins My orders once the companion has accepted it.
    ...(owner === 'buyer' && tab === 'ALL' ? { excludeStatus: ['CREATED'] } : {}),
  };
}
