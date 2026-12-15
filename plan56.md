# Kế Hoạch Triển Khai Chi Tiết: Phân Hệ 5 & Phân Hệ 6

> **Phạm vi tài liệu:** Thiết kế kỹ thuật toàn diện (Kiến trúc Microservices, Database Schema, Redis & Lua Scripts, gRPC Contracts, RabbitMQ Events, REST APIs, Frontend UI/UX và Kịch bản Kiểm thử) cho:
> - **Phân hệ 5:** Đặt hàng, Tồn kho & Thanh toán (`order-service` & `inventory-service` — NeonDB + Upstash Redis + RabbitMQ + gRPC).
> - **Phân hệ 6:** Đánh giá, Hỏi đáp (Q&A) & Seller Central Dashboard (`review-service` + mở rộng `order-service` & `inventory-service` — MongoDB Atlas + NeonDB + Upstash Redis + gRPC/RabbitMQ).

---

## 1. Tổng Quan Kiến Trúc & Quy Hoạch Services

### 1.1. Danh sách Microservices & Cổng (Ports)

| Service | Thư mục | HTTP Port | gRPC Port | Database / Storage chính | Vai trò |
| :--- | :--- | :---: | :---: | :--- | :--- |
| **frontend** | `frontend/` | `3000` | — | — | Giao diện Next.js (App Router) cho Customer, Seller, Admin |
| **auth-service** *(Đã có)* | `services/auth-service/` | `4001` | — | NeonDB + Upstash Redis | Xác thực JWT, Phiên đa thiết bị, Sổ địa chỉ, RBAC (`customer`, `seller`, `admin`) |
| **inventory-service** *(Mới)* | `services/inventory-service/` | `4004` | `50054` | NeonDB + Upstash Redis + RabbitMQ | Quản lý tồn kho SKU, Flash Sale Lua Script, Giữ hàng 15 phút (Stock Reservation), Cảnh báo sắp hết kho (Low Stock Alert), Seed SKU mẫu |
| **order-service** *(Mới)* | `services/order-service/` | `4005` | `50055` | NeonDB + Upstash Redis + RabbitMQ | Idempotency Key, Saga Orchestrator, Tách đơn theo Seller (Parent/Sub-Orders), Thanh toán (Mock + Stripe/VNPay), State Machine vận đơn, Thống kê doanh thu Seller |
| **review-service** *(Mới)* | `services/review-service/` | `4006` | — | MongoDB Atlas + Upstash Redis + RabbitMQ | Đánh giá sản phẩm, Xác thực "Verified Purchase", Điểm sao có trọng số, Biểu đồ phân bổ sao, Vote "Helpful" (Redis Set/HyperLogLog), Hỏi đáp (Q&A), Presigned URL ảnh review (R2) |

> [!NOTE]
> **Chế độ chạy độc lập (Standalone / Fallback Mode):**
> Để Phân hệ 5 & 6 có thể chạy, demo và kiểm thử độc lập ngay cả khi Phân hệ 2 (`catalog-service`) và Phân hệ 4 (`cart-service`) chưa hoàn thiện, `inventory-service` sẽ cung cấp bảng danh mục SKU mẫu (`sku_catalog_snapshots`) kèm script `npm run seed` tạo sẵn 6 sản phẩm từ 2-3 Seller khác nhau (bao gồm mặt hàng Flash Sale tồn kho thấp). Khi `catalog-service` sẵn sàng, hệ thống tự động đồng bộ qua gRPC/RabbitMQ mà không cần sửa cấu trúc bảng.

---

### 1.2. Sơ đồ Kiến trúc Tổng thể (System Architecture)

```mermaid
flowchart TB
    subgraph Client["Next.js Frontend (Port 3000)"]
        UI_Checkout["/checkout & Flash Sale Demo"]
        UI_Orders["/orders & /orders/[id]"]
        UI_Review["Product Reviews & Q&A Widget"]
        UI_Seller["/seller (Seller Central Dashboard)"]
    end

    subgraph Services["Backend Microservices"]
        Auth["auth-service (:4001)"]
        Order["order-service (:4005 / gRPC :50055)"]
        Inv["inventory-service (:4004 / gRPC :50054)"]
        Rev["review-service (:4006)"]
    end

    subgraph Data["Data & Messaging Layer"]
        Neon[("NeonDB PostgreSQL\n(Users, Orders, SubOrders,\nInventory, Reservations)")]
        Mongo[("MongoDB Atlas\n(Reviews, RatingStats,\nQ&A, VerifiedPurchases)")]
        Redis[("Upstash Redis\n(Lua Stock, Idempotency,\nZSET Expiry, Helpful Set)")]
        MQ[["RabbitMQ / CloudAMQP\n(Events + DLX 15m Timer)"]]
        Gateway["Payment Gateway\n(Mock / Stripe / VNPay)"]
    end

    UI_Checkout -->|REST + Idempotency-Key| Order
    UI_Orders -->|REST| Order
    UI_Review -->|REST| Rev
    UI_Seller -->|REST| Order
    UI_Seller -->|REST| Inv

    Order <-->|"gRPC: Reserve / Commit / Release"| Inv
    Rev -->|"gRPC: CheckVerifiedPurchase"| Order

    Order <--> MQ
    Inv <--> MQ
    Rev <--> MQ

    Order --> Gateway
    Gateway -->|Webhook / Callback| Order

    Order --> Neon
    Order --> Redis
    Inv --> Neon
    Inv --> Redis
    Rev --> Mongo
    Rev --> Redis
```

---

## 2. Thiết Kế Cơ Sở Dữ Liệu (Database Schema)

### 2.1. NeonDB PostgreSQL — `inventory-service`

```sql
-- 1. Bảng tồn kho chính (Hỗ trợ cả Optimistic Locking qua cột `version` và Pessimistic Locking)
CREATE TABLE IF NOT EXISTS inventory (
  sku_id VARCHAR(64) PRIMARY KEY,
  spu_id VARCHAR(64) NOT NULL,
  seller_id UUID NOT NULL,                       -- Liên kết tới users.id (role = 'seller')
  seller_name VARCHAR(150) NOT NULL,
  product_title VARCHAR(255) NOT NULL,           -- Snapshot để hiển thị độc lập & trên Seller Central
  variant_label VARCHAR(150),                    -- VD: "Titan Tự Nhiên - 256GB"
  thumbnail_url TEXT,
  unit_price NUMERIC(12, 2) NOT NULL CHECK (unit_price >= 0),
  available_stock INT NOT NULL DEFAULT 0 CHECK (available_stock >= 0),
  reserved_stock INT NOT NULL DEFAULT 0 CHECK (reserved_stock >= 0),
  low_stock_threshold INT NOT NULL DEFAULT 10 CHECK (low_stock_threshold >= 0),
  version INT NOT NULL DEFAULT 1,                -- Dùng cho Optimistic Locking
  is_flash_sale BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_inventory_seller ON inventory (seller_id);
CREATE INDEX IF NOT EXISTS idx_inventory_spu ON inventory (spu_id);
CREATE INDEX IF NOT EXISTS idx_inventory_low_stock ON inventory (seller_id, available_stock, low_stock_threshold);

-- 2. Bảng giữ hàng tạm thời 15 phút (Stock Reservations)
CREATE TABLE IF NOT EXISTS stock_reservations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL UNIQUE,                 -- 1 Parent Order tương ứng 1 phiên giữ hàng
  user_id UUID NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'RESERVED'
    CHECK (status IN ('RESERVED', 'COMMITTED', 'RELEASED', 'EXPIRED')),
  expires_at TIMESTAMPTZ NOT NULL,               -- NOW() + INTERVAL '15 minutes'
  released_reason VARCHAR(100),
  committed_at TIMESTAMPTZ,
  released_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reservations_expiry
  ON stock_reservations (expires_at) WHERE status = 'RESERVED';

-- 3. Chi tiết từng SKU trong phiên giữ hàng
CREATE TABLE IF NOT EXISTS stock_reservation_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reservation_id UUID NOT NULL REFERENCES stock_reservations(id) ON DELETE CASCADE,
  sku_id VARCHAR(64) NOT NULL REFERENCES inventory(sku_id),
  quantity INT NOT NULL CHECK (quantity > 0),
  unit_price NUMERIC(12, 2) NOT NULL,
  UNIQUE (reservation_id, sku_id)
);

-- 4. Sổ cái biến động tồn kho (Audit Ledger — truy vết mọi thay đổi kho)
CREATE TABLE IF NOT EXISTS inventory_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sku_id VARCHAR(64) NOT NULL REFERENCES inventory(sku_id),
  order_id UUID,
  change_type VARCHAR(30) NOT NULL
    CHECK (change_type IN ('RESERVE', 'COMMIT', 'RELEASE', 'EXPIRE', 'RESTOCK', 'ADJUST')),
  quantity_delta INT NOT NULL,
  available_after INT NOT NULL,
  reserved_after INT NOT NULL,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ledger_sku ON inventory_ledger (sku_id, created_at DESC);
```

