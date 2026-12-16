import { createHmac, timingSafeEqual } from 'crypto';

const STRIPE_API = 'https://api.stripe.com/v1/checkout/sessions';
const SIGNATURE_TOLERANCE_SECONDS = 300;

const clientUrl = () => process.env.CLIENT_URL || 'http://localhost:3000';

export const stripeEnabled = () => Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_WEBHOOK_SECRET);

/**
 * Create a Stripe Checkout Session for an order.
 * VND is a zero-decimal currency in Stripe, so the amount is sent as-is.
 * Uses the REST API directly (no SDK dependency).
 */
export const createStripeSession = async (order) => {
  const params = new URLSearchParams();
  params.set('mode', 'payment');
  params.set('payment_method_types[0]', 'card');
  params.set('success_url', `${clientUrl()}/orders/${order.id}?payment=pending`);
  params.set('cancel_url', `${clientUrl()}/orders/${order.id}?payment=cancelled`);
  params.set('client_reference_id', order.id);
  params.set('metadata[order_id]', order.id);
  params.set('line_items[0][quantity]', '1');
  params.set('line_items[0][price_data][currency]', 'vnd');
  params.set('line_items[0][price_data][unit_amount]', String(Math.round(order.total_amount)));
  params.set('line_items[0][price_data][product_data][name]', `Order ${order.order_code}`);

  const response = await fetch(STRIPE_API, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`,
      'Content-Type': 'application/x-www-form-urlencoded',
      'Idempotency-Key': `checkout_${order.id}`,
    },
    body: params,
    signal: AbortSignal.timeout(10000),
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(`Stripe error: ${data?.error?.message || response.status}`);
  }
  if (!data.id || !data.url) throw new Error('Stripe did not return a checkout session');
  return { sessionId: data.id, url: data.url };
};

/**
 * Verify the `Stripe-Signature` header of a webhook and return the parsed event.
 * https://docs.stripe.com/webhooks#verify-manually
 * Throws when the signature is missing / wrong / too old.
 */
export const verifyStripeWebhook = (rawBody, signatureHeader) => {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) throw new Error('STRIPE_WEBHOOK_SECRET is not configured');
  if (typeof signatureHeader !== 'string' || !signatureHeader) throw new Error('Missing Stripe-Signature header');

  const parts = Object.fromEntries(
    signatureHeader.split(',').map((part) => {
      const [key, ...rest] = part.split('=');
      return [key.trim(), rest.join('=')];
    })
  );
  const timestamp = parts.t;
  const signatures = signatureHeader
    .split(',')
    .filter((part) => part.trim().startsWith('v1='))
    .map((part) => part.trim().slice(3));

  if (!/^\d+$/.test(timestamp || '') || !Number.isSafeInteger(Number(timestamp)) || signatures.length === 0) {
    throw new Error('Malformed Stripe-Signature header');
  }
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > SIGNATURE_TOLERANCE_SECONDS) {
    throw new Error('Stripe webhook timestamp outside the tolerance window');
  }

  const expected = createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest('hex');
  const expectedBuffer = Buffer.from(expected);
  const valid = signatures.some((sig) => {
    const buffer = Buffer.from(sig);
    return buffer.length === expectedBuffer.length && timingSafeEqual(buffer, expectedBuffer);
  });
  if (!valid) throw new Error('Invalid Stripe webhook signature');

  return JSON.parse(rawBody);
};

/**
 * Translate a Stripe event into { orderId, outcome } (or null when we do not care).
 */
export const interpretStripeEvent = (event) => {
  const session = event?.data?.object;
  const orderId = session?.metadata?.order_id || session?.client_reference_id;
  if (!orderId) return null;

  switch (event.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded':
      return session.payment_status === 'paid' ? { orderId, outcome: 'success' } : null;
    case 'checkout.session.async_payment_failed':
    case 'checkout.session.expired':
      return { orderId, outcome: 'failed' };
    default:
      return null;
  }
};

/**
 * Refund a paid Stripe Checkout Session (full or partial, for a cancelled sub-order).
 * Looks up the session's payment_intent first, then issues a Stripe Refund for `amount` (VND).
 */
export const refundStripeSession = async ({ sessionId, amount, reason, idempotencyKey }) => {
  if (!stripeEnabled() || !sessionId) {
    return { status: 'REFUND_PENDING', refundId: null, message: 'Stripe secret key or session id missing; refund queued.' };
  }

  const sessionRes = await fetch(`${STRIPE_API}/${encodeURIComponent(sessionId)}`, {
    headers: { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}` },
    signal: AbortSignal.timeout(5000),
  });
  const sessionData = await sessionRes.json();
  const paymentIntent = sessionData?.payment_intent;
  if (!sessionRes.ok || !paymentIntent) {
    return { status: 'REFUND_PENDING', refundId: null, message: 'Could not locate Stripe payment_intent; refund queued.' };
  }

  const params = new URLSearchParams();
  params.set('payment_intent', String(paymentIntent));
  params.set('amount', String(Math.round(amount)));
  params.set('reason', 'requested_by_customer');
  if (reason) params.set('metadata[cancel_reason]', String(reason).slice(0, 200));

  const refundRes = await fetch('https://api.stripe.com/v1/refunds', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`,
      'Content-Type': 'application/x-www-form-urlencoded',
      'Idempotency-Key': idempotencyKey,
    },
    body: params,
    signal: AbortSignal.timeout(10000),
  });
  const refundData = await refundRes.json();
  if (!refundRes.ok) {
    return {
      status: 'REFUND_PENDING',
      refundId: null,
      message: `Stripe refund failed (${refundData?.error?.message || refundRes.status}); queued for manual review.`,
    };
  }
  return { status: 'REFUNDED', refundId: refundData.id, message: `Stripe refund ${refundData.id} issued.` };
};
