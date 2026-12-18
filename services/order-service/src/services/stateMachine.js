/**
 * Strict fulfilment state machine for a seller's package (sub-order).
 *
 *   CONFIRMED -> PACKING -> SHIPPING -> DELIVERED
 *       \-> CANCELLED (triggers stock return + refund)
 *
 * No skipping ahead, no going back. PENDING / PAYMENT_FAILED / EXPIRED are driven by
 * the payment saga (never by the seller); DELIVERED and CANCELLED are final.
 */
export const SELLER_TRANSITIONS = Object.freeze({
  CONFIRMED: ['PACKING', 'CANCELLED'],
  PACKING: ['SHIPPING'],
  SHIPPING: ['DELIVERED'],
});

/** The only statuses the seller may move this package to right now. */
export const nextSellerStatuses = (status) => SELLER_TRANSITIONS[status] || [];

/** Statuses that count as "paid" for revenue and stats (cancelled packages are refunded, not revenue). */
export const PAID_SUB_STATUSES = ['CONFIRMED', 'PACKING', 'SHIPPING', 'DELIVERED'];

/** Statuses visible in the Seller Central package queue. */
export const SELLER_VISIBLE_STATUSES = ['PENDING', ...PAID_SUB_STATUSES, 'CANCELLED'];

const TRACKING_REGEX = /^[A-Za-z0-9._\- ]{3,100}$/;

/**
 * @returns {{ok: true, tracking_number?: string, carrier?: string, note?: string} | {ok: false, status: number, code: string, message: string, allowed?: string[]}}
 */
export const validateTransition = (from, to, { trackingNumber, carrier, note } = {}) => {
  const allowed = nextSellerStatuses(from);

  if (!allowed.includes(to)) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_STATE_TRANSITION',
      message: allowed.length
        ? `A ${from} package can only move to ${allowed.join(' or ')} (not ${to}).`
        : `A ${from} package can no longer change status.`,
      allowed,
    };
  }

  if (to === 'CANCELLED') {
    const reason = typeof note === 'string' ? note.trim() : '';
    if (reason.length < 3 || reason.length > 500) {
      return {
        ok: false,
        status: 400,
        code: 'CANCEL_REASON_REQUIRED',
        message: 'Enter a cancellation reason (3-500 characters) so the customer knows why it was cancelled.',
      };
    }
    return { ok: true, note: reason };
  }

  if (to === 'SHIPPING') {
    const tracking = typeof trackingNumber === 'string' ? trackingNumber.trim() : '';
    const carrierName = typeof carrier === 'string' ? carrier.trim() : '';
    if (!TRACKING_REGEX.test(tracking)) {
      return { ok: false, status: 400, code: 'TRACKING_REQUIRED', message: 'Enter a tracking number (3-100 letters, digits, - . _) to ship.' };
    }
    if (carrierName.length < 2 || carrierName.length > 100) {
      return { ok: false, status: 400, code: 'CARRIER_REQUIRED', message: 'Enter the carrier (e.g. GHN, GHTK, ViettelPost).' };
    }
    return { ok: true, tracking_number: tracking, carrier: carrierName };
  }

  return { ok: true };
};

/**
 * New status of the PARENT order after one package changed (null = leave it as it is).
 *  - every package CANCELLED                                               -> CANCELLED
 *  - every package DELIVERED or CANCELLED (and at least one DELIVERED)     -> COMPLETED
 *  - some package shipped/delivered while another is still being prepared  -> PARTIALLY_SHIPPED
 */
export const deriveParentStatus = (subStatuses) => {
  if (subStatuses.length === 0) return null;
  if (subStatuses.every((s) => s === 'CANCELLED')) return 'CANCELLED';
  if (subStatuses.every((s) => s === 'DELIVERED' || s === 'CANCELLED') && subStatuses.some((s) => s === 'DELIVERED')) {
    return 'COMPLETED';
  }

  const left = subStatuses.some((s) => s === 'CONFIRMED' || s === 'PACKING');
  const gone = subStatuses.some((s) => s === 'SHIPPING' || s === 'DELIVERED');
  return left && gone ? 'PARTIALLY_SHIPPED' : null;
};