---

### 2.2. NeonDB PostgreSQL — `order-service`

```sql
-- 1. Bảng Parent Orders (1 lần khách thanh toán = 1 Parent Order)
CREATE TABLE IF NOT EXISTS orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_code VARCHAR(32) UNIQUE NOT NULL,        -- VD: "AMZ-20261103-8F3A21"
  user_id UUID NOT NULL,
  idempotency_key VARCHAR(100) NOT NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'PENDING'
    CHECK (status IN (
      'PENDING',           -- Vừa khởi tạo Saga
      'AWAITING_PAYMENT',  -- Đã giữ kho 15p, đang chờ khách thanh toán
      'PAID',              -- Đã thu tiền & trừ kho thành công
      'PARTIALLY_SHIPPED', -- Một số Sub-Order đang giao / đã giao
      'COMPLETED',         -- Toàn bộ Sub-Order đã DELIVERED
      'PAYMENT_FAILED',    -- Thanh toán thất bại (đã mở khóa kho)
      'EXPIRED',           -- Quá 15 phút không thanh toán (đã mở khóa kho)
      'OUT_OF_STOCK',      -- Không đủ tồn kho ngay tại bước Reserve
      'CANCELLED'          -- Khách hoặc hệ thống hủy
    )),
  subtotal_amount NUMERIC(12, 2) NOT NULL CHECK (subtotal_amount >= 0),
  shipping_fee NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (shipping_fee >= 0),
  discount_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  total_amount NUMERIC(12, 2) NOT NULL CHECK (total_amount >= 0),
  currency VARCHAR(10) NOT NULL DEFAULT 'VND',
  payment_method VARCHAR(30) NOT NULL DEFAULT 'mock'
    CHECK (payment_method IN ('mock', 'stripe', 'vnpay', 'cod')),
  payment_session_id VARCHAR(255),
  payment_url TEXT,
  reservation_id UUID,
  reservation_expires_at TIMESTAMPTZ,
  shipping_address JSONB NOT NULL,               -- Snapshot địa chỉ nhận hàng tại thời điểm đặt
  paid_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  cancel_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_orders_user ON orders (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders (status, created_at DESC);

-- 2. Bảng Sub-Orders (Tách tự động theo từng Seller — 1 Parent Order -> N Sub-Orders)
CREATE TABLE IF NOT EXISTS sub_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sub_order_code VARCHAR(36) UNIQUE NOT NULL,    -- VD: "AMZ-20261103-8F3A21-S1"
  parent_order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  user_id UUID NOT NULL,
  seller_id UUID NOT NULL,
  seller_name VARCHAR(150) NOT NULL,
  status VARCHAR(25) NOT NULL DEFAULT 'PENDING'
    CHECK (status IN (
      'PENDING',           -- Chờ khách hoàn tất thanh toán ở Parent Order
      'CONFIRMED',         -- Đã thanh toán, chờ Seller xác nhận chuẩn bị hàng
      'PACKING',           -- Seller đang đóng gói
      'SHIPPING',          -- Đã bàn giao cho đơn vị vận chuyển
      'DELIVERED',         -- Giao thành công (Mở khóa quyền "Verified Purchase" Review)
      'CANCELLED',         -- Đã hủy
      'PAYMENT_FAILED',    -- Huỷ do Parent Order lỗi thanh toán
      'EXPIRED'            -- Huỷ do Parent Order hết hạn 15 phút
    )),
  subtotal_amount NUMERIC(12, 2) NOT NULL CHECK (subtotal_amount >= 0),
  shipping_fee NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (shipping_fee >= 0),
  total_amount NUMERIC(12, 2) NOT NULL CHECK (total_amount >= 0),
  tracking_number VARCHAR(100),
  carrier VARCHAR(100),
  confirmed_at TIMESTAMPTZ,
  packing_at TIMESTAMPTZ,
  shipping_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sub_orders_parent ON sub_orders (parent_order_id);
CREATE INDEX IF NOT EXISTS idx_sub_orders_seller ON sub_orders (seller_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sub_orders_user_delivered ON sub_orders (user_id, status);

-- 3. Bảng Order Items (Các dòng sản phẩm thuộc từng Sub-Order)
CREATE TABLE IF NOT EXISTS order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sub_order_id UUID NOT NULL REFERENCES sub_orders(id) ON DELETE CASCADE,
  parent_order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  spu_id VARCHAR(64) NOT NULL,
  sku_id VARCHAR(64) NOT NULL,
  seller_id UUID NOT NULL,
  product_title VARCHAR(255) NOT NULL,
  variant_label VARCHAR(150),
  thumbnail_url TEXT,
  unit_price NUMERIC(12, 2) NOT NULL CHECK (unit_price >= 0),
  quantity INT NOT NULL CHECK (quantity > 0),
  line_total NUMERIC(12, 2) NOT NULL CHECK (line_total >= 0)
);

CREATE INDEX IF NOT EXISTS idx_order_items_sub_order ON order_items (sub_order_id);
CREATE INDEX IF NOT EXISTS idx_order_items_spu_sku ON order_items (spu_id, sku_id);

-- 4. Lịch sử chuyển trạng thái Sub-Order (Audit Trail cho State Machine)
CREATE TABLE IF NOT EXISTS sub_order_status_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sub_order_id UUID NOT NULL REFERENCES sub_orders(id) ON DELETE CASCADE,
  from_status VARCHAR(25),
  to_status VARCHAR(25) NOT NULL,
  actor_id UUID,
  actor_role VARCHAR(20) NOT NULL,               -- 'customer' | 'seller' | 'admin' | 'system'
  tracking_number VARCHAR(100),
  carrier VARCHAR(100),
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sub_order_history ON sub_order_status_history (sub_order_id, created_at ASC);

-- 5. Nhật ký điều phối giao dịch phân tán (Saga Execution Log)
CREATE TABLE IF NOT EXISTS order_saga_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  step_name VARCHAR(50) NOT NULL,                -- 'CREATE_ORDER' | 'RESERVE_STOCK' | 'INIT_PAYMENT' | 'COMMIT_STOCK' | 'COMPENSATE_RELEASE_STOCK'
  status VARCHAR(20) NOT NULL CHECK (status IN ('STARTED', 'SUCCEEDED', 'FAILED', 'COMPENSATED')),
  payload JSONB,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Lưu vết Idempotency Key bền vững trong DB (bổ trợ cho tầng Redis)
CREATE TABLE IF NOT EXISTS idempotency_records (
  user_id UUID NOT NULL,
  idempotency_key VARCHAR(100) NOT NULL,
  request_hash VARCHAR(64) NOT NULL,
  order_id UUID REFERENCES orders(id) ON DELETE SET NULL,
  status VARCHAR(20) NOT NULL CHECK (status IN ('IN_PROGRESS', 'COMPLETED', 'FAILED')),
  response_code INT,
  response_body JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '24 hours'),
  PRIMARY KEY (user_id, idempotency_key)
);
```

