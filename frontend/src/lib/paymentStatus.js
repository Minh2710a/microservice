// A return URL is a navigation hint, never proof that an order was paid.
export const paymentBanner = (order, returnedFromGateway) => {
  if (order?.payment_review_required) {
    return ['noticeInfo', 'Your payment was received, but this order could not be confirmed. Please contact support for a refund review.'];
  }
  if (order?.paid_at) return ['noticeSuccess', 'Payment confirmed. Thank you for your order.'];
  if (order?.status === 'PAYMENT_FAILED') return ['noticeError', 'Payment failed. Your reserved items have been released.'];
  if (order?.status === 'EXPIRED') return ['noticeInfo', 'The payment window expired. Please place a new order.'];
  if (order?.status === 'CANCELLED') return ['noticeInfo', 'This order was cancelled.'];
  if (returnedFromGateway === 'cancelled') return ['noticeInfo', 'You left the payment page. You can resume payment before the timer ends.'];
  if (['success', 'pending', 'failed'].includes(returnedFromGateway)) {
    return ['noticeInfo', 'Waiting for payment confirmation. This page will update automatically.'];
  }
  if (['invalid', 'error'].includes(returnedFromGateway)) return ['noticeError', 'We could not verify the payment response. Please check your order status.'];
  return null;
};
