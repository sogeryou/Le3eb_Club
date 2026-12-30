import type { OrderServiceFields } from '../../shared/contracts.js';
import { normalizeServiceUnit } from '../../shared/serviceUnits.js';
import type { OrderEntity } from './types.js';

export const orderStatuses = ['CREATED', 'ACCEPTED', 'IN_SERVICE', 'AWAITING_COMPLETION', 'COMPLETED', 'CANCELLED', 'DISPUTED'] as const satisfies readonly OrderEntity['status'][];

/**
 * When the service ended, or null while it has not started or is still running.
 * Orders saved before `serviceEndedAt` existed fall back to the moment that took them out of service.
 */
export function serviceEndedAt(order: OrderEntity): number | null {
  if (order.serviceEndedAt !== undefined) return order.serviceEndedAt;
  if (order.startedAt === undefined) return null;
  return order.completionProof?.submittedAt ?? order.serviceDisputedAt ?? order.completedAt ?? order.cancelledAt ?? null;
}

/** Fields every order response carries: the canonical pricing unit and the service window. */
export function orderServiceFields(order: OrderEntity): Omit<OrderServiceFields, 'viewerRole'> {
  return {
    serviceUnit: normalizeServiceUnit(order.serviceUnit),
    serviceStartedAt: order.startedAt ?? null,
    serviceEndedAt: serviceEndedAt(order),
    ...(order.autoConfirmAt !== undefined ? { autoConfirmAt: order.autoConfirmAt } : {}),
    ...(order.completionReminderSentAt !== undefined ? { completionReminderSentAt: order.completionReminderSentAt } : {}),
  };
}