---

### 2.3. MongoDB Atlas — `review-service`

#### Collection 1: `reviews`
```javascript
{
  _id: ObjectId("..."),
  spu_id: "spu-iphone-16-promax",
  sku_id: "sku-ip16pm-titan-256",
  variant_label: "Titan Tự Nhiên - 256GB",
  user_id: "uuid-of-user",
  user_name: "Nguyễn Văn A",
  rating: 5,                                     // Số nguyên từ 1..5
  title: "Máy đẹp, giao hàng cực nhanh",
  content: "Đóng gói cẩn thận, hàng chính hãng nguyên seal...",
  media_urls: [                                  // Ảnh/video thực tế upload qua Cloudflare R2
    "https://pub-xxx.r2.dev/reviews/2026/11/img1.webp"
  ],
  verified_purchase: true,                       // Kiểm tra từ đơn hàng DELIVERED
  verified_sub_order_id: "uuid-of-sub-order",
  weight: 1.5,                                   // 1.5 nếu verified_purchase = true, 1.0 nếu false
  helpful_count: 14,                             // Đồng bộ từ Redis Set
  seller_reply: {                                // Seller có thể phản hồi đánh giá
    seller_id: "uuid-of-seller",
    seller_name: "Apple Flagship Store",
    content: "Cảm ơn bạn đã tin tưởng ủng hộ shop!",
    replied_at: ISODate("2026-11-03T14:00:00Z")
  },
  created_at: ISODate("2026-11-03T12:00:00Z"),
  updated_at: ISODate("2026-11-03T12:00:00Z")
}
// Indexes:
// 1. { spu_id: 1, created_at: -1 }
// 2. { spu_id: 1, helpful_count: -1 }
// 3. { spu_id: 1, user_id: 1 } UNIQUE (Mỗi user đánh giá tối đa 1 lần / 1 SPU, cho phép sửa)
```

#### Collection 2: `product_rating_stats` (Pre-computed Aggregations)
```javascript
{
  _id: "spu-iphone-16-promax",                   // Chính là spu_id
  total_reviews: 120,
  verified_reviews: 95,
  raw_average: 4.58,                             // Trung bình cộng đơn thuần
  weighted_average: 4.72,                        // Trung bình có trọng số (Verified Purchase x1.5)
  distribution: {                                // Số lượng từng mức sao
    "5": 88,
    "4": 20,
    "3": 6,
    "2": 4,
    "1": 2
  },
  percentages: {                                 // Phần trăm hiển thị thanh tiến trình (tổng 100%)
    "5": 73.3,
    "4": 16.7,
    "3": 5.0,
    "2": 3.3,
    "1": 1.7
  },
  updated_at: ISODate("2026-11-03T14:00:00Z")
}
```

#### Collection 3: `product_questions` (Hỏi đáp Q&A trên trang sản phẩm)
```javascript
{
  _id: ObjectId("..."),
  spu_id: "spu-iphone-16-promax",
  seller_id: "uuid-of-seller",
  user_id: "uuid-of-asker",
  user_name: "Trần B",
  question: "Bản này có kèm củ sạc 20W trong hộp không shop?",
  upvote_count: 5,
  answers: [
    {
      answer_id: "uuid-v4",
      user_id: "uuid-of-seller",
      user_name: "Apple Flagship Store",
      role: "seller",                            // Badge "Seller" hoặc "Verified Buyer"
      is_verified_buyer: false,
      content: "Chào bạn, theo tiêu chuẩn Apple hộp máy chỉ kèm cáp USB-C nhé!",
      created_at: ISODate("2026-11-03T13:10:00Z")
    }
  ],
  created_at: ISODate("2026-11-03T13:00:00Z")
}
// Index: { spu_id: 1, upvote_count: -1, created_at: -1 }
```

#### Collection 4: `verified_purchases` (Bảng đồng bộ từ sự kiện `order.delivered`)
```javascript
{
  _id: ObjectId("..."),
  user_id: "uuid-of-user",
  spu_id: "spu-iphone-16-promax",
  sku_id: "sku-ip16pm-titan-256",
  variant_label: "Titan Tự Nhiên - 256GB",
  sub_order_id: "uuid-of-sub-order",
  delivered_at: ISODate("2026-11-03T11:30:00Z")
}
// Unique Index: { user_id: 1, spu_id: 1, sku_id: 1 }
```

---

### 2.4. Upstash Redis Keys & Cấu Trúc Dữ Liệu

| Key Pattern | Kiểu dữ liệu | TTL | Mục đích sử dụng |
| :--- | :---: | :---: | :--- |
| `inv:stock:<skuId>` | `STRING (Int)` | Vĩnh viễn (sync với DB) | Số lượng tồn kho khả dụng (`available_stock`) trên RAM để chặn Flash Sale trong <1ms |
| `inv:res:lock:<reservationId>` | `STRING` | `15m` (`900s`) | Đánh dấu phiên giữ hàng đã trừ trên Redis (chống trừ/nhả trùng lặp) |
| `inv:reservation:expiries` | `ZSET` | Vĩnh viễn | `score = expiresAtMs`, `member = reservationId`. Worker quét các phiên quá hạn 15 phút |
| `idem:order:<userId>:<idemKey>` | `HASH` | `120s` (processing) / `24h` (done) | `{ status, req_hash, status_code, body }` — chống bấm Thanh toán nhiều lần |
| `review:helpful:<reviewId>` | `SET` | Vĩnh viễn | Tập hợp `userId` đã bấm "Helpful" cho review đó (chống bấm trùng) |
| `review:views:hll:<reviewId>` | `HyperLogLog` | Vĩnh viễn | Đếm số lượng người dùng duy nhất đã đọc/xem review (`PFADD` / `PFCOUNT`) |
| `review:stats:<spuId>` | `STRING (JSON)` | `10m` (`600s`) | Cache biểu đồ phân bổ sao & điểm trung bình của sản phẩm |

---

## 3. Chi Tiết Thuật Toán & Cơ Chế Kỹ Thuật Cốt Lõi

### 3.1. Chống Bán Lố Tồn Kho Khi Flash Sale (2-Tier Atomic Defense)

```mermaid
sequenceDiagram
    autonumber
    participant C as 500 Concurrent Requests
    participant O as order-service
    participant I as inventory-service
    participant R as Upstash Redis (Tier 1)
    participant DB as NeonDB Postgres (Tier 2)

    C->>O: POST /api/orders/checkout (Header: Idempotency-Key)
    O->>I: gRPC ReserveStock(orderId, items[])
    I->>R: Eval Lua Script: atomicMultiReserve(skuKeys[], qtys[], resId)
    alt Redis Stock < Quantity (499 requests)
        R-->>I: { ok: 0, failedSku: "sku-flash-1" }
        I-->>O: gRPC Status: FAILED_PRECONDITION (Out of stock)
        O-->>C: HTTP 409 Conflict (Hết hàng ngay tại RAM <1ms, NeonDB an toàn)
    else Redis Stock >= Quantity (1 request)
        R-->>I: { ok: 1 } (Đã DECRBY nguyên tử trên Redis)
        I->>DB: BEGIN TRANSACTION
        I->>DB: UPDATE inventory SET available_stock = available_stock - $1, reserved_stock = reserved_stock + $1, version = version + 1 WHERE sku_id = $2 AND version = $3 AND available_stock >= $1
        alt DB thành công
            I->>DB: INSERT stock_reservations (status='RESERVED', expires_at=NOW()+15m)
            I->>DB: COMMIT
            I->>R: ZADD inv:reservation:expiries <expiresAtMs> <reservationId>
            I-->>O: gRPC Reservation OK (reservationId, expiresAt)
        else DB lỗi hoặc xung đột hết hàng
            I->>DB: ROLLBACK
            I->>R: Eval Lua Script: atomicMultiRelease (Hoàn lại kho Redis ngay lập tức)
            I-->>O: gRPC Failed
        end
    end
```

