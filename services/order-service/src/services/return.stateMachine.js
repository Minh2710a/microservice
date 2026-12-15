/**
 * Strict state machine for Return Requests & A-to-Z Guarantee disputes.
 *
 *   REQUESTED -> APPROVED -> SHIPPED_BACK -> REFUNDED (via seller receive + refund)
 *       \-> REJECTED -> DISPUTED (A-to-Z claim) -> REFUNDED | CLOSED_DENIED
 */
export const RETURN_REASONS = Object.freeze([
  'DAMAGED',
  'WRONG_ITEM',
  'NOT_AS_DESCRIBED',
  'MISSING_PARTS',
  'CHANGED_MIND',
]);

export const RETURN_WINDOW_DAYS = 14;

export const RETURN_TRANSITIONS = Object.freeze({
  REQUESTED: ['APPROVED', 'REJECTED'],
  APPROVED: ['SHIPPED_BACK'],
  REJECTED: ['DISPUTED'],
  SHIPPED_BACK: ['RECEIVED', 'REFUNDED'],
  RECEIVED: ['REFUNDED'],
  DISPUTED: ['REFUNDED', 'CLOSED_DENIED'],
  REFUNDED: [],
  CLOSED_DENIED: [],
});

const TRACKING_REGEX = /^[A-Za-z0-9._\- ]{3,100}$/;

export const canTransitionReturn = (from, to) => (RETURN_TRANSITIONS[from] || []).includes(to);

/** Check whether a delivered sub-order is still inside the 14-day return window. */
export const isWithinReturnWindow = (deliveredAt, now = new Date()) => {
  if (!deliveredAt) return true;
  const elapsedMs = now.getTime() - new Date(deliveredAt).getTime();
  return elapsedMs <= RETURN_WINDOW_DAYS * 24 * 60 * 60 * 1000;
};

/** Validate the customer's return-shipment tracking info (APPROVED -> SHIPPED_BACK). */
export const validateReturnShipment = ({ carrier, trackingNumber } = {}) => {
  const carrierName = typeof carrier === 'string' ? carrier.trim() : '';
  const tracking = typeof trackingNumber === 'string' ? trackingNumber.trim() : '';
  if (carrierName.length < 2 || carrierName.length > 100) {
    return { ok: false, code: 'CARRIER_REQUIRED', message: 'Enter the return carrier (e.g. GHN, GHTK, ViettelPost).' };
  }
  if (!TRACKING_REGEX.test(tracking)) {
    return { ok: false, code: 'TRACKING_REQUIRED', message: 'Enter a valid return tracking number (3-100 characters).' };
  }
  return { ok: true, carrier: carrierName, tracking_number: tracking };
};
