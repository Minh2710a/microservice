# Hướng dẫn Deploy Full Microservices (Supabase + MongoDB Atlas + Upstash Redis + Railway + Vercel)

## Bảng cổng & Hạ tầng cho 8 Microservices + Frontend

| Thành phần | Root Directory | Port mặc định | gRPC Port | Database / Store |
| :--- | :--- | :--- | :--- | :--- |
| `frontend` | `frontend` | `3000` | — | Vercel (Next.js) |
| `auth-service` | `services/auth-service` | `4001` | — | Supabase/NeonDB + Upstash Redis |
| `catalog-service` | `services/catalog-service` | `4002` | — | MongoDB Atlas + Upstash Redis (+ R2) |
| `search-service` | `services/search-service` | `4003` | — | MongoDB Atlas Search + Upstash Redis |
| `cart-service` | `services/cart-service` | `4004` | — | Upstash Redis (+ gRPC tới Inventory) |
| `order-service` | `services/order-service` | `4005` | `50055` | Supabase/NeonDB + Upstash Redis (+ RabbitMQ) |
| `review-service` | `services/review-service` | `4006` | — | MongoDB Atlas + Upstash Redis (+ R2) |
| `notification-service` | `services/notification-service` | `4007` | — | Supabase/NeonDB (+ RabbitMQ) |
| `inventory-service` | `services/inventory-service` | `4008` | `50054` | Supabase/NeonDB + Upstash Redis (+ RabbitMQ) |

---

## Bước 1: Thiết lập Cơ sở dữ liệu
1. **Supabase (PostgreSQL)**: Tạo project mới → chạy lần lượt migration hoặc `init-db` cho các service dùng PostgreSQL (`auth-service`, `inventory-service`, `order-service`, `notification-service`). Lấy **Session Pooler URI** (cổng `5432`, host `aws-0-<region>.pooler.supabase.com` + `?sslmode=require`) cho Railway.
2. **MongoDB Atlas**: Mở Network Access `0.0.0.0/0`, lấy `MONGODB_URI`. Nếu dùng `search-service`, chạy `npm run search:seed`, `npm run search:create-index`, `npm run search:build-fbt` 1 lần.
3. **Upstash Redis**: Lấy TLS URI `rediss://default:<token>@<endpoint>.upstash.io:6379`.

---

## Bước 2: Deploy các Services lên Railway
Mỗi service tạo 1 **Service** riêng trong cùng Project Railway, chọn nhánh `main` và đặt **Root Directory** đúng theo bảng trên (mỗi thư mục service đều đã có sẵn `railway.toml` và bản sao `proto/`).

**Lưu ý quan trọng trên Railway:**
- **Port**: Nếu không đặt biến `PORT` trong Variables, Railway tự gán `PORT=8080` — tại **Settings → Networking**, đặt Target Port khớp đúng **`8080`** (hoặc đặt tường minh `PORT=4001..4008` và điền đúng số đó ở Networking).
- **CORS (`CLIENT_URL`)**: Điền chính xác URL Vercel (ví dụ `https://microservice-amazon.vercel.app`, **không thêm `/search` hay `/` ở cuối**). Có thể nhập nhiều domain cách nhau bởi dấu phẩy.
- **JWT**: `JWT_ACCESS_SECRET` ở `auth-service`, `catalog-service`, `cart-service`, `inventory-service`, `order-service`, `review-service`, `notification-service` **phải giống hệt nhau**.
- **Private Networking cho gRPC nội bộ** (dùng tên domain nội bộ Railway thay cho `localhost`):
  - `cart-service`: `INVENTORY_GRPC_URL=<inventory-service>.railway.internal:50054`, `ALLOW_CLIENT_ITEM_FALLBACK=true` (vì `catalog-service` chưa mở gRPC).
  - `order-service`: `INVENTORY_GRPC_URL=<inventory-service>.railway.internal:50054`.
  - `review-service`: `INVENTORY_GRPC_URL=<inventory-service>.railway.internal:50054`, `ORDER_GRPC_URL=<order-service>.railway.internal:50055`.

---

## Bước 3: Deploy Frontend lên Vercel
1. Import repo với **Root Directory = `frontend`** và **Production Branch = `main`**.
2. Trong **Environment Variables** (chọn Type = **`Config`**), thêm URL Railway cho các service bạn deploy:
   ```env
   NEXT_PUBLIC_AUTH_API_URL=https://<auth-domain>.up.railway.app
   NEXT_PUBLIC_CATALOG_API_URL=https://<catalog-domain>.up.railway.app
   NEXT_PUBLIC_SEARCH_API_URL=https://<search-domain>.up.railway.app
   NEXT_PUBLIC_CART_API_URL=https://<cart-domain>.up.railway.app
   NEXT_PUBLIC_ORDER_API_URL=https://<order-domain>.up.railway.app
   NEXT_PUBLIC_REVIEW_API_URL=https://<review-domain>.up.railway.app
   NEXT_PUBLIC_NOTIFICATION_API_URL=https://<notification-domain>.up.railway.app
   NEXT_PUBLIC_INVENTORY_API_URL=https://<inventory-domain>.up.railway.app
   ```
3. **Deploy / Redeploy** sau khi lưu biến môi trường, rồi kiểm tra `/health` của từng service trên Railway.