#### Tầng 1: Lua Script Trừ Kho Nguyên Tử Đa SKU (All-or-Nothing) trên Upstash Redis
Nếu đơn hàng có 3 món, chỉ cần 1 món hết hàng thì **không trừ bất kỳ món nào**:

```lua
-- KEYS[1]   = inv:res:lock:<reservationId>
-- KEYS[2..N]= inv:stock:<skuId_1>, inv:stock:<skuId_2>, ...
-- ARGV[1]   = TTL của lock (960 giây)
-- ARGV[2..M]= quantity_1, quantity_2, ...

-- 1. Chống gọi trùng (Idempotent ở tầng Redis)
if redis.call('EXISTS', KEYS[1]) == 1 then
  return { 1, 'ALREADY_RESERVED' }
end

-- 2. Kiểm tra đủ tồn kho cho TẤT CẢ các SKU trong đơn
for i = 2, #KEYS do
  local current = tonumber(redis.call('GET', KEYS[i]) or '-1')
  local needed = tonumber(ARGV[i])
  if current < 0 then
    return { -1, KEYS[i] } -- Key chưa được warm-up trên Redis
  end
  if current < needed then
    return { 0, KEYS[i], current } -- Không đủ tồn kho -> Chặn ngay lập tức!
  end
end

-- 3. Tất cả đều đủ -> Trừ nguyên tử toàn bộ SKU
for i = 2, #KEYS do
  redis.call('DECRBY', KEYS[i], tonumber(ARGV[i]))
end

redis.call('SET', KEYS[1], 'RESERVED', 'EX', tonumber(ARGV[1]))
return { 1, 'OK' }
```

#### Tầng 2: Optimistic Locking & Pessimistic Locking trên NeonDB PostgreSQL
`inventory-service` hỗ trợ cả 2 chiến lược (có thể chọn qua tham số hoặc cấu hình `LOCK_STRATEGY=optimistic|pessimistic`):
1. **Optimistic Locking (Mặc định):**
   ```sql
   UPDATE inventory
   SET available_stock = available_stock - $1,
       reserved_stock  = reserved_stock + $1,
       version         = version + 1,
       updated_at      = NOW()
   WHERE sku_id = $2
     AND version = $3
     AND available_stock >= $1
   RETURNING sku_id, available_stock, reserved_stock, low_stock_threshold, version;
   ```
   *(Nếu `rowCount === 0` nhưng `available_stock` vẫn đủ do xung đột `version` giữa 2 sản phẩm còn nhiều hàng, hàm tự động retry tối đa 3 lần với jitter 15ms).*
2. **Pessimistic Locking (Chống Deadlock bằng thứ tự khóa):**
   ```sql
   -- Luôn ORDER BY sku_id ASC để khóa theo thứ tự cố định, triệt tiêu 100% nguy cơ Deadlock
   SELECT sku_id, available_stock, reserved_stock, version
   FROM inventory
   WHERE sku_id = ANY($1::varchar[])
   ORDER BY sku_id ASC
   FOR UPDATE;
   ```

---

### 3.2. Giữ Hàng Tạm Thời 15 Phút & Tự Động Nhả Kho (Stock Reservation & Auto-Release)

Để đảm bảo hoạt động tin cậy 100% trên môi trường đám mây (Upstash Redis Serverless + CloudAMQP), hệ thống sử dụng **cơ chế kép (Dual-Trigger Auto-Release)**:

1. **Trigger 1 — RabbitMQ Dead-Letter Exchange (TTL + DLX):**
   - Khi tạo `stock_reservations`, `inventory-service` publish message `{ reservationId, orderId }` vào queue `q.inventory.reservation.wait` với `expiration: "900000"` (15 phút).
   - Queue này không có consumer. Đúng 15 phút sau, RabbitMQ tự động đẩy message hết hạn qua Dead-Letter Exchange `x.inventory.dlx` sang queue `q.inventory.reservation.release`.
   - Consumer của `inventory-service` nhận message và gọi hàm `expireReservation(reservationId)`.
2. **Trigger 2 — Upstash Redis ZSET + Background Sweeper (Mỗi 5 giây):**
   - Song song đó, `reservationId` được thêm vào Sorted Set `inv:reservation:expiries` với `score = expiresAtMs`.
   - Mỗi 5 giây, worker trong `inventory-service` lấy các bản ghi có `score <= Date.now()` và đối chiếu bảng `stock_reservations WHERE status = 'RESERVED' AND expires_at <= NOW() FOR UPDATE SKIP LOCKED`.
   - Nhờ vậy, ngay cả khi không bật RabbitMQ ở local, tính năng nhả kho sau 15 phút (hoặc 30 giây khi bật chế độ Demo nhanh) vẫn chạy chính xác tuyệt đối.
3. **Tính chất Idempotent khi nhả kho:**
   - Câu lệnh `UPDATE stock_reservations SET status = 'EXPIRED', released_at = NOW() WHERE id = $1 AND status = 'RESERVED'` đảm bảo dù Trigger 1 và Trigger 2 chạy cùng lúc, tồn kho chỉ được cộng trả lại **đúng 1 lần duy nhất**.
   - Sau khi nhả kho, `inventory-service` bắn sự kiện `inventory.reservation.expired` để `order-service` chuyển Parent Order & Sub-Orders từ `AWAITING_PAYMENT` sang `EXPIRED`.

---

### 3.3. Idempotency Key (Chống Trừ Tiền & Tạo Đơn Trùng Lặp)

1. Khi mở trang `/checkout`, Next.js sinh một mã `checkoutIdempotencyKey = crypto.randomUUID()` và giữ cố định mã này cho phiên bấm nút "Place Order".
2. Khi gọi `POST /api/orders/checkout` kèm header `Idempotency-Key: <uuid>`:
   - `order-service` băm body request: `reqHash = sha256(JSON.stringify(normalizedBody))`.
   - Chạy **Lua Script `claimIdempotencyKey`** trên Upstash Redis tại key `idem:order:<userId>:<idemKey>`:
     - **Trường hợp 1 (Chưa tồn tại):** Lưu `{ status: 'IN_PROGRESS', req_hash: reqHash }` với TTL 120 giây $\rightarrow$ Cho phép đi tiếp vào Saga tạo đơn.
     - **Trường hợp 2 (Đang `IN_PROGRESS` — khách bấm đúp 3 lần trong 100ms):** Trả về ngay `HTTP 409 Conflict` (`code: 'IDEMPOTENCY_IN_PROGRESS'`) cho request thứ 2 và thứ 3.
     - **Trường hợp 3 (Đã `COMPLETED`):**
       - Nếu `req_hash` khác với `reqHash` ban đầu $\rightarrow$ Trả `HTTP 422 Unprocessable Entity` (`code: 'IDEMPOTENCY_PAYLOAD_MISMATCH'`).
       - Nếu `req_hash` khớp $\rightarrow$ Trả về **nguyên vẹn** `status_code` và `response_body` của đơn hàng đầu tiên kèm header `X-Idempotency-Replayed: true`.

---

### 3.4. Saga Pattern & Tách Đơn Hàng Tự Động Theo Người Bán (Order Splitting)

```mermaid
flowchart LR
    Cart["Giỏ hàng khách đặt\n(3 món từ Seller A & Seller B)"] --> Split["Tách đơn theo seller_id"]
    Split --> Parent["1 Parent Order\n(AMZ-20261103-8F3A21)\nTổng thu: 32.500.000đ"]
    Parent --> SubA["Sub-Order #1 (Seller A)\nAMZ-...-S1 (2 món: 30.000.000đ)"]
    Parent --> SubB["Sub-Order #2 (Seller B)\nAMZ-...-S2 (1 món: 2.500.000đ)"]
```

