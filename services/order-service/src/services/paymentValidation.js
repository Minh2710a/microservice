// Order owns its total and reservation; validate every result under the order lock.
export const matchesOrderPayment = (order, payment) => Boolean(
  payment && payment.method === order.payment_method &&
  typeof payment.sessionId === 'string' && payment.sessionId.length > 0 &&
  payment.sessionId === order.payment_session_id &&
  typeof payment.amount === 'number' && Number.isSafeInteger(payment.amount) && payment.amount >= 0 &&
  payment.amount === Math.round(Number(order.total_amount)) &&
  typeof payment.currency === 'string' && payment.currency.toUpperCase() === order.currency
);
