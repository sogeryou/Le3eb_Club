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
    expect(orderListQuery(orderListFilter('buyer', 'ALL'))).toBe('?role=buyer&excludeStatus=CREATED&tab=ALL');
  });

  it('asks for every customer order, including the ones waiting to be accepted', () => {
    expect(orderListQuery(orderListFilter('customer', 'ALL'))).toBe('?role=companion&tab=ALL');
  });

  it('asks for the statuses behind each tab', () => {
    for (const [owner, role] of [['buyer', 'buyer'], ['customer', 'companion']] as const) {
      expect(orderListQuery(orderListFilter(owner, 'IN_SERVICE'))).toBe(`?role=${role}&status=ACCEPTED,IN_SERVICE,AWAITING_COMPLETION,DISPUTED&tab=ALL`);
      expect(orderListQuery(orderListFilter(owner, 'DISPUTED'))).toBe(`?role=${role}&status=DISPUTED&tab=ALL`);
      // The server's Completed tab also holds disputes that support closed by cancelling the order.
      expect(orderListQuery(orderListFilter(owner, 'COMPLETED'))).toBe(`?role=${role}&tab=COMPLETED`);
    }
  });

  it('adds the date range, the search and the page to the query', () => {
    expect(orderListQuery({ ...orderListFilter('buyer', 'COMPLETED'), from: 10, to: 20, q: '  Duo #7 ', limit: 20, cursor: 'ord 1' }))
      .toBe('?role=buyer&tab=COMPLETED&from=10&to=20&q=Duo%20%237&limit=20&cursor=ord%201');
    expect(orderListQuery({ q: '   ' })).toBe('');
  });
});