#### Quy trình Saga Orchestration tại `order-service`:
1. **Bước 1 (`CREATE_ORDER_PENDING`):**
   - Nhóm các `items` theo `seller_id`.
   - Tính `subtotal_amount`, `shipping_fee` (mỗi Sub-Order có phí vận chuyển riêng, cộng dồn lên Parent Order) và `total_amount`.
   - Mở transaction trên NeonDB: tạo 1 dòng trong `orders` (`status = 'PENDING'`), $M$ dòng trong `sub_orders` (`status = 'PENDING'`), $N$ dòng trong `order_items`, và ghi log `order_saga_logs`.
2. **Bước 2 (`RESERVE_INVENTORY`):**
   - Gọi gRPC `InventoryService.ReserveStock({ order_id, user_id, items, ttl_seconds: 900 })`.
   - **Nếu thất bại (Hết hàng):** Cập nhật `orders.status = 'OUT_OF_STOCK'`, `sub_orders.status = 'CANCELLED'`, ghi `order_saga_logs` (`FAILED`), lưu kết quả vào Idempotency key và trả `HTTP 409` kèm thông tin SKU bị hết hàng.
3. **Bước 3 (`INIT_PAYMENT`):**
   - Khởi tạo phiên thanh toán (Mock Payment URL / Stripe Checkout Session / VNPay URL).
   - Cập nhật `orders.status = 'AWAITING_PAYMENT'`, `reservation_id`, `reservation_expires_at`.
   - Hoàn tất lưu Idempotency record và trả về cho Frontend: Parent Order, danh sách Sub-Orders, `paymentUrl`, và đồng hồ đếm ngược 15 phút (`reservation_expires_at`).
4. **Bước 4A — Happy Path (`PAYMENT_SUCCEEDED`):**
   - Khi nhận Webhook / xác nhận thanh toán thành công:
   - Gọi gRPC `InventoryService.CommitReservation({ reservation_id, order_id })` để trừ hẳn `reserved_stock`.
   - Cập nhật `orders.status = 'PAID'`, `paid_at = NOW()`.
   - Cập nhật toàn bộ `sub_orders.status = 'CONFIRMED'`, `confirmed_at = NOW()` và ghi `sub_order_status_history`.
   - Publish event `order.paid` lên RabbitMQ.
5. **Bước 4B — Compensating Transaction (`PAYMENT_FAILED` / `ORDER_EXPIRED`):**
   - Khi thanh toán thất bại hoặc quá 15 phút:
   - Gọi gRPC `InventoryService.ReleaseReservation({ reservation_id, order_id, reason })` để hoàn trả `available_stock` trên cả NeonDB và Upstash Redis.
   - Cập nhật `orders.status = 'PAYMENT_FAILED'` (hoặc `'EXPIRED'`), `sub_orders.status = 'PAYMENT_FAILED'` (hoặc `'EXPIRED'`), ghi `order_saga_logs` (`COMPENSATED`).

---

### 3.5. State Machine Nghiêm Ngặt Cho Vận Đơn (Seller Central)

```mermaid
stateDiagram-v2
    [*] --> PENDING: Khởi tạo đơn (Chờ thanh toán)
    PENDING --> CONFIRMED: Khách thanh toán thành công (PAID)
    PENDING --> PAYMENT_FAILED: Thanh toán lỗi (Saga Rollback)
    PENDING --> EXPIRED: Quá 15 phút không thanh toán
    PENDING --> CANCELLED: Khách hủy trước khi thanh toán

    CONFIRMED --> PACKING: Seller bấm "Bắt đầu đóng gói"
    CONFIRMED --> CANCELLED: Seller/Khách hủy (Hoàn kho + Hoàn tiền)

    PACKING --> SHIPPING: Seller nhập Mã vận đơn & bấm "Giao cho ĐVVC"
    SHIPPING --> DELIVERED: Xác nhận giao hàng thành công (Bắn event order.delivered)

    DELIVERED --> [*]
    CANCELLED --> [*]
    PAYMENT_FAILED --> [*]
    EXPIRED --> [*]
```

#### Bảng quy tắc chuyển trạng thái (`ALLOWED_TRANSITIONS`):
```javascript
export const ALLOWED_SUB_ORDER_TRANSITIONS = Object.freeze({
  PENDING:        ['CONFIRMED', 'PAYMENT_FAILED', 'EXPIRED', 'CANCELLED'], // Chỉ do System/Customer kích hoạt
  CONFIRMED:      ['PACKING', 'CANCELLED'],                                // Seller chuyển sang PACKING hoặc hủy
  PACKING:        ['SHIPPING'],                                            // Bắt buộc kèm tracking_number & carrier
  SHIPPING:       ['DELIVERED'],                                           // Khi DELIVERED -> kích hoạt Verified Purchase
  DELIVERED:      [],                                                      // Trạng thái cuối (Terminal state)
  CANCELLED:      [],                                                      // Trạng thái cuối
  PAYMENT_FAILED: [],                                                      // Trạng thái cuối
  EXPIRED:        [],                                                      // Trạng thái cuối
});
```
- Mọi hành vi gửi request nhảy cóc (VD: `CONFIRMED` $\rightarrow$ `DELIVERED`) hoặc lùi trạng thái (VD: `SHIPPING` $\rightarrow$ `PACKING`) đều bị chặn lại với mã lỗi `400 Bad Request` (`code: 'INVALID_STATE_TRANSITION'`).
- Khi chuyển `PACKING` $\rightarrow$ `SHIPPING`, bắt buộc phải truyền `tracking_number` và `carrier` (VD: `GHN`, `GHTK`, `ViettelPost`).
- Khi tất cả `sub_orders` của một `parent_order` đều đạt `DELIVERED`, `orders.status` tự động cập nhật thành `COMPLETED`.

---

### 3.6. Verified Purchase, Điểm Sao Trọng Số & Chống Bấm Trùng "Helpful"

1. **Xác thực "Verified Purchase":**
   - Khi user gửi `POST /api/reviews`, `review-service` kiểm tra:
     - **Bước 1:** Tra cứu nhanh trong collection `verified_purchases` (được đồng bộ qua RabbitMQ khi `sub_order` chuyển sang `DELIVERED`).
     - **Bước 2 (Fallback chính xác 100%):** Nếu chưa thấy trong cache cục bộ, gọi gRPC `OrderService.CheckVerifiedPurchase({ user_id, spu_id, sku_id })` sang `order-service` để truy vấn trực tiếp NeonDB (`SELECT ... FROM sub_orders JOIN order_items ... WHERE status = 'DELIVERED'`).
   - Nếu hợp lệ: Gán `verified_purchase = true`, `weight = 1.5`. Nếu chưa mua: vẫn cho phép đánh giá (hoặc cấu hình chỉ cho phép người đã mua) với `verified_purchase = false`, `weight = 1.0`.
2. **Tính toán Biểu đồ Phân bổ Sao & Điểm trung bình có trọng số:**
   - Công thức:
     $$\text{Weighted Average} = \text{round}\left(\frac{\sum_{i=1}^{N} \text{rating}_i \times \text{weight}_i}{\sum_{i=1}^{N} \text{weight}_i}, 2\right)$$
   - Phần trăm mỗi mức sao $k \in \{1..5\}$:
     $$\text{Percentage}_k = \text{round}\left(\frac{\text{count}_k}{\text{total\_reviews}} \times 100, 1\right)$$
3. **Bầu chọn "Đánh giá hữu ích" (Helpful Votes) với Upstash Redis Set & HyperLogLog:**
   - Dùng Lua Script trên Redis Set `review:helpful:<reviewId>`:
     ```lua
     -- KEYS[1] = review:helpful:<reviewId>, ARGV[1] = userId
     if redis.call('SISMEMBER', KEYS[1], ARGV[1]) == 1 then
       redis.call('SREM', KEYS[1], ARGV[1])
       return { 0, redis.call('SCARD', KEYS[1]) } -- Bỏ bầu chọn (Toggle off)
     else
       redis.call('SADD', KEYS[1], ARGV[1])
       return { 1, redis.call('SCARD', KEYS[1]) } -- Bầu chọn thành công
     end
     ```
   - Dùng HyperLogLog `PFADD review:views:hll:<spuId> <userIdOrIp>` để đếm số lượng người đọc đánh giá duy nhất cực nhẹ (chỉ tốn tối đa 12KB RAM trên Redis cho hàng triệu người xem).

