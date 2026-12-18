# QR payment

Checkout accepts one method, `qr`. The payment service creates a random URL for each order. Anyone holding that URL can review the payment and confirm or cancel it while the order is open. The service stores no card details and submits no payments to a financial institution.

## Configuration

Set the following in the service-specific environment files. Generate one key using `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` and use the same value in both services. Never send the key to the browser.

| Variable | Service | Value |
|---|---|---|
| `PAYMENT_INTERNAL_API_KEY` | Both | Shared secret |
| `PAYMENT_SERVICE_URL` | Order | `http://127.0.0.1:4009` |
| `ORDER_SERVICE_URL` | Payment | `http://127.0.0.1:4005` |
| `PAYMENT_PUBLIC_URL` | Payment | HTTPS origin reachable from the phone |
| `QR_PORT` | Payment | Optional port for the public page only, e.g. `4019` |
| `RESERVATION_TTL_SECONDS` | Order | Defaults to `900` |

Run `npm run order:init-db` before starting the services. This updates the default method and buyer name column, migrates existing QR sessions and preserves historical orders. Old non-QR methods cannot be selected or used to pay. Cancel any outstanding non-QR orders and place new orders to obtain QR codes.

The [README](README.md#run-checkout-locally) lists the required services. Check [payment health](http://localhost:4009/api/payments/health) and [checkout configuration](http://localhost:4005/api/orders/config). The latter should report `payment_methods: ["qr"]`.

## Access from a phone

1. Set `QR_PORT=4019` in `services/payment-service/.env`. The extra listener binds to `127.0.0.1` and exposes only the QR page.
2. Forward a public HTTPS address to this listener. For a temporary address, run `cloudflared tunnel --url http://127.0.0.1:4019` and keep the process running. Do not forward the internal service ports.
3. Set `PAYMENT_PUBLIC_URL` to the HTTPS origin, restart payment-service and create a new order. The phone can now use Wi-Fi or cellular data. When the temporary address changes, update the variable and create a fresh order.
4. With a deployed gateway, set `PAYMENT_PUBLIC_URL` to the gateway origin and forward `/amazon-clone/checkout/payment/*` to payment-service. No extra tunnel is required.

Treat the QR link like a private invitation. It includes an unpredictable token and expires with the reservation. The page omits the shipping address, phone number, email and access token. Avoid logging full URLs or sharing screenshots of active codes.

## Order state

The storefront receives a PNG QR code in `payment_qr` for the authenticated buyer's active order. Order history and completed orders contain neither the code nor a raw payment URL. The customer scans the image with a phone camera to open the payment page. The server cannot distinguish a scan from opening a previously decoded URL.

The buyer name comes from the signed access token. Product names and prices come from the server's order snapshot. The phone sends only an outcome. The order service locks the row, checks the session, amount, currency, current state and deadline, then updates stock and vouchers. The desktop polls the authenticated order endpoint every three seconds while waiting.

| Action | Order state | Inventory |
|---|---|---|
| Scan or refresh | `AWAITING_PAYMENT` | Remains reserved |
| Confirm payment | `PAID` | Committed once |
| Cancel payment | `CANCELLED` | Released |
| Reservation expires | `EXPIRED` | Released |

Confirmation records intent only. No money moves. Refund references are internal adjustments. Before using this flow to fulfill purchases for real money, require independent verification of settlement.

## API and checks

| Endpoint | Access |
|---|---|
| `GET /api/orders/config` | Public checkout configuration |
| `POST /api/orders/checkout` | Buyer token and `Idempotency-Key` |
| `GET /api/orders/:orderId` | Order owner |
| `GET /amazon-clone/checkout/payment/:sessionId` | Active link, read only |
| `POST /amazon-clone/checkout/payment/:sessionId` | Active link, form field `outcome=success` or `outcome=cancelled` |
| `GET /internal/payments/config`, `POST /internal/payments/sessions`, `POST /internal/payments/refunds` | Payment service, shared key |
| `GET /internal/payments/sessions/qr/:sessionId`, `POST /internal/payments/results` | Order service, shared key |

Run `npm run payment:test` with Node.js 24. To check the full flow, create separate orders for confirmation and cancellation. Reload each link and verify that stock changes once. After expiry, the link should return HTTP 410 and hide the order details.
