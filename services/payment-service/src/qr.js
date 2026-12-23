import { Router, urlencoded } from 'express';

export const QR_SESSION = /^qr_[A-Za-z0-9_-]{32}$/;

const messages = {
  AWAITING_PAYMENT: 'Review your payment',
  PAID: 'Payment confirmed',
  PAYMENT_FAILED: 'Payment declined',
  EXPIRED: 'Payment link expired',
  CANCELLED: 'Payment cancelled',
};

const money = value => Number(value).toLocaleString('en-US') + ' VND';
const escapeText = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

function page(order) {
  const active = order.status === 'AWAITING_PAYMENT';
  const amount = money(order.total_amount);
  const lines = (order.items || []).map(item => `<li>
    <div><b>${escapeText(item.title)}</b>${item.variant ? '<br>' + escapeText(item.variant) : ''}
    <br>Quantity ${Number(item.quantity)}</div><b>${money(item.line_total)}</b>
  </li>`).join('');
  const code = String(order.order_code).replace(/[^A-Za-z0-9-]/g, '');
  const heading = messages[order.status] || 'Payment closed';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${heading} · Amazon Clone Checkout</title>
<style>
*{box-sizing:border-box}
body{margin:0;background:#f0f5fb;color:#122f50;font:16px/1.5 system-ui,sans-serif}
main{width:min(100% - 32px,460px);margin:4vh auto}
header,dl div,li{display:flex;align-items:center;justify-content:space-between;gap:10px}
header{margin:0 4px 18px;font-weight:800;font-size:21px;color:#00559d}
section{background:white;border-radius:22px;box-shadow:0 12px 40px #183b6a12;padding:28px 22px}
h1{font-size:21px;margin:0;text-align:center}
strong{display:block;font-size:32px;color:#0061ad;text-align:center;margin:6px 0 20px}
dl,ul{font-size:14px;border-top:1px dashed #c2d4e6;padding:12px 0 0;margin:12px 0}
li,dl div{padding:4px 0}
li div{color:#516780;overflow-wrap:anywhere}
li b{color:#122f50}li>b,dt{flex-shrink:0}
dt,p{color:#516780}dd{margin:0;font-weight:600;overflow-wrap:anywhere;text-align:right}
p{text-align:center;font-size:14px}
button{display:block;border:0;width:100%;padding:15px;border-radius:12px;font:inherit;font-weight:650;cursor:pointer;background:#005bb4;color:#fff;margin-top:22px}
button+button{background:#f0f5fb;color:#234667;margin-top:10px}
</style>
</head>
<body><main><header>Amazon Clone Checkout</header>
<section>
<h1>${heading}</h1><strong>${amount}</strong>
<dl>
<div><dt>Buyer</dt><dd>${escapeText(order.buyer_name || 'Customer')}</dd></div>
<div><dt>Order number</dt><dd>${code}</dd></div>
</dl>
<ul>${lines}</ul>
<dl>
<div><dt>Shipping</dt><dd>${money(order.shipping_fee || 0)}</dd></div>
${Number(order.discount_amount) > 0 ? `<div><dt>Discount</dt><dd>−${money(order.discount_amount)}</dd></div>` : ''}
</dl>
<p>Confirmation updates the order only. No funds are transferred.</p>
${active ? `<form method="post">
<button name="outcome" value="success">Confirm payment</button>
<button name="outcome" value="cancelled">Cancel payment</button>
${order.demo_enabled ? '<button name="outcome" value="expired">Forward 15m</button>' : ''}
</form>` : '<p>You can close this page and return to your order.</p>'}
</section></main></body></html>`;
}

export function createQrRouter(orders) {
  const router = Router();
  router.use((req, res, next) => {
    res.set({
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
      'X-Robots-Tag': 'noindex, nofollow',
    });
    next();
  });

  async function handle(req, res) {
    const { sessionId } = req.params;
    if (!QR_SESSION.test(sessionId)) return res.sendStatus(404);
    try {
      const order = await orders.findOrder('qr', sessionId);
      if (!order) return res.status(404).send('Payment not found.');
      if (!(Date.parse(order.reservation_expires_at) > Date.now())) {
        return res.status(410).send('This payment link has expired. Check the order page for its current status.');
      }
      if (order.status !== 'AWAITING_PAYMENT') return res.send(page(order));
      if (req.method !== 'POST') return res.send(page(order));

      const outcome = req.body?.outcome;
      const demoExpire = outcome === 'expired' && order.demo_enabled;
      if (!demoExpire && !['success', 'cancelled'].includes(outcome)) return res.sendStatus(400);
      const result = await orders.handlePaymentResult({
        orderId: order.id, outcome,
        payment: { method: 'qr', sessionId, amount: Number(order.total_amount), currency: order.currency },
      });
      if (result.statusCode !== 200 && result.body.code !== 'QR_SESSION_CLOSED' &&
          !(demoExpire && result.body.code === 'NOT_AWAITING_PAYMENT')) {
        return res.status(503).send('Could not process the payment. Please try again.');
      }
      // Reload the persisted status without replaying the form or sharing buyer data.
      return res.redirect(303, req.baseUrl + '/' + sessionId);
    } catch {
      return res.status(503).send('Order service unavailable. Please try again.');
    }
  }
  router.get('/:sessionId', handle);
  router.post('/:sessionId', urlencoded({ extended: false, limit: '1kb' }), handle);
  return router;
}