---

## 4. Hợp Đồng Giao Tiếp Nội Bộ (gRPC & RabbitMQ)

### 4.1. Định nghĩa Protobuf (`proto/inventory.proto` & `proto/order.proto`)

#### `proto/inventory.proto`
```protobuf
syntax = "proto3";
package inventory;

service InventoryService {
  rpc ReserveStock (ReserveStockRequest) returns (ReserveStockResponse);
  rpc CommitReservation (ReservationActionRequest) returns (ReservationActionResponse);
  rpc ReleaseReservation (ReleaseReservationRequest) returns (ReservationActionResponse);
  rpc GetSkuSnapshots (GetSkuSnapshotsRequest) returns (GetSkuSnapshotsResponse);
}

message OrderItemInput {
  string sku_id = 1;
  int32 quantity = 2;
}

message ReserveStockRequest {
  string order_id = 1;
  string user_id = 2;
  repeated OrderItemInput items = 3;
  int32 ttl_seconds = 4;
}

message ReservedSkuSnapshot {
  string sku_id = 1;
  string spu_id = 2;
  string seller_id = 3;
  string seller_name = 4;
  string product_title = 5;
  string variant_label = 6;
  string thumbnail_url = 7;
  double unit_price = 8;
  int32 quantity = 9;
}

message ReserveStockResponse {
  bool success = 1;
  string reservation_id = 2;
  string expires_at = 3;
  string error_code = 4;
  string failed_sku_id = 5;
  string message = 6;
  repeated ReservedSkuSnapshot snapshots = 7;
}

message ReservationActionRequest {
  string reservation_id = 1;
  string order_id = 2;
}

message ReleaseReservationRequest {
  string reservation_id = 1;
  string order_id = 2;
  string reason = 3;
}

message ReservationActionResponse {
  bool success = 1;
  string status = 2;
  string message = 3;
}

message GetSkuSnapshotsRequest {
  repeated string sku_ids = 1;
}

message GetSkuSnapshotsResponse {
  repeated ReservedSkuSnapshot skus = 1;
}
```

#### `proto/order.proto`
```protobuf
syntax = "proto3";
package order;

service OrderService {
  rpc CheckVerifiedPurchase (CheckVerifiedPurchaseRequest) returns (CheckVerifiedPurchaseResponse);
}

message CheckVerifiedPurchaseRequest {
  string user_id = 1;
  string spu_id = 2;
  string sku_id = 3;
}

message CheckVerifiedPurchaseResponse {
  bool is_verified = 1;
  string sub_order_id = 2;
  string sku_id = 3;
  string variant_label = 4;
  string delivered_at = 5;
}
```

---

### 4.2. Các Sự Kiện RabbitMQ (Exchanges & Queues)

| Exchange | Routing Key | Queue nhận | Producer | Consumer | Nội dung & Tác vụ |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `x.inventory.wait` *(Direct)* | `reservation.wait` | `q.inventory.reservation.wait` *(TTL=15m, no consumer)* | `inventory-service` | *(Tự hết hạn sang DLX)* | Giữ message trong 15 phút |
| `x.inventory.dlx` *(Direct)* | `reservation.release` | `q.inventory.reservation.release` | RabbitMQ DLX | `inventory-service` | Tự động nhả kho sau 15 phút nếu vẫn đang `RESERVED` |
| `x.domain.events` *(Topic)* | `inventory.reservation.expired` | `q.order.reservation.expired` | `inventory-service` | `order-service` | Chuyển Parent Order & Sub-Orders từ `AWAITING_PAYMENT` sang `EXPIRED` |
| `x.domain.events` *(Topic)* | `inventory.low_stock` | `q.order.low_stock` | `inventory-service` | `order-service` | Ghi nhận cảnh báo mặt hàng sắp hết kho cho Seller Central |
| `x.domain.events` *(Topic)* | `order.delivered` | `q.review.order.delivered` | `order-service` | `review-service` | Đồng bộ bản ghi vào collection `verified_purchases` trên MongoDB |

---

## 5. Thiết Kế REST API Chi Tiết

### 5.1. `inventory-service` (`http://localhost:4004/api/inventory`)

| Method | Endpoint | Quyền | Mô tả |
| :---: | :--- | :---: | :--- |
| `GET` | `/api/inventory/skus` | Public | Lấy danh sách toàn bộ SKU (kèm giá, Seller, tồn kho thực tế, trạng thái Flash Sale) để hiển thị trên trang Shop/Checkout |
| `GET` | `/api/inventory/skus/:skuId` | Public | Chi tiết tồn kho của 1 SKU |
| `GET` | `/api/inventory/seller/items` | `seller`, `admin` | Lấy danh sách tồn kho của Seller đang đăng nhập (kèm bộ lọc `?lowStockOnly=true`) |
| `POST` | `/api/inventory/seller/skus/:skuId/restock` | `seller`, `admin` | Nhập thêm hàng vào kho (`{ quantity_add, low_stock_threshold }`) — cập nhật cả NeonDB lẫn Upstash Redis |
| `POST` | `/api/inventory/demo/flash-sale-reset` | Authenticated | *(Công cụ Demo)* Reset 1 SKU Flash Sale về đúng `available_stock = 1` (hoặc `5`) trên Redis & NeonDB để test bắn 100-500 requests đồng thời |

---

### 5.2. `order-service` (`http://localhost:4005/api/orders`)

| Method | Endpoint | Quyền | Mô tả |
| :---: | :--- | :---: | :--- |
| `POST` | `/api/orders/checkout` | Customer (Auth) | **Header bắt buộc:** `Idempotency-Key: <UUID>`. Nhận `{ items: [{ sku_id, quantity }], shipping_address, payment_method }`. Chạy Saga: Tạo Parent Order + Tách Sub-Orders theo Seller + Giữ kho 15p + Trả link thanh toán |
| `POST` | `/api/orders/:orderId/pay` | Customer (Auth) | Xác nhận kết quả thanh toán Mock (`{ outcome: 'success' \| 'failed' }`) hoặc callback từ Stripe/VNPay. Chạy bước Commit hoặc Compensate Saga |
| `POST` | `/api/orders/:orderId/cancel` | Customer (Auth) | Khách chủ động hủy đơn khi đang `AWAITING_PAYMENT` hoặc `CONFIRMED` -> Nhả kho ngay lập tức |
| `GET` | `/api/orders/my` | Customer (Auth) | Danh sách đơn hàng của tôi (Parent Orders kèm các Sub-Orders và trạng thái vận đơn) |
| `GET` | `/api/orders/:orderId` | Customer (Auth) | Chi tiết 1 Parent Order, đồng hồ đếm ngược 15p (nếu đang chờ thanh toán), danh sách Sub-Orders, lịch sử trạng thái và Saga logs |
| `GET` | `/api/orders/seller/dashboard` | `seller`, `admin` | **Seller Central Overview:** Tổng doanh thu, biểu đồ doanh thu theo ngày (7/30 ngày), số đơn theo từng trạng thái, Top SKU bán chạy, danh sách cảnh báo sắp hết kho (Low Stock Alerts) |
| `GET` | `/api/orders/seller/sub-orders` | `seller`, `admin` | Danh sách các Sub-Orders thuộc về Seller đó (lọc theo `?status=CONFIRMED&limit=20`) |
| `PATCH` | `/api/orders/seller/sub-orders/:subOrderId/status` | `seller`, `admin` | Chuyển trạng thái đơn hàng theo **Strict State Machine** (`{ to_status, tracking_number, carrier, note }`) |

---

### 5.3. `review-service` (`http://localhost:4006/api/reviews`)

