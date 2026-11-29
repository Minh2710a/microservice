# Kế Hoạch Triển Khai Chi Tiết: Phân Hệ 7, 8 & 9 (Amazon-Grade Commerce)

> **Phạm vi tài liệu:** Thiết kế kỹ thuật chi tiết (Kiến trúc, Database Schema, Redis & Lua Scripts, State Machine, REST API, SSE Real-time, Giao diện Frontend Next.js và Lộ trình kiểm thử) cho 3 tính năng mở rộng chuẩn Amazon.com:
> - **Phân hệ 7:** Hệ thống Mã giảm giá, Voucher & Flash Coupon (tích hợp Saga + Seller tự tạo mã).
> - **Phân hệ 8:** Quy trình Trả hàng, Hoàn tiền & Khiếu nại A-to-Z Guarantee (Returns State Machine).
> - **Phân hệ 9:** Trung tâm Thông báo Thời gian thực (SSE) & Theo dõi Có hàng lại (Back-in-Stock Alert).

---

## 1. Tổng Quan Kiến Trúc & Quy Hoạch Services

Để giữ kiến trúc Microservices rõ ràng nhưng không làm quá tải máy khi chạy local (chỉ thêm **1 service mới** là `notification-service`):

| Phân hệ | Nơi triển khai | Port | Storage / Tech | Lý do thiết kế |
| :--- | :--- | :---: | :--- | :--- |
| **Phân hệ 7: Voucher & Flash Coupon** | Mở rộng `order-service` | `:4005` | NeonDB + Upstash Redis (Lua) | Voucher gắn chặt với Saga đặt hàng (tính chiết khấu theo Sub-Order, giữ lượt 15 phút và hoàn lượt khi hủy/hết hạn). |
| **Phân hệ 8: Returns & A-to-Z Guarantee** | Mở rộng `order-service` + gRPC `inventory-service` | `:4005` / `:50054` | NeonDB + gRPC `ReturnStock` + `refundPayment` | Gắn trực tiếp vào `sub_orders` (`DELIVERED`), tái sử dụng luôn `ReturnStock` gRPC và `refundPayment` đã có. |
| **Phân hệ 9: Notification & Back-in-Stock** | **Mới:** `services/notification-service` | `:4007` | NeonDB + Upstash Redis + **SSE** + RabbitMQ (tùy chọn) + HTTP Internal Fallback | Tách riêng service thông báo để giữ kết nối **Server-Sent Events (SSE)** dài hạn mà không ảnh hưởng vòng đời request của `order-service` hay `inventory-service`. |

```mermaid
flowchart TB
    subgraph Frontend["Next.js Frontend (:3000)"]
        Bell["Header Notification Bell\n(SSE Real-time Stream)"]
        Checkout["/checkout\n(Áp Voucher Sàn + Shop)"]
        Product["/products/[spuId]\n(Nút Notify Me When Back in Stock)"]
        OrderDetail["/orders/[id]\n(Yêu cầu Trả hàng & A-to-Z Claim)"]
        Seller["/seller (Seller Central)\n(Tạo Voucher + Duyệt Trả hàng)"]
        Admin["/account (Admin Panel)\n(Tạo Voucher Sàn + Phân xử A-to-Z)"]
    end

    subgraph Services["Microservices"]
        Order["order-service (:4005)\nVoucher Engine + Returns + A-to-Z"]
        Inv["inventory-service (:4004 / gRPC :50054)\nRestock / Auto-Release -> Phát sự kiện"]
        Rev["review-service (:4006)\nSeller Reply / Q&A -> Phát sự kiện"]
        Notif["notification-service (:4007)\nSSE Hub + Watchlist + Inbox"]
    end

    subgraph Infra["Infrastructure"]
        Neon[("NeonDB PostgreSQL")]
        Redis[("Upstash Redis\n(Voucher Lua + Pub/Sub)")]
        MQ[["RabbitMQ (Tùy chọn)\n+ HTTP Internal Fallback"]]
    end

    Bell <-->|"EventSource (SSE)"| Notif
    Checkout --> Order
    OrderDetail --> Order
    Product --> Notif
    Seller --> Order
    Admin --> Order

    Order -->|"gRPC ReturnStock"| Inv
    Order -->|Events| MQ
    Inv -->|Events| MQ
    Rev -->|Events| MQ
    MQ --> Notif

    Order --> Neon
    Order --> Redis
    Notif --> Neon
    Notif --> Redis
```

