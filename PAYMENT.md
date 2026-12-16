# Payments

Payments run in **`services/payment-service` on port 4009**, independently from `order-service` on port 4005. It owns Stripe/VNPay integration, signature verification, session creation, mock payments and refunds. Card details are entered on the provider's hosted page.

The payment service is stateless: it has no access to the order database. Order totals, provider session references, receipt/review flags and stock reservations remain durable in the order service. The two services communicate over authenticated HTTP using `X-Payment-Internal-Key`. No service imports another service's runtime code.

```text
Frontend -> order-service -> payment-service -> Stripe / VNPay
                ^                  |
                |                  v
         internal result <- verified provider callback
                |
         inventory commit/release
```

## Setup

1. Install dependencies with `npm run install:all`. For an existing installation, add the new service with `npm --prefix services/payment-service ci`.
2. Copy `services/payment-service/.env.example` to `services/payment-service/.env`. Configure auth, inventory and order using their existing examples. The JWT access secret must match across those services.
3. Run `npm run order:init-db`. This is required for existing databases too: the migration adds `payment_received_at` and `payment_review_required` without removing existing orders.
4. Generate a shared secret with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Set **the same** `PAYMENT_INTERNAL_API_KEY` in order-service and payment-service. Never put it in frontend environment variables. Payment-service refuses to start without it; internal endpoints fail closed if it is missing or incorrect.
5. Set `PAYMENT_SERVICE_URL=http://localhost:4009` in order-service and `ORDER_SERVICE_URL=http://localhost:4005` in payment-service. Use private service URLs when deploying them on separate hosts, with HTTPS across untrusted networks.
6. In separate terminals run `npm run payment:dev` and `npm run order:dev`, alongside the services/frontend described in `instructions.md`. Payment-service needs no database migration of its own.

The root `npm start` gateway includes `payment` by default and routes `/api/payments/*` to port 4009. If using `GATEWAY_SERVICES`, add `payment` to the Commerce list. Internal payment routes are not exposed by the gateway. Set `PAYMENT_PUBLIC_URL` to the externally reachable payment-service or Commerce gateway origin.

### Moving from the embedded payment implementation

