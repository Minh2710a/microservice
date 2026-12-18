// Only the persisted order state can confirm payment.
export const paymentBanner = (order) => {
  if (order?.payment_review_required) {
    return ['noticeInfo', 'Your payment was received, but this order could not be confirmed. Please contact support for a refund review.'];
  }
  if (order?.paid_at) return ['noticeSuccess', 'Payment confirmed. Thank you for your order.'];
  if (order?.status === 'PAYMENT_FAILED') return ['noticeError', 'Payment failed. Your reserved items have been released.'];
  if (order?.status === 'EXPIRED') return ['noticeInfo', 'The payment window expired. Please place a new order.'];
  if (order?.status === 'CANCELLED') return ['noticeInfo', 'This order was cancelled.'];
  return null;
};
