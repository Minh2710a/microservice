import { randomUUID } from 'crypto';
import { stripeEnabled, createStripeSession, refundStripeSession } from './stripe.js';
import { vnpayEnabled, createVnpayUrl } from './vnpay.js';

/** Mock payment (buttons in the UI) is a demo tool: never offered in production. */
export const mockEnabled = () =>
  process.env.NODE_ENV !== 'production' && process.env.ENABLE_DEMO_ENDPOINTS !== 'false';

const ENABLED = {
  mock: mockEnabled,
  stripe: stripeEnabled,
  vnpay: vnpayEnabled,
};

export const availablePaymentMethods = () =>
  Object.entries(ENABLED)
    .filter(([, isEnabled]) => isEnabled())
    .map(([method]) => method);

export const isPaymentMethodAvailable = (method) =>
  Object.hasOwn(ENABLED, method) && ENABLED[method]();

/**
 * Start a payment with the chosen provider.
 * @returns {Promise<{ sessionId: string, url: string|null }>}
 *   url === null  => nothing to redirect to (mock: the UI shows Success / Fail buttons)
 */
export const createPaymentSession = async (method, order, context = {}) => {
  if (!isPaymentMethodAvailable(method)) throw new Error(`Payment method unavailable: ${method}`);
  switch (method) {
    case 'mock':
      return { sessionId: `mock_${order.id}`, url: null };
    case 'stripe':
      return createStripeSession(order);
    case 'vnpay':
      return createVnpayUrl(order, context);
    default:
      throw new Error(`Unsupported payment method: ${method}`);
  }
};

/**
 * Refund a cancelled sub-order's amount (partial or full refund depending on sub-order split).
 * Never throws on provider downtime so cancellation isn't blocked after stock is returned;
 * falls back to REFUND_PENDING for operator reconciliation.
 */
export const refundPayment = async ({ method, sessionId, amount, reason, idempotencyKey }) => {
  try {
    switch (method) {
      case 'mock':
        return {
          status: 'REFUNDED',
          refundId: `mock_re_${randomUUID().slice(0, 8)}`,
          amount: Math.round(Number(amount) || 0),
          message: 'Mock refund completed immediately.',
        };
      case 'stripe':
        return { ...(await refundStripeSession({ sessionId, amount, reason, idempotencyKey })), amount: Math.round(Number(amount) || 0) };
      case 'vnpay':
        return {
          status: 'REFUND_PENDING',
          refundId: null,
          amount: Math.round(Number(amount) || 0),
          message: 'VNPay refund queued for settlement.',
        };
      default:
        return {
          status: 'REFUND_PENDING',
          refundId: null,
          amount: Math.round(Number(amount) || 0),
          message: 'Refund queued.',
        };
    }
  } catch (error) {
    console.warn(`[Payment] Refund call failed (${method}): ${error.message}`);
    return {
      status: 'REFUND_PENDING',
      refundId: null,
      amount: Math.round(Number(amount) || 0),
      message: 'Gateway refund unavailable; queued for settlement.',
    };
  }
};
