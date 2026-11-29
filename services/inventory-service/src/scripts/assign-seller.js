import { pool } from '../config/db.js';

/**
 * Give the demo shop's products (and its existing orders) to a REAL seller account.
 *
 *   npm run inventory:assign-seller -- --email seller@example.com --shop "Apple Flagship Store"
 *
 * The seed data uses fixed demo seller ids. This script re-points everything of one demo shop
 * (matched by seller_name) to the real user id, so the Seller Central of that account shows the
 * products, stock and orders. Needs the same NeonDB as auth-service (reads the `users` table).
 */
const getArg = (name) => {
  const index = process.argv.indexOf(`--${name}`);
  return index !== -1 ? process.argv[index + 1] : undefined;
};

const email = (getArg('email') || '').trim().toLowerCase();
const shop = (getArg('shop') || '').trim();

const run = async () => {
  if (!email || !shop) {
    console.error('Usage: npm run inventory:assign-seller -- --email <seller email> --shop "<shop name>"');
    process.exit(1);
  }

  const client = await pool.connect();
  try {
    const users = await client.query('SELECT id, role FROM users WHERE email = $1', [email]);
    if (users.rowCount === 0) throw new Error(`No user with email ${email} (run auth-service init-db / sign up first).`);
    const user = users.rows[0];
    if (user.role !== 'seller') {
      throw new Error(`${email} has role "${user.role}". Approve its seller application (or use an admin) first.`);
    }

    const shops = await client.query('SELECT DISTINCT seller_id, seller_name FROM inventory WHERE lower(seller_name) = lower($1)', [shop]);
    if (shops.rowCount === 0) {
      const names = await client.query('SELECT DISTINCT seller_name FROM inventory ORDER BY seller_name');
      throw new Error(`No shop named "${shop}". Available: ${names.rows.map((r) => r.seller_name).join(', ') || '(none - run inventory:init-db)'}`);
    }
    const oldIds = shops.rows.map((r) => r.seller_id).filter((id) => id !== user.id);

    await client.query('BEGIN');
    const inventory = await client.query(
      'UPDATE inventory SET seller_id = $1, updated_at = NOW() WHERE lower(seller_name) = lower($2)',
      [user.id, shop]
    );

    let subOrders = 0;
    let items = 0;
    let vouchers = 0;
    const hasOrders = await client.query(`SELECT to_regclass('public.sub_orders') AS t, to_regclass('public.order_items') AS i, to_regclass('public.vouchers') AS v`);
    if (oldIds.length > 0 && hasOrders.rows[0].t && hasOrders.rows[0].i) {
      subOrders = (await client.query('UPDATE sub_orders SET seller_id = $1 WHERE seller_id = ANY($2::uuid[])', [user.id, oldIds])).rowCount;
      items = (await client.query('UPDATE order_items SET seller_id = $1 WHERE seller_id = ANY($2::uuid[])', [user.id, oldIds])).rowCount;
    }
    if (oldIds.length > 0 && hasOrders.rows[0].v) {
      vouchers = (await client.query('UPDATE vouchers SET seller_id = $1 WHERE seller_id = ANY($2::uuid[])', [user.id, oldIds])).rowCount;
    }
    await client.query('COMMIT');

    console.log(`[assign-seller] "${shop}" now belongs to ${email}: ${inventory.rowCount} SKUs, ${subOrders} sub-orders, ${items} order items, ${vouchers} vouchers.`);
    process.exitCode = 0;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[assign-seller] Failed:', error.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
};

run();