| Method | Endpoint | Quyền | Mô tả |
| :---: | :--- | :---: | :--- |
| `GET` | `/api/reviews/products/:spuId` | Public | Trả về: `stats` (điểm trung bình trọng số, biểu đồ % 5 sao..1 sao), danh sách `reviews` (hỗ trợ lọc `?rating=5&verifiedOnly=true&sort=helpful\|newest`), trạng thái `hasVotedHelpful` của user hiện tại |
| `GET` | `/api/reviews/products/:spuId/eligibility` | Auth | Kiểm tra xem user hiện tại đã từng mua và nhận hàng (`DELIVERED`) sản phẩm này chưa để hiện huy hiệu "Bạn đủ điều kiện đánh giá Verified Purchase" |
| `POST` | `/api/reviews/products/:spuId` | Auth | Gửi đánh giá mới (`{ sku_id, rating, title, content, media_urls }`). Tự động xác minh `Verified Purchase` và tính lại `product_rating_stats` |
| `POST` | `/api/reviews/:reviewId/helpful` | Auth | Bấm / bỏ bấm nút "Hữu ích (Helpful)" (chống bấm trùng bằng Redis Set) |
| `POST` | `/api/reviews/:reviewId/reply` | `seller`, `admin` | Seller phản hồi đánh giá của khách hàng |
| `POST` | `/api/reviews/upload-url` | Auth | Tạo Presigned URL Cloudflare R2 (60s) để upload ảnh thực tế đính kèm Review (có chế độ fallback URL mẫu nếu chưa cấu hình R2) |
| `GET` | `/api/reviews/products/:spuId/questions` | Public | Danh sách câu hỏi & câu trả lời (Q&A) của sản phẩm |
| `POST` | `/api/reviews/products/:spuId/questions` | Auth | Đặt câu hỏi mới cho sản phẩm |
| `POST` | `/api/reviews/questions/:questionId/answers` | Auth | Trả lời câu hỏi (tự động gắn nhãn `Seller` nếu là chủ shop hoặc `Verified Buyer` nếu đã mua) |

---

## 6. Thiết Kế Giao Diện Frontend (Next.js App Router)

### 6.1. Trang `/checkout` — Đặt hàng, Tách đơn, Giữ hàng 15p & Lab Demo Flash Sale
1. **Khu vực Chọn Sản phẩm & Giỏ hàng đa Seller:**
   - Hiển thị danh sách sản phẩm từ `inventory-service` (thuộc 2-3 Seller khác nhau, ví dụ *Apple Flagship Store* và *Anker Official Store*).
   - Xem trước trực quan cách hệ thống sẽ tự động tách giỏ hàng thành các gói giao hàng (Sub-Orders) theo từng Seller.
2. **Chọn Địa chỉ giao hàng (Tích hợp trực tiếp với Address Book của Phân hệ 1):**
   - Tự động lấy địa chỉ mặc định từ `/api/auth/addresses` hoặc cho phép chọn địa chỉ khác.
3. **Thanh toán với Idempotency Key & Đồng hồ đếm ngược 15 phút:**
   - Hiển thị mã `Idempotency-Key` hiện tại (kèm nút *"Bấm Thanh toán liên tiếp 5 lần"* để test trực quan việc server chỉ tạo đúng 1 đơn hàng duy nhất).
   - Khi đơn chuyển sang `AWAITING_PAYMENT`, hiện thanh đếm ngược **15:00** (Stock Reservation Timer) và 3 nút hành động rõ ràng:
     - **Thanh toán Thành công (Commit Saga)** $\rightarrow$ Chuyển đơn sang `PAID` / `CONFIRMED`, trừ hẳn tồn kho.
     - **Giả lập Lỗi Thẻ / Huỷ (Compensate Saga)** $\rightarrow$ Mở khóa tồn kho ngay lập tức, chuyển đơn sang `PAYMENT_FAILED`.
     - **Tua nhanh Hết hạn 15 phút (Demo Auto-Release)** $\rightarrow$ Kích hoạt worker nhả hàng quá hạn để kiểm chứng hàng tự quay về kho.
4. **Bảng điều khiển "Flash Sale Concurrency Simulator" (Ngay trên giao diện):**
   - Nút bấm: *"Đặt tồn kho Flash Sale = 1 chiếc & Bắn 50 requests đặt hàng cùng một mili-giây (`Promise.all`)"*.
   - Hiển thị kết quả trực tiếp: **Đúng 1 request thành công (`201 Created`), 49 requests bị chặn tại cửa bởi Redis Lua Script (`409 Out of Stock`) trong vài mili-giây**.

---

### 6.2. Trang `/orders` & `/orders/[id]` — Theo Dõi Đơn Hàng & Đánh Giá Sản Phẩm
1. **Danh sách Parent Orders & Sub-Orders:**
   - Hiển thị mỗi đơn hàng tổng (Parent Order) và các kiện hàng con (Sub-Orders) được tách theo từng Seller.
2. **Thanh tiến trình Vận đơn (Order Tracking Stepper):**
   - Hiển thị trực quan 5 bước: `PENDING` $\rightarrow$ `CONFIRMED` $\rightarrow$ `PACKING` $\rightarrow$ `SHIPPING` (kèm mã vận đơn & đơn vị vận chuyển) $\rightarrow$ `DELIVERED`, cùng timeline chi tiết từ `sub_order_status_history`.
3. **Tích hợp Khu vực Đánh giá (Reviews) & Hỏi đáp (Q&A):**
   - Ngay tại sản phẩm hoặc đơn hàng đã `DELIVERED`, hiện nút **"Viết đánh giá (Verified Purchase)"**.
   - Hiển thị **Biểu đồ Phân bổ Sao** (thanh phần trăm 5★ $\rightarrow$ 1★, điểm trung bình có trọng số vs điểm trung bình thường), bộ lọc đánh giá, nhãn cam **"Verified Purchase"**, nút bấm **"Helpful (Hữu ích)"** và tab **Hỏi & Đáp (Customer Q&A)**.

---

### 6.3. Trang `/seller` — Seller Central Dashboard (Dành cho role `seller` & `admin`)
1. **Thẻ Thống kê & Biểu đồ Doanh thu Thời gian thực:**
   - Tổng doanh thu, Tổng số đơn hoàn tất, Số đơn cần xử lý ngay (`CONFIRMED` / `PACKING`), Biểu đồ cột doanh thu theo ngày.
2. **Cảnh báo Sắp Hết Kho (Low Stock Alert Panel):**
   - Danh sách các SKU có `available_stock <= low_stock_threshold` tô màu cảnh báo đỏ/vàng, kèm nút **"+ Nhập thêm hàng (Restock)"** cập nhật trực tiếp lên NeonDB & Upstash Redis.
3. **Quản lý Vận đơn theo Strict State Machine:**
   - Bảng danh sách Sub-Orders của Shop.
   - Ở mỗi dòng chỉ hiển thị **đúng nút chuyển trạng thái hợp lệ tiếp theo** (VD: đang `CONFIRMED` chỉ có nút *"Chuyển sang Đóng gói (PACKING)"*; đang `PACKING` hiện ô nhập mã vận đơn + nút *"Giao cho ĐVVC (SHIPPING)"*; đang `SHIPPING` hiện nút *"Xác nhận Đã giao (DELIVERED)"*), kèm nút test thử gửi trạng thái nhảy cóc để xem hệ thống chặn lại.

---

## 7. Cấu Trúc File Dự Kiến Khởi Tạo

