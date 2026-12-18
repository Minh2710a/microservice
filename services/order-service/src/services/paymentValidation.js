// Order owns its total and reservation; validate every result under the order lock.
export const matchesOrderPayment = (order, payment) => Boolean(
  payment?.method === 'qr' && order.payment_method === 'qr' &&
  typeof payment.sessionId === 'string' && /^qr_[A-Za-z0-9_-]{32}$/.test(payment.sessionId) &&
  payment.sessionId === order.payment_session_id &&
  typeof payment.amount === 'number' && Number.isSafeInteger(payment.amount) && payment.amount >= 0 &&
  payment.amount === Math.round(Number(order.total_amount)) &&
  typeof payment.currency === 'string' && payment.currency.toUpperCase() === order.currency
);