---

## 2. Phân Hệ 7: Hệ Thống Mã Giảm Giá, Voucher & Flash Coupon

### 2.1. Quy tắc nghiệp vụ chuẩn Amazon
1. **2 tầng Voucher cộng dồn (Stackable):**
   - **Voucher của Shop (`scope = 'SELLER'`):** Do Seller tạo trong Seller Central (`/seller`). Chỉ áp dụng giảm giá trên tiền hàng (`subtotal`) của **Sub-Order thuộc đúng Seller đó**.
   - **Voucher toàn sàn (`scope = 'PLATFORM'`):** Do Admin tạo (và có sẵn 3 mã seed demo: `WELCOME50K`, `FREESHIP`, `FLASH50` giới hạn 5 lượt để test tranh chấp). Có 2 loại:
     - Giảm tiền hàng (`PERCENT` hoặc `FIXED_AMOUNT`, có trần `max_discount_amount`) $\rightarrow$ phân bổ tỷ lệ theo `subtotal` của từng Sub-Order.
     - Giảm phí vận chuyển (`FREE_SHIPPING`) $\rightarrow$ giảm trực tiếp `shipping_fee` của toàn đơn.
   - Trong 1 đơn hàng, khách có thể áp **tối đa 1 Voucher sàn + tối đa 1 Voucher cho mỗi Shop** có mặt trong giỏ hàng.
2. **Chống dùng lố lượt mã (High-Concurrency Flash Voucher):**
   - **Tầng 1 (Upstash Redis Lua Script `claimVoucher`):** Kiểm tra nguyên tử: `usage_count < usage_limit` và user chưa dùng quá `per_user_limit` (mặc định 1 lần/user). Nếu hết lượt $\rightarrow$ chặn ngay trong <1ms trước khi chạm NeonDB.
   - **Tầng 2 (NeonDB):** Khóa dòng voucher (`FOR UPDATE`) + ràng buộc `CHECK (used_count + reserved_count <= usage_limit)` + bảng `voucher_redemptions` theo dõi trạng thái `RESERVED` / `APPLIED` / `RELEASED`.
3. **Tích hợp 100% vào Saga Pattern:**
   - Khi đặt hàng (`AWAITING_PAYMENT`): Lượt voucher chuyển sang `RESERVED` (giữ 15 phút cùng tồn kho).
   - Khi thanh toán thành công (`PAID`): Chuyển `voucher_redemptions.status = 'APPLIED'`, `reserved_count - 1`, `used_count + 1`.
   - Khi thanh toán thất bại / Khách hủy / Quá 15 phút (`PAYMENT_FAILED` / `CANCELLED` / `EXPIRED`): Saga Compensating Transaction tự động **hoàn lại lượt voucher** trên cả NeonDB và Upstash Redis!

### 2.2. Database Schema (NeonDB — `order-service`)

```sql
CREATE TABLE IF NOT EXISTS vouchers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(40) UNIQUE NOT NULL,                -- VD: "FLASH50", "APPLE10" (luôn UPPERCASE)
  title VARCHAR(150) NOT NULL,
  scope VARCHAR(20) NOT NULL CHECK (scope IN ('PLATFORM', 'SELLER')),
  seller_id UUID,                                  -- NULL nếu PLATFORM, bắt buộc nếu SELLER
  seller_name VARCHAR(150),
  discount_type VARCHAR(20) NOT NULL CHECK (discount_type IN ('PERCENT', 'FIXED_AMOUNT', 'FREE_SHIPPING')),
  discount_value NUMERIC(12, 2) NOT NULL CHECK (discount_value > 0),
  max_discount_amount NUMERIC(12, 2),              -- Trần giảm tối đa cho PERCENT (VD: tối đa 500.000đ)
  min_order_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  usage_limit INT NOT NULL CHECK (usage_limit > 0),
  reserved_count INT NOT NULL DEFAULT 0 CHECK (reserved_count >= 0),
  used_count INT NOT NULL DEFAULT 0 CHECK (used_count >= 0),
  per_user_limit INT NOT NULL DEFAULT 1 CHECK (per_user_limit > 0),
  starts_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (reserved_count + used_count <= usage_limit)
);

CREATE TABLE IF NOT EXISTS voucher_redemptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  voucher_id UUID NOT NULL REFERENCES vouchers(id) ON DELETE CASCADE,
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  user_id UUID NOT NULL,
  discount_amount NUMERIC(12, 2) NOT NULL CHECK (discount_amount >= 0),
  status VARCHAR(20) NOT NULL DEFAULT 'RESERVED'
    CHECK (status IN ('RESERVED', 'APPLIED', 'RELEASED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (voucher_id, order_id)
);

CREATE INDEX IF NOT EXISTS idx_voucher_redemptions_user ON voucher_redemptions (voucher_id, user_id, status);
CREATE INDEX IF NOT EXISTS idx_voucher_redemptions_order ON voucher_redemptions (order_id);
```

