type Waiting = { status: string; autoConfirmAt?: number; serverTime?: number };

/** When a waiting order will be confirmed on its own. Undefined once it is disputed, completed or cancelled. */
export function autoConfirmDeadline(order: Waiting): number | undefined {
  return order.status === 'AWAITING_COMPLETION' && Number.isSafeInteger(order.autoConfirmAt) ? order.autoConfirmAt : undefined;
}

/**
 * How long after the order was read it should be read again to see the automatic confirmation.
 * Measured on the server's clock (deadline minus the server time sent with the order), never the device's.
 */
export function autoConfirmRefreshDelay(order: Waiting): number | undefined {
  const deadline = autoConfirmDeadline(order);
  if (deadline === undefined || !Number.isSafeInteger(order.serverTime)) return undefined;
  return Math.max(0, deadline - order.serverTime!) + 1_000;
}
