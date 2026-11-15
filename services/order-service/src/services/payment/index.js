import { stripeEnabled, createStripeSession } from './stripe.js';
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

export const isPaymentMethodAvailable = (method) => Boolean(ENABLED[method]?.());

/**
 * Start a payment with the chosen provider.
 * @returns {Promise<{ sessionId: string, url: string|null }>}
 *   url === null  => nothing to redirect to (mock: the UI shows Success / Fail buttons)
 */
export const createPaymentSession = async (method, order, context = {}) => {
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
