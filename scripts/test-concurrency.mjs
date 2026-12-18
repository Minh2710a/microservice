import crypto from 'node:crypto';

/**
 * CLI Concurrency & Resilience Test Suite (replaces browser Demo Lab):
 *   1. Idempotency-Key: 5 simultaneous checkouts with the same UUID -> exactly 1 order.
 *   2. Flash Sale: stock = 1, 50 concurrent buyers -> exactly 1 wins (201), 49 sold out (409), stock === 0.
 *   3. Flash Coupon: FLASH50 remaining = 1, 20 concurrent buyers -> exactly 1 wins (201), 19 exhausted (409).
 *
 * Usage:
 *   npm run test:concurrency -- --email admin@amazon.test --password "Admin@123456"
 */

const AUTH_URL = process.env.AUTH_URL || 'http://localhost:4001';
const INVENTORY_URL = process.env.INVENTORY_URL || 'http://localhost:4008';
const ORDER_URL = process.env.ORDER_URL || 'http://localhost:4005';

const getArg = (name) => {
  const idx = process.argv.indexOf(`--${name}`);
  return idx !== -1 ? process.argv[idx + 1] : undefined;
};

const email = getArg('email') || process.env.TEST_EMAIL || 'admin@amazon.test';
const password = getArg('password') || process.env.TEST_PASSWORD || 'Admin@123456';
const buyersArg = getArg('buyers') || process.env.TEST_BUYERS || '';
const cleanupMode = process.argv.includes('--cleanup');

const SAMPLE_ADDRESS = {
  recipient_name: 'Concurrency Test Runner',
  phone: '0901234567',
  address_line: '123 Nguyen Hue',
  ward: 'Ben Nghe',
  district: 'District 1',
  city: 'Ho Chi Minh City',
  postal_code: '700000',
  country: 'VN',
};

async function jsonFetch(url, opts = {}) {
  const res = await fetch(url, opts);
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  return { status: res.status, headers: res.headers, data };
}

function summarizeResponses(responses) {
  const statuses = new Map();
  const codes = new Map();
  for (const r of responses) {
    statuses.set(r.status, (statuses.get(r.status) || 0) + 1);
    const code = r.data?.code || (r.status >= 400 ? r.data?.message?.slice(0, 40) || 'NO_BODY' : null);
    if (code) codes.set(code, (codes.get(code) || 0) + 1);
  }
  const statusStr = [...statuses.entries()].map(([k, v]) => `${k}=${v}`).join(', ');
  const codeStr = [...codes.entries()].map(([k, v]) => `${k}=${v}`).join(', ');
  return `statuses=[${statusStr}]${codeStr ? `, codes=[${codeStr}]` : ''}`;
}

async function signInAccount(accEmail, accPassword) {
  const auth = await jsonFetch(`${AUTH_URL}/api/auth/signin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: accEmail, password: accPassword }),
  });
  if (auth.status !== 200 || !auth.data?.accessToken) {
    return { ok: false, email: accEmail, status: auth.status, data: auth.data };
  }
  return {
    ok: true,
    email: accEmail,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${auth.data.accessToken}`,
    },
  };
}

async function finalizeWinningOrders(entries) {
  for (const { order, buyer } of entries) {
    if (!order?.id) continue;
    if (cleanupMode) {
      await jsonFetch(`${ORDER_URL}/api/orders/${order.id}/cancel`, { method: 'POST', headers: buyer.headers });
    } else {
      console.log(`    winner kept in AWAITING_PAYMENT (Pending): ${order.order_code} [buyer: ${buyer.email}]`);
    }
  }
}