### 2.3. REST API Endpoints (`order-service`)

| Method | Endpoint | Quyền | Chức năng |
| :---: | :--- | :---: | :--- |
| `GET` | `/api/orders/vouchers/available` | Public / Auth | Danh sách voucher đang hoạt động (kèm số lượt còn lại, tách nhóm Sàn & từng Shop) để khách bấm **"Clip / Apply"** ngay tại `/checkout`. |
| `POST` | `/api/orders/vouchers/preview` | Auth | Nhận `{ items, voucher_codes: [...] }` $\rightarrow$ Tính trước chính xác số tiền được giảm của từng mã, báo rõ mã nào hợp lệ / không đủ điều kiện. |
| `POST` | `/api/orders/checkout` *(Mở rộng)* | Auth | Nhận thêm `voucher_codes?: string[]`. Chạy bước `RESERVE_VOUCHERS` trong Saga, lưu `discount_amount` lên `orders`, hoàn lượt khi hủy/thất bại/hết hạn. |
| `GET` | `/api/orders/seller/vouchers` | `seller`, `admin` | Danh sách voucher do Seller (hoặc Admin) quản lý kèm thống kê `used_count / usage_limit`. |
| `POST` | `/api/orders/seller/vouchers` | `seller`, `admin` | Tạo voucher mới (Seller tạo `SELLER` scope, Admin tạo `PLATFORM` scope). |
| `PATCH` | `/api/orders/seller/vouchers/:id/toggle` | `seller`, `admin` | Bật/tắt (`is_active`) một mã giảm giá. |

---

## 3. Phân Hệ 8: Quy Trình Trả Hàng, Hoàn Tiền & A-to-Z Guarantee

### 3.1. Return State Machine Nghiêm Ngặt

```mermaid
stateDiagram-v2
    [*] --> REQUESTED: Khách gửi yêu cầu trả hàng\n(Chỉ khi Sub-Order = DELIVERED & trong 14 ngày)

    REQUESTED --> APPROVED: Seller đồng ý (Sinh mã nhãn RMA)
    REQUESTED --> REJECTED: Seller từ chối (Bắt buộc ghi lý do)

    APPROVED --> SHIPPED_BACK: Khách gửi hàng trả (Nhập mã vận đơn trả)
    SHIPPED_BACK --> RECEIVED: Seller xác nhận đã nhận lại hàng\n(Tùy chọn: hàng còn nguyên vẹn -> gRPC ReturnStock)
    RECEIVED --> REFUNDED: Tự động hoàn tiền (refundPayment)

    REJECTED --> DISPUTED: Khách mở khiếu nại A-to-Z Guarantee
    DISPUTED --> REFUNDED: Admin phán quyết KHÁCH THẮNG (Cưỡng chế hoàn tiền)
    DISPUTED --> CLOSED_DENIED: Admin phán quyết SELLER THẮNG (Đóng khiếu nại)

    REFUNDED --> [*]
    CLOSED_DENIED --> [*]
```

### 3.2. Database Schema (NeonDB — `order-service`)

