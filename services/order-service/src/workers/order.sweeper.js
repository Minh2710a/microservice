import { findDueOrderIds, expireOrder, cancelStalePendingOrders } from '../services/order.saga.js';

const SWEEP_INTERVAL_MS = Number(process.env.ORDER_SWEEP_INTERVAL_MS) || 15000;

let running = false;

/**
 * Expires orders that are still AWAITING_PAYMENT after their reservation window
 * (stock returned through inventory-service, order + sub-orders -> EXPIRED) and closes
 * orders a crashed saga left in PENDING.
 *
 * This is the safety net that works without RabbitMQ; with RabbitMQ the
 * `inventory.reservation.expired` event usually gets there first (both are idempotent).
 */
const sweep = async () => {
  if (running) return;
  running = true;

  try {
    const dueIds = await findDueOrderIds();
    for (const orderId of dueIds) {
      try {
        if (await expireOrder(orderId, { requireDue: true })) {
          console.log(`[Order Sweeper] Order ${orderId} expired -> stock released.`);
        }
      } catch (error) {
        console.warn(`[Order Sweeper] Could not expire ${orderId}: ${error.message}`);
      }
    }

    const closed = await cancelStalePendingOrders();
    if (closed > 0) console.log(`[Order Sweeper] Closed ${closed} stale PENDING order(s).`);
  } catch (error) {
    console.warn(`[Order Sweeper] Sweep skipped: ${error.message}`);
  } finally {
    running = false;
  }
};

export const startOrderSweeper = () => {
  console.log(`[Order Sweeper] started (every ${SWEEP_INTERVAL_MS}ms)`);
  const timer = setInterval(sweep, SWEEP_INTERVAL_MS);
  timer.unref?.();
  return timer;
};
