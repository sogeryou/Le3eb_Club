import { describe, expect, it } from 'vitest';
import { orderListFilter, orderListQuery } from '../../client/lib/orderList';

describe('order list filters sent to the server', () => {
  it('builds the query string GET /api/orders accepts', () => {
    expect(orderListQuery()).toBe('');
    expect(orderListQuery({})).toBe('');
    expect(orderListQuery({ role: 'buyer', excludeStatus: ['CREATED'] })).toBe('?role=buyer&excludeStatus=CREATED');
    expect(orderListQuery({ role: 'companion', status: ['ACCEPTED', 'IN_SERVICE'] })).toBe('?role=companion&status=ACCEPTED,IN_SERVICE');
    expect(orderListQuery({ status: [], excludeStatus: [] })).toBe('');
  });

  it('asks for the buyer side without orders still waiting to be accepted', () => {
    expect(orderListQuery(orderListFilter('buyer', 'ALL'))).toBe('?role=buyer&excludeStatus=CREATED');
  });

  it('asks for every customer order, including the ones waiting to be accepted', () => {
    expect(orderListQuery(orderListFilter('customer', 'ALL'))).toBe('?role=companion');
  });

  it('asks for the statuses behind each tab', () => {
    for (const [owner, role] of [['buyer', 'buyer'], ['customer', 'companion']] as const) {
      expect(orderListQuery(orderListFilter(owner, 'IN_SERVICE'))).toBe(`?role=${role}&status=ACCEPTED,IN_SERVICE,AWAITING_COMPLETION,DISPUTED`);
      expect(orderListQuery(orderListFilter(owner, 'DISPUTED'))).toBe(`?role=${role}&status=DISPUTED`);
      // A dispute closed by cancelling the order is shown as completed, so cancelled orders come along.
      expect(orderListQuery(orderListFilter(owner, 'COMPLETED'))).toBe(`?role=${role}&status=COMPLETED,CANCELLED`);
    }
  });
});