```sql
CREATE TABLE IF NOT EXISTS return_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rma_code VARCHAR(32) UNIQUE NOT NULL,            -- VD: "RMA-20261129-4A9C"
  sub_order_id UUID NOT NULL REFERENCES sub_orders(id) ON DELETE CASCADE,
  parent_order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  user_id UUID NOT NULL,
  seller_id UUID NOT NULL,
  reason_code VARCHAR(40) NOT NULL
    CHECK (reason_code IN ('DAMAGED', 'WRONG_ITEM', 'NOT_AS_DESCRIBED', 'MISSING_PARTS', 'CHANGED_MIND')),
  description TEXT NOT NULL,
  evidence_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
  status VARCHAR(25) NOT NULL DEFAULT 'REQUESTED'
    CHECK (status IN ('REQUESTED', 'APPROVED', 'REJECTED', 'SHIPPED_BACK', 'RECEIVED', 'REFUNDED', 'DISPUTED', 'CLOSED_DENIED')),
  refund_amount NUMERIC(12, 2) NOT NULL CHECK (refund_amount >= 0),
  refund_status VARCHAR(25),                       -- REFUNDED | REFUND_PENDING
  refund_id VARCHAR(120),
  restock_items BOOLEAN NOT NULL DEFAULT FALSE,    -- Seller tick nếu hàng trả về còn nguyên vẹn -> gRPC ReturnStock
  return_carrier VARCHAR(100),
  return_tracking_number VARCHAR(100),
  seller_note TEXT,
  dispute_reason TEXT,
  admin_note TEXT,
  resolved_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Mỗi Sub-Order chỉ có tối đa 1 yêu cầu trả hàng đang hoạt động
CREATE UNIQUE INDEX IF NOT EXISTS uq_returns_one_per_sub_order
  ON return_requests (sub_order_id);
CREATE INDEX IF NOT EXISTS idx_returns_user ON return_requests (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_returns_seller ON return_requests (seller_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_returns_disputed ON return_requests (status, created_at ASC) WHERE status = 'DISPUTED';
```

### 3.3. REST API Endpoints (`order-service`)

| Method | Endpoint | Quyền | Chức năng |
| :---: | :--- | :---: | :--- |
| `POST` | `/api/orders/returns` | Customer | Tạo yêu cầu trả hàng `{ sub_order_id, reason_code, description, evidence_urls }` (kiểm tra `status = 'DELIVERED'` và trong hạn 14 ngày). |
| `GET` | `/api/orders/returns/my` | Customer | Danh sách các yêu cầu trả hàng của tôi. |
| `PATCH` | `/api/orders/returns/:id/ship` | Customer | Khách cập nhật `{ carrier, tracking_number }` khi gửi hàng hoàn trả (`APPROVED` $\rightarrow$ `SHIPPED_BACK`). |
| `POST` | `/api/orders/returns/:id/dispute` | Customer | Mở khiếu nại **A-to-Z Guarantee** (`REJECTED` $\rightarrow$ `DISPUTED`) kèm `{ dispute_reason }`. |
| `GET` | `/api/orders/seller/returns` | `seller`, `admin` | Danh sách yêu cầu trả hàng gửi tới Shop. |
| `PATCH` | `/api/orders/seller/returns/:id/decision` | `seller`, `admin` | Seller duyệt (`APPROVED`) hoặc từ chối (`REJECTED`, bắt buộc có `note`). |
| `POST` | `/api/orders/seller/returns/:id/receive` | `seller`, `admin` | Seller xác nhận đã nhận lại hàng (`SHIPPED_BACK` $\rightarrow$ `RECEIVED` $\rightarrow$ `REFUNDED`), kèm `{ restock_items: true/false }` để tự gọi gRPC `ReturnStock` + `refundPayment`. |
| `GET` | `/api/orders/admin/disputes` | `admin` | Danh sách khiếu nại A-to-Z đang chờ Admin phân xử (`status = 'DISPUTED'`). |
| `POST` | `/api/orders/admin/disputes/:id/resolve` | `admin` | Admin phán quyết `{ decision: 'refund_customer' | 'deny_claim', note }`. |

---

## 4. Phân Hệ 9: Trung Tâm Thông Báo Thời Gian Thực (SSE) & Back-in-Stock Alert

### 4.1. Kiến trúc `notification-service` (Port `4007`)
- **Nhận sự kiện kép (Dual Event Ingestion):**
  1. **RabbitMQ Consumer** (khi có `RABBITMQ_URL`): lắng nghe exchange `x.domain.events` với wildcard `#` (`order.*`, `return.*`, `inventory.*`, `review.*`, `qa.*`).
  2. **HTTP Internal Endpoint** (`POST /internal/events`, xác thực bằng `x-internal-key` tùy chọn): các service (`order-service`, `inventory-service`, `review-service`) tự động gửi fire-and-forget khi không cấu hình RabbitMQ $\rightarrow$ đảm bảo **real-time chạy mượt 100% ở local không cần RabbitMQ**.
