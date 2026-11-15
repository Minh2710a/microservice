import { createHmac, timingSafeEqual } from 'crypto';

export const vnpayEnabled = () => Boolean(process.env.VNPAY_TMN_CODE && process.env.VNPAY_HASH_SECRET);

/** yyyyMMddHHmmss in GMT+7 (what VNPay expects) */
const formatVnpDate = (date) => {
  const shifted = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  return (
    `${shifted.getUTCFullYear()}${pad(shifted.getUTCMonth() + 1)}${pad(shifted.getUTCDate())}` +
    `${pad(shifted.getUTCHours())}${pad(shifted.getUTCMinutes())}${pad(shifted.getUTCSeconds())}`
  );
};

/** VNPay signs the url-encoded query string of the params sorted by key (space => '+'). */
const buildSignedQuery = (params) => {
  const sorted = Object.keys(params)
    .filter((key) => params[key] !== undefined && params[key] !== null && params[key] !== '')
    .sort();
  return sorted.map((key) => `${encodeURIComponent(key)}=${encodeURIComponent(params[key]).replace(/%20/g, '+')}`).join('&');
};

const sign = (queryString) =>
  createHmac('sha512', process.env.VNPAY_HASH_SECRET).update(Buffer.from(queryString, 'utf-8')).digest('hex');

/** vnp_TxnRef: unique, alphanumeric -> the order code without dashes. */
export const vnpTxnRef = (orderCode) => orderCode.replace(/[^A-Za-z0-9]/g, '');

/**
 * Build the VNPay sandbox payment URL for an order.
 * The reservation window doubles as the payment window (vnp_ExpireDate).
 */
export const createVnpayUrl = (order, { ipAddress = '127.0.0.1' } = {}) => {
  const publicUrl = process.env.PUBLIC_URL || 'http://localhost:4005';
  const txnRef = vnpTxnRef(order.order_code);

  const params = {
    vnp_Version: '2.1.0',
    vnp_Command: 'pay',
    vnp_TmnCode: process.env.VNPAY_TMN_CODE,
    vnp_Amount: String(Math.round(order.total_amount) * 100), // VNPay wants amount x 100
    vnp_CreateDate: formatVnpDate(new Date()),
    vnp_CurrCode: 'VND',
    vnp_IpAddr: ipAddress,
    vnp_Locale: 'vn',
    vnp_OrderInfo: `Thanh toan don hang ${order.order_code}`,
    vnp_OrderType: 'other',
    vnp_ReturnUrl: `${publicUrl}/api/orders/payments/vnpay/return`,
    vnp_TxnRef: txnRef,
  };
  if (order.reservation_expires_at) {
    params.vnp_ExpireDate = formatVnpDate(new Date(order.reservation_expires_at));
  }

  const queryString = buildSignedQuery(params);
  const base = process.env.VNPAY_URL || 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html';
  return { sessionId: txnRef, url: `${base}?${queryString}&vnp_SecureHash=${sign(queryString)}` };
};

/**
 * Verify the signature of a VNPay return / IPN query string.
 * @returns {{ valid: boolean, txnRef?: string, amount?: number, success?: boolean }}
 */
export const verifyVnpayQuery = (queryParams) => {
  const { vnp_SecureHash, vnp_SecureHashType, ...rest } = queryParams;
  if (!vnp_SecureHash) return { valid: false };

  const expected = sign(buildSignedQuery(rest));
  const a = Buffer.from(String(vnp_SecureHash).toLowerCase());
  const b = Buffer.from(expected.toLowerCase());
  if (a.length !== b.length || !timingSafeEqual(a, b)) return { valid: false };

  return {
    valid: true,
    txnRef: rest.vnp_TxnRef,
    amount: Number(rest.vnp_Amount) / 100,
    success: rest.vnp_ResponseCode === '00' && rest.vnp_TransactionStatus === '00',
  };
};
