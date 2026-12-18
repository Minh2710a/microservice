import 'dotenv/config';
import { createApp } from './app.js';

if (!process.env.PAYMENT_INTERNAL_API_KEY) {
  throw new Error('Set PAYMENT_INTERNAL_API_KEY to the same shared secret in payment-service and order-service.');
}
const port = Number(process.env.PORT) || 4009;
createApp().listen(port, () => console.log(`[payment-service] listening on port ${port}`));

// Point the public HTTPS tunnel at this restricted listener, never at the internal API.
if (process.env.QR_PORT) {
  createApp({ publicOnly: true }).listen(Number(process.env.QR_PORT), '127.0.0.1');
}