- **Đẩy thông báo thời gian thực (SSE Hub):**
  - Endpoint `GET /api/notifications/stream?token=<accessToken>` (vì `EventSource` chuẩn trình duyệt không gửi được custom `Authorization` header, nên xác thực qua query token ngắn hạn 15m hoặc fetch-stream).
  - Giữ Map `connections: Map<userId, Set<res>>` trên RAM + gửi heartbeat `: ping\n\n` mỗi 25 giây để giữ kết nối không bị proxy ngắt.
  - Khi có thông báo mới lưu vào NeonDB $\rightarrow$ đẩy ngay event `data: <json>\n\n` xuống tất cả tab trình duyệt đang mở của `userId` đó!
- **Back-in-Stock Watchlist:**
  - Khi 1 SKU hết hàng (`available_stock === 0`), khách bấm **"Notify me when back in stock"** trên `/products/[spuId]` hoặc `/checkout`.
  - Ngay khi `inventory-service` thực hiện **Restock** hoặc **Release/Expire Reservation** khiến `available_stock` tăng từ `0` lên `> 0`, `inventory-service` phát sự kiện `inventory.back_in_stock` `{ skuId, spuId, productTitle, variantLabel, availableStock }`.
  - `notification-service` truy vấn toàn bộ `stock_watches` đang `status = 'WAITING'` của `sku_id` đó, tạo thông báo `BACK_IN_STOCK` đẩy SSE tức thì tới từng khách, và chuyển watch sang `NOTIFIED` (chống gửi lặp!).

### 4.2. Database Schema (NeonDB — `notification-service`)

```sql
CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  type VARCHAR(40) NOT NULL,                       -- ORDER_PAID | ORDER_STATUS | RETURN_UPDATE | A_TO_Z | BACK_IN_STOCK | LOW_STOCK | REVIEW_REPLY | QA_ANSWER
  title VARCHAR(200) NOT NULL,
  body TEXT NOT NULL,
  link VARCHAR(255),                               -- VD: "/orders/<id>", "/products/<spuId>", "/seller"
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  dedupe_key VARCHAR(120),                         -- Chống gửi trùng thông báo giống hệt nhau
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications (user_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS uq_notifications_dedupe
  ON notifications (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS stock_watches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  sku_id VARCHAR(64) NOT NULL,
  spu_id VARCHAR(64) NOT NULL,
  product_title VARCHAR(255) NOT NULL,
  variant_label VARCHAR(150),
  status VARCHAR(20) NOT NULL DEFAULT 'WAITING' CHECK (status IN ('WAITING', 'NOTIFIED')),
  notified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, sku_id)
);

CREATE INDEX IF NOT EXISTS idx_stock_watches_sku ON stock_watches (sku_id) WHERE status = 'WAITING';
```

### 4.3. REST & SSE Endpoints (`notification-service` — `:4007`)

| Method | Endpoint | Quyền | Chức năng |
| :---: | :--- | :---: | :--- |
| `GET` | `/api/notifications/stream?token=...` | Auth (JWT) | Kết nối **SSE** nhận thông báo mới theo thời gian thực. |
| `GET` | `/api/notifications?limit=20` | Auth | Lấy danh sách thông báo gần nhất + `unread_count`. |
| `PATCH` | `/api/notifications/:id/read` | Auth | Đánh dấu 1 thông báo là đã đọc. |
| `POST` | `/api/notifications/read-all` | Auth | Đánh dấu toàn bộ thông báo là đã đọc. |
| `GET` | `/api/notifications/watches` | Auth | Danh sách các SKU tôi đang theo dõi có hàng lại. |
| `POST` | `/api/notifications/watches` | Auth | Đăng ký nhận thông báo khi SKU có hàng lại (`{ sku_id, spu_id, product_title, variant_label }`). |
| `DELETE` | `/api/notifications/watches/:skuId` | Auth | Hủy theo dõi SKU. |
| `POST` | `/internal/events` | Internal Key | Nhận sự kiện từ `order-service`, `inventory-service`, `review-service` khi chạy không có RabbitMQ. |

---

## 5. Thiết Kế Giao Diện Frontend (Next.js)

