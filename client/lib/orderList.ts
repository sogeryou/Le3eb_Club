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
};

/** The query string for an order list filter, e.g. `?role=buyer&excludeStatus=CREATED`; empty without filters. */
export function orderListQuery(filter: OrderListFilter = {}): string {
  const parts = [
    filter.role ? `role=${filter.role}` : '',
    filter.status?.length ? `status=${filter.status.join(',')}` : '',
    filter.excludeStatus?.length ? `excludeStatus=${filter.excludeStatus.join(',')}` : '',
  ].filter(Boolean);
  return parts.length ? `?${parts.join('&')}` : '';
}

// The statuses each tab of the order list asks the server for; All asks for every status.
// A dispute that support closed by cancelling the order is listed as completed, so Completed
// asks for cancelled orders as well and the list drops the ones that are simply cancelled.
export const orderTabStatuses = {
  ALL: [],
  IN_SERVICE: ['ACCEPTED', 'IN_SERVICE', 'AWAITING_COMPLETION', 'DISPUTED'],
  DISPUTED: ['DISPUTED'],
  COMPLETED: ['COMPLETED', 'CANCELLED'],
} as const satisfies Record<string, readonly OrderStatus[]>;
export type OrderTab = keyof typeof orderTabStatuses;

/** The server-side filter for one tab of the list: whose orders, and in which statuses. */
export function orderListFilter(owner: 'buyer' | 'customer', tab: OrderTab): OrderListFilter {
  const status = orderTabStatuses[tab] ?? [];
  return {
    role: owner === 'buyer' ? 'buyer' : 'companion',
    ...(status.length ? { status } : {}),
    // A buyer's order joins My orders once the companion has accepted it.
    ...(owner === 'buyer' && tab === 'ALL' ? { excludeStatus: ['CREATED'] } : {}),
  };
}
