import { interpretStripeEvent } from '../providers/stripe.js';
import { verifyVnpayQuery } from '../providers/vnpay.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// Dependencies are injected so callback behavior can be tested without infrastructure.
export const processStripeEvent = async (event, { handlePaymentResult }) => {
  const decision = interpretStripeEvent(event);
  if (!decision || !UUID.test(decision.orderId)) return null;
  const session = event.data.object;
  return handlePaymentResult({
    ...decision,
    payment: { method: 'stripe', sessionId: session.id, amount: session.amount_total, currency: session.currency },
  });
};

export const processVnpayNotification = async (params, { findOrder, handlePaymentResult, readOnly = false }) => {
  const verified = verifyVnpayQuery(params);
  if (!verified.valid) return { code: '97', message: 'Invalid signature or parameters' };
  const order = await findOrder('vnpay', verified.txnRef);
  if (!order) return { code: '01', message: 'Order not found' };
  if (Math.round(Number(order.total_amount)) !== verified.amount || order.currency !== 'VND') {
    return { code: '04', message: 'Invalid amount or currency' };
  }
  const outcome = verified.success ? 'success' : 'failed';
  // The browser return is informational. Only the server-to-server IPN mutates orders.
  if (readOnly) return { orderId: order.id, outcome: 'pending' };
  const result = await handlePaymentResult({
    orderId: order.id,
    outcome,
    payment: { method: 'vnpay', sessionId: verified.txnRef, amount: verified.amount, currency: 'VND' },
  });
  if (result.statusCode >= 400) return { code: '99', message: 'Payment processing incomplete' };
  return {
    code: result.body.replayed ? '02' : '00',
    message: result.body.replayed ? 'Order already confirmed' : 'Confirm Success',
    orderId: order.id,
  };
};