- Move `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `VNPAY_TMN_CODE`, `VNPAY_HASH_SECRET` and `VNPAY_URL` from order-service's environment to payment-service's environment.
- Replace the old payment `PUBLIC_URL` setting with `PAYMENT_PUBLIC_URL` on payment-service.
- Re-register provider callbacks at the new URLs below. The old `/api/orders/webhooks/stripe` and `/api/orders/payments/vnpay/*` routes have been removed. Existing order/session records remain usable by the new service; for in-flight VNPay sessions with an old browser return URL, customers can still open the order detail page while the reconfigured IPN updates payment state.
- Deploy order-service and payment-service together. Checkout now depends on payment-service being reachable.
- Frontend URLs and the customer-facing `/api/orders/config`, `/checkout` and `/:orderId/pay` endpoints remain unchanged. The order service validates ownership before delegating mock payment.

The frontend obtains enabled methods from `GET /api/orders/config`. Stripe is offered only when both its API key and webhook secret are configured. VNPay requires its merchant code and signing secret. Mock payments are disabled in production, regardless of `ENABLE_DEMO_ENDPOINTS`. If no methods are configured, checkout displays an unavailable message and disables order submission.

### Stripe

In `services/payment-service/.env` set:

```dotenv
STRIPE_SECRET_KEY=sk_test_replace_me
STRIPE_WEBHOOK_SECRET=whsec_replace_me
CLIENT_URL=http://localhost:3000
```

For local testing, run:

```sh
stripe listen --events checkout.session.completed,checkout.session.async_payment_succeeded,checkout.session.async_payment_failed,checkout.session.expired --forward-to localhost:4009/api/payments/webhooks/stripe
```

Copy the listener's signing secret into `STRIPE_WEBHOOK_SECRET` and restart payment-service. For deployment, register the public HTTPS endpoint `/api/payments/webhooks/stripe` with the same events, using **snapshot** payloads. Use that endpoint's secret rather than the CLI secret.

Sessions use the persisted VND order total and a stable provider idempotency key. Stripe Checkout is restricted to cards. The server verifies the raw-body signature and timestamp, then matches the session ID, provider, amount and currency against the locked order before changing state.

See [Stripe webhook setup](https://docs.stripe.com/webhooks) and [Checkout Session API](https://docs.stripe.com/api/checkout/sessions/create).

### VNPay

```dotenv
VNPAY_TMN_CODE=replace_me
VNPAY_HASH_SECRET=replace_me
VNPAY_URL=https://sandbox.vnpayment.vn/paymentv2/vpcpay.html
PAYMENT_PUBLIC_URL=https://your-public-payment-service.example
CLIENT_URL=http://localhost:3000
```

Register `PAYMENT_PUBLIC_URL/api/payments/vnpay/ipn` with VNPay. The provider must be able to reach it; localhost alone is insufficient. The payment URL automatically includes `/api/payments/vnpay/return` and the reservation expiry. Amounts are sent as VND multiplied by 100.

Only a verified IPN changes the order. The browser return verifies its parameters and redirects to the order page, which polls the authenticated order API. IPN responds with `00` after processing, `02` on replay, `04` for an amount mismatch, `97` for invalid parameters/signature, and `99` when processing needs retrying.

See [VNPay integration documentation](https://sandbox.vnpayment.vn/apis/docs/thanh-toan-pay/pay.html).

## Behavior and recovery

- Checkout requires an explicit available `payment_method` and the existing `Idempotency-Key` header. Prices and totals come from inventory and server-side voucher calculation.
- The order detail page offers the provider payment link until the stock reservation expires. It displays confirmation only from stored payment state, never from a `?payment=success` URL.
- A verified success commits stock and confirms packages. Repeated callbacks, including after fulfillment, do not commit stock twice. A verified failure releases stock and vouchers.
- Database or inventory outages cause callback retries. A callback racing session persistence also requests a retry.
- Order-service outages make Stripe callbacks return `503` and VNPay IPNs return `99`, allowing provider retries. Payment-service outages make checkout/config return `503`; uncertain refund results stay `REFUND_PENDING` for reconciliation.
- Refund requests use a stable key based on the sub-order cancellation or return ID. Payment-service passes it to Stripe to prevent duplicate refunds during retries. VNPay refunds still require manual settlement.
- A successful payment after cancellation/expiry, or after inventory has released the reservation, records receipt and sets `payment_review_required = TRUE`. It does not revive the order. The customer sees a refund-review notice.
- **Late-payment refunds require operator reconciliation.** This feature records them durably but does not automatically refund them. The existing sub-order/return refund flow is separate. Stripe sessions can remain open after the shorter stock reservation; an old provider link can therefore produce a late payment.

Operators can list outstanding late payments with:

```sql
SELECT id, order_code, payment_method, payment_session_id,
       total_amount, currency, payment_received_at
FROM orders
WHERE payment_review_required = TRUE
ORDER BY payment_received_at;
```

Check the payment in the provider dashboard, issue any required refund there, and clear the review flag only after recording the resolution in your operational audit trail.

## Verification

On **Node.js 24**, run:

```sh
npm run payment:test
```

The combined command uses Node's experimental module mocks and runs without test subprocesses. Tests open local HTTP listeners for the two-service contract and mock infrastructure/provider operations; they never charge money or contact real payment providers. Coverage includes signatures, tampering, provider/session/amount/currency binding, internal authentication, production mock restrictions, IPN versus browser return, replay, inventory failures, expiry, refund idempotency and service outages.

Before deployment, exercise a complete sandbox purchase with each configured provider, a declined/cancelled payment, repeated callbacks and a payment after reservation expiry against your configured database and inventory service. Automated tests do not replace this integration check.

## API boundary

| Service | Endpoint | Access |
|---|---|---|
| Payment | `GET /health`, `GET /api/payments/health` | Public liveness |
| Payment | `POST /api/payments/webhooks/stripe` | Stripe signature |
| Payment | `GET /api/payments/vnpay/ipn`, `GET /api/payments/vnpay/return` | VNPay signature |
| Payment | `GET /internal/payments/config` | Shared secret |
| Payment | `POST /internal/payments/sessions` | Shared secret; trusted order snapshot |
| Payment | `POST /internal/payments/mock` | Shared secret; development only |
| Payment | `POST /internal/payments/refunds` | Shared secret; stable idempotency key |
| Order | `GET /internal/payments/sessions/:method/:sessionId` | Shared secret; minimal payment lookup |
| Order | `POST /internal/payments/results` | Shared secret; order validates payment under a row lock |
