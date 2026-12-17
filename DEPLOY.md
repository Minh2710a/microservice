# Triển khai dịch vụ thanh toán

Nhóm Commerce có thêm `payment-service` chạy trên cổng **4009**. Thêm `payment` vào `GATEWAY_SERVICES`, cấu hình khóa dùng chung `PAYMENT_INTERNAL_API_KEY` và khai báo thông tin xác thực của các cổng thanh toán trong `payment-service`. Các URL công khai để nhận kết quả thanh toán có dạng `/api/payments/*`. Xem chi tiết trong [hướng dẫn thanh toán](PAYMENT.md).

Khi triển khai chính thức, đặt `NODE_ENV=production` cho cả `order-service` và `payment-service`. Các thiết lập `staging` bên dưới chỉ dành cho bản demo hiện tại.

# Hướng dẫn Deploy Full Microservices (Supabase + MongoDB Atlas + Upstash Redis + Railway Free + Vercel)

## Kiến trúc 2 Slot Railway Free (Gateway Mode — đủ 8 Microservices)

Vì Railway gói Free giới hạn tối đa **3 service slots**, dự án cung cấp sẵn Gateway Proxy tại `scripts/gateway.mjs` và `railway.toml` ở thư mục gốc để chạy toàn bộ 8 microservices chỉ trên **2 slot Railway** (còn dư 1 slot), giữ nguyên giao tiếp gRPC nội bộ qua `127.0.0.1`:

- **Slot 1 (`Core`): `GATEWAY_SERVICES=auth,catalog,search,cart`**
  - Phục vụ `/api/auth/*`, `/api/catalog/*`, `/api/search/*`, `/api/cart/*`.
- **Slot 2 (`Commerce`): `GATEWAY_SERVICES=inventory,order,review,notification,payment`**
  - Phục vụ `/api/inventory/*`, `/api/orders/*`, `/api/reviews/*`, `/api/notifications/*`, `/internal/events`.
  - 4 dịch vụ này gọi gRPC (`127.0.0.1:50054`, `127.0.0.1:50055`) và `/internal/events` (`http://127.0.0.1:4007`) trực tiếp với nhau trong cùng container.

> Nếu tách riêng từng service trên gói trả phí, xem bảng Root Directory trong `services/<ten-service>/railway.toml`.

---

## Bước 1: Cơ sở dữ liệu (Supabase + MongoDB Atlas + Upstash Redis)
1. **Supabase (PostgreSQL)**: Tạo project → lấy **Shared pooler** (`port 5432`) + `?sslmode=require` → chạy 1 lần:
   ```bash
   npm run auth:init-db
   npm run inventory:init-db
   npm run order:init-db
   npm run notification:init-db
   ```
2. **MongoDB Atlas**: Mở Network Access `0.0.0.0/0`, lấy `MONGODB_URI`. Chạy 1 lần:
   - `search-service` (`MONGODB_DB=catalog`): `npm run search:seed`, `npm run search:create-index`, `npm run search:build-fbt`
   - `catalog-service` (`MONGODB_DB=amazon_catalog`): `npm run catalog:seed`
   - `review-service` (`MONGODB_DB=amazon_clone`): tự tạo collection/index khi chạy.
3. **Upstash Redis**: Lấy `rediss://default:<token>@<endpoint>.upstash.io:6379`.

---

## Bước 2: Setup 2 Slot trên Railway (nhánh `main`, Root Directory để trống `/`)

Với cả **Slot 1** và **Slot 2**:
- **Settings → Source → Branch**: `main`
- **Settings → Source → Root Directory**: **Xóa trống / để `/` (root repo)** để Railway dùng `railway.toml` gốc (`npm run gateway:install` + `npm start`).
- **Settings → Networking → Generate Domain**: Target Port **`8080`**.

### Slot 1 (`Core`) — Variables (Raw Editor):
```env
NODE_ENV="production"
TRUST_PROXY="1"
GATEWAY_SERVICES="auth,catalog,search,cart"
CLIENT_URL="https://microservice-amazon.vercel.app"
DATABASE_URL="<Supabase Shared Pooler URI>"
MONGODB_URI="<MongoDB Atlas URI>"
UPSTASH_REDIS_URL="<Upstash Redis URI>"
JWT_ACCESS_SECRET="<chuoi bi mat >= 32 ky tu>"
JWT_REFRESH_SECRET="<chuoi bi mat khac >= 32 ky tu>"
ALLOW_CLIENT_ITEM_FALLBACK="true"
INVENTORY_GRPC_URL="<private-domain-slot-2>.railway.internal:50054"
```

### Slot 2 (`Commerce`) — Variables (Raw Editor):
```env
NODE_ENV="production"
ORDER_NODE_ENV="staging"
PAYMENT_NODE_ENV="staging"
ENABLE_DEMO_ENDPOINTS="true"
TRUST_PROXY="1"
GATEWAY_SERVICES="inventory,order,review,notification,payment"
CLIENT_URL="https://microservice-amazon.vercel.app"
PAYMENT_PUBLIC_URL="https://<domain-slot-2>.up.railway.app"
PAYMENT_INTERNAL_API_KEY="<khóa bí mật dùng chung được tạo ngẫu nhiên, tối thiểu 32 ký tự>"
PAYMENT_SERVICE_URL="http://127.0.0.1:4009"
ORDER_SERVICE_URL="http://127.0.0.1:4005"
DATABASE_URL="<Supabase Shared Pooler URI>"
MONGODB_URI="<MongoDB Atlas URI>"
UPSTASH_REDIS_URL="<Upstash Redis URI>"
JWT_ACCESS_SECRET="<giong het Slot 1>"
```

*(Kiểm tra sau deploy: mở `https://<domain-slot-1>.up.railway.app/health` và `https://<domain-slot-2>.up.railway.app/health`, hoặc kiểm tra từng service như `/health/search`, `/health/cart`, `/api/auth/health`, `/api/orders/health`).*

---

## Bước 3: Setup Vercel (`frontend`)
1. **Production Branch = `main`**, **Root Directory = `frontend`**.
2. **Environment Variables** (Type = **`Config`**):
   - Trỏ 4 biến nhóm Core về **domain Slot 1**:
     ```env
     NEXT_PUBLIC_AUTH_API_URL=https://<domain-slot-1>.up.railway.app
     NEXT_PUBLIC_CATALOG_API_URL=https://<domain-slot-1>.up.railway.app
     NEXT_PUBLIC_SEARCH_API_URL=https://<domain-slot-1>.up.railway.app
     NEXT_PUBLIC_CART_API_URL=https://<domain-slot-1>.up.railway.app
     ```
   - Trỏ 4 biến nhóm Commerce về **domain Slot 2**:
     ```env
     NEXT_PUBLIC_ORDER_API_URL=https://<domain-slot-2>.up.railway.app
     NEXT_PUBLIC_REVIEW_API_URL=https://<domain-slot-2>.up.railway.app
     NEXT_PUBLIC_NOTIFICATION_API_URL=https://<domain-slot-2>.up.railway.app
     NEXT_PUBLIC_INVENTORY_API_URL=https://<domain-slot-2>.up.railway.app
     ```
3. Bấm **Redeploy** trên Vercel.
