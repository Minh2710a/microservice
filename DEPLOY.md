# Hướng dẫn Deploy (Supabase + Railway + Vercel)

## Kiến trúc triển khai

- **Supabase (PostgreSQL)**: Cơ sở dữ liệu cho `auth-service` (`users`, `addresses`, `seller_applications`).
- **MongoDB Atlas + Upstash Redis**: Cơ sở dữ liệu cho `search-service` và `cart-service` + session store cho `auth-service`.
- **Railway**: Triển khai 3 dịch vụ backend độc lập (`auth-service`, `search-service`, `cart-service`).
- **Vercel**: Triển khai ứng dụng Next.js (`frontend`).

---

## Bước 1: Thiết lập Supabase (PostgreSQL)

1. Tạo project mới trên [Supabase](https://supabase.com).
2. Vào **SQL Editor**, dán toàn bộ nội dung file `services/auth-service/supabase-schema.sql` và bấm **Run** (hoặc chạy local `npm run auth:init-db` với `DATABASE_URL` của Supabase).
3. Vào **Connect → Connection String → Session Pooler** (cổng `5432`, host dạng `aws-0-<region>.pooler.supabase.com`) và copy URI:
   ```text
   postgresql://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres?sslmode=require
   ```
   > Dùng **Session Pooler** thay vì Direct Connection để tương thích IPv4 từ container Railway.

---

## Bước 2: Chuẩn bị MongoDB Atlas & Upstash Redis

1. **Upstash Redis**: Tạo database Redis và lấy connection string `rediss://default:<token>@<endpoint>.upstash.io:6379`.
2. **MongoDB Atlas**:
   - Cho phép kết nối mạng (`0.0.0.0/0` trong Network Access để Railway truy cập được).
   - Nếu chưa seed dữ liệu và tạo Atlas Search index, chạy local với `.env` trỏ tới Atlas:
     ```bash
     npm run search:seed
     npm run search:create-index
     npm run search:build-fbt
     ```

---

## Bước 3: Deploy 3 Backend Services lên Railway

Tạo **1 Project** trên [Railway](https://railway.app), kết nối repo GitHub này và tạo **3 Services** từ cùng repo. Với mỗi service, vào **Settings → Source → Root Directory**, cấu hình và điền **Variables** như sau:

### 3.1. `auth-service`
- **Root Directory**: `services/auth-service`
- **Variables**:
  ```env
  NODE_ENV=production
  TRUST_PROXY=1
  CLIENT_URL=https://your-app.vercel.app
  DATABASE_URL=postgresql://postgres.<ref>:<pwd>@aws-0-<region>.pooler.supabase.com:5432/postgres?sslmode=require
  UPSTASH_REDIS_URL=rediss://default:<token>@<endpoint>.upstash.io:6379
  JWT_ACCESS_SECRET=<chuoi-bi-mat-toi-thieu-32-ky-tu>
  JWT_REFRESH_SECRET=<chuoi-bi-mat-khac-toi-thieu-32-ky-tu>
  JWT_ACCESS_EXPIRES_IN=15m
  JWT_REFRESH_EXPIRES_IN=7d
  REFRESH_REUSE_GRACE_SECONDS=10
  ```
- Vào **Settings → Networking → Generate Domain** để lấy URL (ví dụ `https://auth-service-xxx.up.railway.app`).

### 3.2. `search-service`
- **Root Directory**: `services/search-service`
- **Variables**:
  ```env
  NODE_ENV=production
  CLIENT_URL=https://your-app.vercel.app
  MONGODB_URI=mongodb+srv://<user>:<pwd>@<cluster>.mongodb.net/?retryWrites=true&w=majority
  MONGODB_DB=catalog
  MONGODB_PRODUCTS_COLLECTION=products
  ATLAS_SEARCH_INDEX=products_search
  UPSTASH_REDIS_URL=rediss://default:<token>@<endpoint>.upstash.io:6379
  TRENDING_WINDOW_SECONDS=86400
  TRENDING_TOP_N=10
  ```
- Bấm **Generate Domain** để lấy URL (ví dụ `https://search-service-xxx.up.railway.app`).

### 3.3. `cart-service`
- **Root Directory**: `services/cart-service`
- **Variables**:
  ```env
  NODE_ENV=production
  TRUST_PROXY=1
  CLIENT_URL=https://your-app.vercel.app
  UPSTASH_REDIS_URL=rediss://default:<token>@<endpoint>.upstash.io:6379
  JWT_ACCESS_SECRET=<giong-het-JWT_ACCESS_SECRET-cua-auth-service>
  GUEST_CART_TTL_SECONDS=2592000
  USER_CART_TTL_SECONDS=7776000
  GRPC_TIMEOUT_MS=2000
  ALLOW_CLIENT_ITEM_FALLBACK=true
  ```
  > Lưu ý: Đặt `ALLOW_CLIENT_ITEM_FALLBACK=true` khi chưa deploy `catalog-service` gRPC để nút **Add to cart** hoạt động trên production. Khi có `catalog-service`, bổ sung `CATALOG_GRPC_URL` và đặt lại `false`.
- Bấm **Generate Domain** để lấy URL (ví dụ `https://cart-service-xxx.up.railway.app`).

---

## Bước 4: Deploy Frontend lên Vercel

1. Truy cập [Vercel](https://vercel.com) → **Add New Project** → chọn repo GitHub.
2. Tại **Root Directory**, bấm Edit và chọn **`frontend`**.
3. Framework Preset sẽ tự nhận **Next.js**. Thêm **Environment Variables**:
   ```env
   NEXT_PUBLIC_AUTH_API_URL=https://auth-service-xxx.up.railway.app
   NEXT_PUBLIC_SEARCH_API_URL=https://search-service-xxx.up.railway.app
   NEXT_PUBLIC_CART_API_URL=https://cart-service-xxx.up.railway.app
   ```
   *(Không để dấu `/` ở cuối URL).*
4. Bấm **Deploy** và lấy domain Vercel (ví dụ `https://amazon-clone.vercel.app`).

---

## Bước 5: Cập nhật lại `CLIENT_URL` trên Railway

Quay lại Railway, cập nhật biến `CLIENT_URL` trên cả 3 services thành domain Vercel vừa nhận (có thể cách nhau bởi dấu phẩy nếu có nhiều domain, ví dụ `https://amazon-clone.vercel.app,https://custom-domain.com`) và redeploy/restart service.

### Kiểm tra nhanh sau deploy
- Truy cập `/health` của 3 domain Railway để xác nhận kết nối Supabase, MongoDB Atlas và Upstash Redis.
- Mở domain Vercel → thử `/search` (tìm kiếm, lọc facet, thêm vào giỏ), `/cart` (tăng/giảm số lượng, Save for Later), `/signup` & `/signin` (kiểm tra tự động merge giỏ Guest vào User).
