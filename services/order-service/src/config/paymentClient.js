export class PaymentUnavailableError extends Error {
  constructor(message = 'Payment service is temporarily unavailable.') {
    super(message);
    this.name = 'PaymentUnavailableError';
  }
}

const request = async (path, body) => {
  const key = process.env.PAYMENT_INTERNAL_API_KEY;
  if (!key) throw new PaymentUnavailableError('PAYMENT_INTERNAL_API_KEY is not configured.');
  const base = (process.env.PAYMENT_SERVICE_URL || 'http://localhost:4009').replace(/\/$/, '');
  try {
    const response = await fetch(`${base}/internal/payments${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Payment-Internal-Key': key },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(20000),
    });
    const data = await response.json();
    if (response.status >= 500 || response.status === 401) throw new PaymentUnavailableError();
    return { statusCode: response.status, body: data };
  } catch (error) {
    if (error instanceof PaymentUnavailableError) throw error;
    throw new PaymentUnavailableError();
  }
};

export const getPaymentConfig = async () => {
  const result = await request('/config');
  if (result.statusCode !== 200 || !Array.isArray(result.body.config?.payment_methods)) throw new PaymentUnavailableError();
  return result.body.config;
};

export const createPaymentSession = async (method, order, context = {}) => {
  const result = await request('/sessions', { method, order, context });
  if (result.statusCode !== 201 || !result.body.session?.sessionId) throw new PaymentUnavailableError();
  return result.body.session;
};

export const simulatePayment = (order, outcome) => request('/mock', {
  orderId: order.id, outcome,
  payment: { method: 'mock', sessionId: order.payment_session_id, amount: Math.round(Number(order.total_amount)), currency: order.currency },
});

export const refundPayment = async (input) => {
  try {
    const result = await request('/refunds', { ...input, amount: Math.round(Number(input.amount)) });
    if (result.statusCode === 200 && result.body.refund) return result.body.refund;
  } catch { /* Preserve cancellation/return reconciliation on an uncertain network result. */ }
  return {
    status: 'REFUND_PENDING', refundId: null, amount: Math.round(Number(input.amount) || 0),
    message: 'Payment service unavailable; refund queued for reconciliation.',
  };
};