async function run() {
  console.log(`\n=== Amazon Clone CLI Concurrency Test Suite ===`);
  console.log(`Signing in as ${email} ...`);

  const primary = await signInAccount(email, password);
  if (!primary.ok) {
    console.error('Sign-in failed:', primary.status, primary.data);
    console.error('Tip: Pass valid credentials via: npm run test:concurrency -- --email <email> --password "<pass>"');
    process.exit(1);
  }

  const authHeaders = primary.headers;
  const buyers = [primary];

  // Optional multi-buyer demo mode: --buyers "buyer1@test.com:pass1,buyer2@test.com:pass2"
  if (buyersArg.trim()) {
    const pairs = buyersArg
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    for (const pair of pairs) {
      const sep = pair.indexOf(':');
      if (sep === -1) continue;
      const bEmail = pair.slice(0, sep).trim();
      const bPass = pair.slice(sep + 1);
      if (!bEmail || bEmail === primary.email) continue;
      const signed = await signInAccount(bEmail, bPass);
      if (signed.ok) {
        buyers.push(signed);
        console.log(`Signed in additional buyer: ${bEmail}`);
      } else {
        console.warn(`Warning: could not sign in buyer ${bEmail} (HTTP ${signed.status})`);
      }
    }
  }

  const skuRes = await jsonFetch(`${INVENTORY_URL}/api/inventory/skus`);
  const skus = skuRes.data?.skus || [];
  const flashSku = skus.find((s) => s.is_flash_sale);
  const normalSku = skus.find((s) => !s.is_flash_sale && s.available_stock >= 25 && s.unit_price >= 100000) || skus.find((s) => !s.is_flash_sale && s.available_stock >= 5);

  if (!flashSku || !normalSku) {
    console.error(`Missing seeded SKUs from ${INVENTORY_URL}/api/inventory/skus (HTTP ${skuRes.status}, total SKUs=${skus.length}, flashSku=${Boolean(flashSku)}, normalSku=${Boolean(normalSku)}).`);
    console.error('Run: npm run inventory:init-db && npm run inventory:sync-redis');
    process.exit(1);
  }

  let failed = 0;

  // -------------------------------------------------------------------------
  // TEST 1: Idempotency-Key (5 simultaneous clicks -> 1 order)
  // -------------------------------------------------------------------------
  {
    const idemKey = crypto.randomUUID();
    const body = JSON.stringify({
      items: [{ sku_id: normalSku.sku_id, quantity: 1 }],
      voucher_codes: [],
      payment_method: 'mock',
      shipping_address: SAMPLE_ADDRESS,
    });
    const responses = await Promise.all(
      Array.from({ length: 5 }, () =>
        jsonFetch(`${ORDER_URL}/api/orders/checkout`, {
          method: 'POST',
          headers: { ...authHeaders, 'Idempotency-Key': idemKey },
          body,
        })
      )
    );
    const uniqueOrders = [...new Map(responses.map((r) => r.data?.order).filter(Boolean).map((o) => [o.id, o])).values()];
    const orderIds = new Set(uniqueOrders.map((o) => o.id));
    const created = responses.filter((r) => r.status === 201).length;
    const replayed = responses.filter((r) => r.headers.get('x-idempotency-replayed') === 'true').length;
    const inProgress = responses.filter((r) => r.data?.code === 'IDEMPOTENCY_IN_PROGRESS').length;
    const pass = orderIds.size === 1 && created >= 1;
    if (!pass) failed++;
    console.log(`\n[1] Idempotency-Key (5 concurrent requests, same key): ${pass ? 'PASS' : 'FAIL'}`);
    console.log(`    created(201)=${created}, replayed=${replayed}, inProgress(409)=${inProgress}, distinctOrders=${orderIds.size}`);

    await finalizeWinningOrders(uniqueOrders.map((order) => ({ order, buyer: primary })));
  }

  // -------------------------------------------------------------------------
  // TEST 2: Flash Sale Overselling Prevention (stock = 1, 20 concurrent buyers)
  // -------------------------------------------------------------------------
  {
    const resetRes = await jsonFetch(`${INVENTORY_URL}/api/inventory/demo/flash-sale-reset`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ sku_id: flashSku.sku_id, stock: 1 }),
    });
    if (resetRes.status !== 200) {
      console.warn(`\n[2] Warning: flash-sale-reset returned HTTP ${resetRes.status}:`, resetRes.data);
    }

    const body = JSON.stringify({
      items: [{ sku_id: flashSku.sku_id, quantity: 1 }],
      voucher_codes: [],
      payment_method: 'mock',
      shipping_address: SAMPLE_ADDRESS,
    });

    const started = performance.now();
    const responses = await Promise.all(
      Array.from({ length: 20 }, (_, idx) => {
        const buyer = buyers[idx % buyers.length];
        return jsonFetch(`${ORDER_URL}/api/orders/checkout`, {
          method: 'POST',
          headers: { ...buyer.headers, 'Idempotency-Key': crypto.randomUUID() },
          body,
        }).then((res) => ({ ...res, buyer }));
      })
    );
    const elapsed = Math.round(performance.now() - started);
    const winners = responses.filter((r) => r.status === 201);
    const soldOut = responses.filter((r) => r.data?.code === 'OUT_OF_STOCK').length;
    const after = await jsonFetch(`${INVENTORY_URL}/api/inventory/skus/${flashSku.sku_id}`);
    const stockAfter = after.data?.sku?.available_stock;
    const pass = winners.length === 1 && soldOut === 19 && stockAfter === 0;
    if (!pass) failed++;
    console.log(`\n[2] Flash Sale (stock=1, 20 concurrent buyers across ${buyers.length} account(s), ${elapsed}ms): ${pass ? 'PASS' : 'FAIL'}`);
    console.log(`    winners(201)=${winners.length}, soldOut(409)=${soldOut}, stockAfter=${stockAfter}`);
    if (!pass) console.log(`    breakdown: ${summarizeResponses(responses)}`);

    await finalizeWinningOrders(winners.map((w) => ({ order: w.data?.order, buyer: w.buyer })));
  }

  // -------------------------------------------------------------------------
  // TEST 3: Flash Coupon (FLASH50 remaining = 1, 20 concurrent buyers)
  // -------------------------------------------------------------------------
  {
    const resetRes = await jsonFetch(`${ORDER_URL}/api/orders/vouchers/demo/reset`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ code: 'FLASH50', remaining: 1 }),
    });
    if (resetRes.status !== 200) {
      console.warn(`\n[3] Warning: vouchers/demo/reset returned HTTP ${resetRes.status}:`, resetRes.data);
    }

    const body = JSON.stringify({
      items: [{ sku_id: normalSku.sku_id, quantity: 1 }],
      voucher_codes: ['FLASH50'],
      payment_method: 'mock',
      shipping_address: SAMPLE_ADDRESS,
    });

    const started = performance.now();
    const responses = await Promise.all(
      Array.from({ length: 20 }, (_, idx) => {
        const buyer = buyers[idx % buyers.length];
        return jsonFetch(`${ORDER_URL}/api/orders/checkout`, {
          method: 'POST',
          headers: { ...buyer.headers, 'Idempotency-Key': crypto.randomUUID() },
          body,
        }).then((res) => ({ ...res, buyer }));
      })
    );
    const elapsed = Math.round(performance.now() - started);
    const winners = responses.filter((r) => r.status === 201);
    const exhausted = responses.filter((r) => r.data?.code === 'VOUCHER_EXHAUSTED').length;
    const pass = winners.length === 1 && exhausted === 19;
    if (!pass) failed++;
    console.log(`\n[3] Flash Coupon FLASH50 (remaining=1, 20 concurrent buyers across ${buyers.length} account(s), ${elapsed}ms): ${pass ? 'PASS' : 'FAIL'}`);
    console.log(`    winners(201)=${winners.length}, exhausted(409)=${exhausted}`);
    if (!pass) console.log(`    breakdown: ${summarizeResponses(responses)}`);

    await finalizeWinningOrders(winners.map((w) => ({ order: w.data?.order, buyer: w.buyer })));
  }

  console.log(`\n=== Result: ${failed === 0 ? 'ALL 3 TESTS PASSED' : `${failed} TEST(S) FAILED`} ===\n`);
  process.exit(failed === 0 ? 0 : 1);
}

run().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