```text
d:\project\web\
├── proto/
│   ├── inventory.proto
│   └── order.proto
├── services/
│   ├── auth-service/                  (Đã hoàn thành ở Phân hệ 1)
│   ├── inventory-service/             (Port 4004, gRPC 50054)
│   │   ├── package.json
│   │   ├── .env.example
│   │   └── src/
│   │       ├── config/
│   │       │   ├── db.js              (NeonDB Pool + withTransaction)
│   │       │   ├── redis.js           (Upstash Redis + Lua Scripts: reserve, release)
│   │       │   └── rabbitmq.js        (AMQP connection + DLX 15m setup + Event Publisher)
│   │       ├── grpc/
│   │       │   └── server.js          (gRPC Server xử lý Reserve, Commit, Release)
│   │       ├── services/
│   │       │   ├── inventory.service.js
│   │       │   └── expiry.worker.js   (Background Worker quét ZSET & DLX nhả kho 15p)
│   │       ├── controllers/
│   │       │   └── inventory.controller.js
│   │       ├── middleware/
│   │       │   └── auth.middleware.js (Verify JWT & RBAC)
│   │       ├── routes/
│   │       │   └── inventory.routes.js
│   │       ├── scripts/
│   │       │   ├── init-db.js         (Tạo bảng + Seed 6 SKU mẫu từ 2 Seller)
│   │       │   └── sync-redis.js      (Warm-up tồn kho từ NeonDB lên Upstash Redis)
│   │       └── index.js
│   ├── order-service/                 (Port 4005, gRPC 50055)
│   │   ├── package.json
│   │   ├── .env.example
│   │   └── src/
│   │       ├── config/
│   │       │   ├── db.js
│   │       │   ├── redis.js           (Idempotency Lua Script)
│   │       │   ├── rabbitmq.js
│   │       │   └── grpcClients.js     (gRPC Client gọi sang inventory-service)
│   │       ├── grpc/
│   │       │   └── server.js          (gRPC Server: CheckVerifiedPurchase)
│   │       ├── middleware/
│   │       │   ├── auth.middleware.js
│   │       │   └── idempotency.middleware.js
│   │       ├── services/
│   │       │   ├── order.saga.js      (Điều phối Saga: Create -> Reserve -> Pay -> Commit/Compensate)
│   │       │   ├── stateMachine.js    (Strict State Machine cho Sub-Orders)
│   │       │   └── payment.service.js (Mock Payment + Stripe/VNPay adapter)
│   │       ├── controllers/
│   │       │   ├── order.controller.js
│   │       │   └── sellerOrder.controller.js
│   │       ├── routes/
│   │       │   └── order.routes.js
│   │       ├── scripts/
│   │       │   └── init-db.js
│   │       └── index.js
│   └── review-service/                (Port 4006)
│       ├── package.json
│       ├── .env.example
│       └── src/
│           ├── config/
│           │   ├── mongo.js           (MongoDB Atlas connection & Indexes)
│           │   ├── redis.js           (Helpful Set Lua Script + HyperLogLog + Stats Cache)
│           │   ├── rabbitmq.js        (Consumer lắng nghe `order.delivered`)
│           │   ├── r2.js              (Cloudflare R2 Presigned URL generator)
│           │   └── grpcClients.js     (gRPC Client gọi sang order-service)
│           ├── services/
│           │   └── ratingStats.service.js (Tính điểm sao trọng số & phần trăm phân bổ)
│           ├── controllers/
│           │   ├── review.controller.js
│           │   └── qa.controller.js
│           ├── middleware/
│           │   └── auth.middleware.js
│           ├── routes/
│           │   └── review.routes.js
│           └── index.js
└── frontend/
    └── src/
        ├── lib/
        │   └── servicesApi.js         (Axios clients kết nối :4004, :4005, :4006)
        ├── app/
        │   ├── checkout/page.jsx      (Đặt hàng, Tách đơn, Giữ hàng 15p, Flash Sale Simulator)
        │   ├── orders/page.jsx        (Danh sách đơn hàng, Theo dõi vận đơn, Đánh giá & Q&A)
        │   └── seller/page.jsx        (Seller Central: Biểu đồ doanh thu, Cảnh báo kho, State Machine)
        └── components/
            ├── reviews/
            │   ├── RatingDistribution.jsx
            │   ├── ReviewList.jsx
            │   └── QuestionAnswerSection.jsx
            └── seller/
                ├── RevenueChart.jsx
                ├── LowStockAlertList.jsx
                └── SubOrderStateTable.jsx
```

---

## 8. Lộ Trình Triển Khai Từng Bước (Implementation Roadmap)

| Giai đoạn | Hạng mục công việc | Đầu ra kiểm chứng |
| :--- | :--- | :--- |
| **Bước 1: Shared Proto & `inventory-service`** | - Tạo thư mục `proto/` (`inventory.proto`, `order.proto`).<br>- Xây dựng `inventory-service`: DB schema, Redis Lua Scripts (`atomicMultiReserve`, `atomicMultiRelease`), Worker nhả kho 15p (ZSET + RabbitMQ DLX), gRPC Server (`:50054`) và REST API (`:4004`).<br>- Viết script `init-db.js` tạo bảng + seed 6 SKU mẫu và đồng bộ tồn kho lên Upstash Redis. | Chạy `npm run inventory:init-db` và `npm run inventory:dev` thành công; gọi `GET /api/inventory/skus` trả về danh sách SKU và tồn kho. |
| **Bước 2: `order-service` (Saga, Idempotency, Order Splitting, State Machine)** | - Xây dựng `order-service`: DB schema (`orders`, `sub_orders`, `order_items`, `order_saga_logs`, `idempotency_records`).<br>- Viết `idempotency.middleware.js` dùng Redis Lua.<br>- Viết `order.saga.js` điều phối gRPC sang `inventory-service` + tách đơn theo Seller.<br>- Viết `stateMachine.js` và các API cho Seller Central.<br>- Mở gRPC Server (`:50055`) phục vụ `CheckVerifiedPurchase`. | Đặt 1 giỏ hàng 3 món từ 2 Seller -> Tạo đúng 1 Parent Order + 2 Sub-Orders; giữ kho 15p; bấm đúp 5 lần cùng `Idempotency-Key` chỉ tạo 1 đơn. |
| **Bước 3: `review-service` (Verified Purchase, Weighted Stars, Helpful Votes, Q&A)** | - Xây dựng `review-service` (`:4006`): Kết nối MongoDB Atlas, Upstash Redis, RabbitMQ consumer (`order.delivered`) và gRPC Client tới `order-service`.<br>- Implement thuật toán tính điểm trung bình có trọng số (`Verified Purchase` $\times 1.5$), phần trăm 5 sao..1 sao, nút "Helpful" bằng Redis Set + HyperLogLog, và Q&A. | Gửi review từ tài khoản đã có đơn `DELIVERED` -> Tự động gắn nhãn `Verified Purchase`, cập nhật biểu đồ phân bổ sao; bấm "Helpful" chống trùng lặp. |
| **Bước 4: Giao diện Frontend Next.js (`/checkout`, `/orders`, `/seller`)** | - Nâng cấp trang `/checkout`: Chọn sản phẩm đa Seller, chọn địa chỉ từ Sổ địa chỉ, thanh toán với đồng hồ 15p, nút Demo Saga (Commit/Fail/Expire) và Flash Sale Simulator (50 concurrent requests).<br>- Nâng cấp trang `/orders`: Xem Parent/Sub-Orders, timeline vận đơn, viết Review & Q&A.<br>- Tạo trang `/seller` (Seller Central): Biểu đồ doanh thu, cảnh báo hết kho + Restock, chuyển trạng thái đơn hàng theo State Machine. | Toàn bộ luồng từ Đặt hàng $\rightarrow$ Tách đơn $\rightarrow$ Thanh toán $\rightarrow$ Seller đóng gói & giao hàng $\rightarrow$ Khách đánh giá Verified Purchase chạy xuyên suốt trên trình duyệt. |
| **Bước 5: Kiểm thử Tích hợp (End-to-End Verification)** | - Kiểm thử 8 kịch bản trọng tâm: Flash Sale 50-100 requests đồng thời, Hết hạn giữ hàng 15p, Idempotency Key chống trùng, Saga Rollback khi lỗi thanh toán, Tách đơn đa Seller, State Machine chặn nhảy cóc, Verified Purchase Review, và Helpful Vote deduplication. | Tất cả các bài test vượt qua 100%, dữ liệu giữa NeonDB, MongoDB Atlas và Upstash Redis nhất quán tuyệt đối. |