1. **Header Notification Bell (`NotificationBell.jsx` — gắn vào thanh điều hướng chung):**
   - Biểu tượng chuông kèm badge đỏ hiển thị số thông báo chưa đọc (`unread_count`).
   - Kết nối SSE tự động ngay khi đăng nhập; có toast/dropdown hiển thị thông báo mới theo thời gian thực, bấm vào sẽ đánh dấu đã đọc và điều hướng thẳng tới `/orders/[id]`, `/products/[spuId]`, hoặc `/seller`.
2. **Nâng cấp `/checkout` (Voucher & Flash Coupon):**
   - Khu vực **"Vouchers & Promo codes"**: ô nhập mã + danh sách voucher khả dụng (Sàn + Shop) bấm 1 click để áp dụng.
   - Gọi `/api/orders/vouchers/preview` để hiển thị dòng **Discount (`-xxx ₫`)** theo thời gian thực ngay trong Order Summary trước khi bấm Đặt hàng.
3. **Nâng cấp `/products/[spuId]` (Back-in-Stock Watchlist):**
   - Với các biến thể có `available_stock === 0` (`Sold out`), hiện nút **"🔔 Notify me when back in stock"** / **"✓ Watching (click to cancel)"**.
4. **Nâng cấp `/orders/[id]` (Returns & A-to-Z Guarantee):**
   - Trên mỗi Sub-Order ở trạng thái `DELIVERED`, hiện nút **"Return or replace items"** mở form chọn lý do + dán link ảnh minh chứng.
   - Hiển thị thẻ trạng thái yêu cầu trả hàng (`RMA code`, tiến trình, ô nhập mã vận đơn gửi trả khi `APPROVED`, nút **"File A-to-Z Guarantee claim"** nếu Seller từ chối `REJECTED`).
5. **Nâng cấp `/seller` (Seller Central):**
   - Thêm bảng **"Shop Vouchers"** (tạo mã giảm giá mới cho shop, xem số lượt đã dùng, bật/tắt).
   - Thêm bảng **"Return Requests"** (duyệt/từ chối yêu cầu trả hàng, xác nhận nhận lại hàng kèm checkbox *"Hàng còn nguyên vẹn — nhập lại kho"*).
6. **Nâng cấp `/account` (Admin Panel):**
   - Khi đăng nhập bằng `admin`, ngoài bảng duyệt hồ sơ Seller có thêm bảng **"A-to-Z Guarantee Disputes"** (phân xử hoàn tiền cho khách hoặc từ chối khiếu nại) và **"Platform Vouchers"** (tạo mã toàn sàn / Freeship).

---

## 6. Lộ Trình Implement (4 Bước Rõ Ràng)

1. **Bước 1 — Phân hệ 7 (Vouchers & Flash Coupon):**
   - Mở rộng `order-service`: SQL migration + seed 3 voucher mẫu (`WELCOME50K`, `FREESHIP`, `FLASH50`), Redis Lua `claimVoucher` / `releaseVoucher`, tích hợp Saga `placeOrder` / `handlePaymentResult` / `cancelOrder` / `expireOrder`, thêm `voucher.controller.js` + routes.
2. **Bước 2 — Phân hệ 8 (Returns & A-to-Z Guarantee):**
   - Mở rộng `order-service`: SQL bảng `return_requests`, `return.stateMachine.js`, `return.controller.js` (kết nối gRPC `ReturnStock` + `refundPayment`) + routes cho Customer, Seller và Admin.
3. **Bước 3 — Phân hệ 9 (`notification-service` + Event Hooks):**
   - Khởi tạo `services/notification-service` (`:4007`): DB schema (`notifications`, `stock_watches`), SSE Hub, RabbitMQ + HTTP Internal Event receiver, Back-in-Stock matcher.
   - Gắn emitter nhẹ (fire-and-forget, không bao giờ làm chậm hay lỗi luồng chính) vào `order-service`, `inventory-service`, `review-service`.
4. **Bước 4 — Giao diện Frontend & Kiểm thử:**
   - Xây dựng `NotificationBell.jsx`, cập nhật `/checkout`, `/products/[spuId]`, `/orders/[id]`, `/seller`, `/account`.
   - Kiểm tra cú pháp toàn bộ services, viết unit test cho Voucher Engine + Return State Machine + Notification deduplication, và chạy `next build`.
