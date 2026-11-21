/**
 * Strict fulfilment state machine for a seller's package (sub-order).
 *
 *   CONFIRMED -> PACKING -> SHIPPING -> DELIVERED
 *
 * No skipping ahead, no going back. PENDING / CANCELLED / PAYMENT_FAILED / EXPIRED are driven by
 * the payment saga (never by the seller); DELIVERED is final.
 */
export const SELLER_TRANSITIONS = Object.freeze({
  CONFIRMED: ['PACKING'],
  PACKING: ['SHIPPING'],
  SHIPPING: ['DELIVERED'],
});

/** The only statuses the seller may move this package to right now. */
export const nextSellerStatuses = (status) => SELLER_TRANSITIONS[status] || [];

/** Statuses that count as "paid" for revenue and stats. */
export const PAID_SUB_STATUSES = ['CONFIRMED', 'PACKING', 'SHIPPING', 'DELIVERED'];

const TRACKING_REGEX = /^[A-Za-z0-9._\- ]{3,100}$/;

/**
 * @returns {{ok: true, tracking_number?: string, carrier?: string} | {ok: false, status: number, code: string, message: string, allowed?: string[]}}
 */
export const validateTransition = (from, to, { trackingNumber, carrier } = {}) => {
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
 *  - every package DELIVERED                     -> COMPLETED
 *  - some package shipped/delivered while another is still being prepared -> PARTIALLY_SHIPPED
 */
export const deriveParentStatus = (subStatuses) => {
  if (subStatuses.length > 0 && subStatuses.every((s) => s === 'DELIVERED')) return 'COMPLETED';

  const left = subStatuses.some((s) => s === 'CONFIRMED' || s === 'PACKING');
  const gone = subStatuses.some((s) => s === 'SHIPPING' || s === 'DELIVERED');
  return left && gone ? 'PARTIALLY_SHIPPED' : null;
};
