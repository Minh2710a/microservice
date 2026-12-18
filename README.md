# Amazon Clone Microservices

The storefront uses **QR payment** for every new order. The buyer scans the QR code with a phone camera on any Internet connection. The code opens `/amazon-clone/checkout/payment/<sessionId>` over HTTPS. The page shows the buyer, products, quantities, shipping, discounts and total in VND. All payment screens use English.

**Payment scope.** Confirming updates the order and commits inventory. Cancelling releases the reservation and vouchers. No bank transfer, card charge or external settlement takes place. A `PAID` status records the buyer's confirmation and does not establish receipt of funds.

## Run checkout locally

Use Node.js 24, npm, PostgreSQL and Redis. From the project root, run `npm run install:all`. Configure the services in the table below using their `.env.example` files. Share `JWT_ACCESS_SECRET` across auth, inventory, cart and order. Use the same private `PAYMENT_INTERNAL_API_KEY` for order and payment. For mobile payment, follow the [public HTTPS setup](PAYMENT.md#access-from-a-phone) before creating the order.

Run these commands once, including the order migration when upgrading an existing installation.

```sh
npm run auth:init-db
npm run inventory:init-db
npm run order:init-db
```

Start each process in its own terminal.

| Service | Command | HTTP port |
|---|---|---|
| Accounts and addresses | `npm run auth:dev` | 4001 |
| Inventory | `npm run inventory:dev` | 4008 |
| Cart | `npm run cart:dev` | 4004 |
| QR payment | `npm run payment:dev` | 4009 |
| Orders | `npm run order:dev` | 4005 |
| Storefront | `npm run frontend:dev` | 3000 |

1. [Sign up](http://localhost:3000/signup), add a delivery address under **Your account** and add a product to the cart.
2. Open [Checkout](http://localhost:3000/checkout) and click **Place order**.
3. Scan the QR code with the phone camera. Check the order and select **Confirm payment** or **Cancel payment**.
4. Watch the order page update automatically. The default reservation lasts 15 minutes.

Run `npm run payment:test` for automated coverage. See [QR payment configuration](PAYMENT.md), [catalog setup](CATALOG.md) and [deployment](DEPLOY.md) for details.

---

## Authentication reference

## 1. Cấu Trúc Dự Án (Project Structure)

```text
./
├── package.json                       # Root script tiện ích
├── README.md
├── services/
│   └── auth-service/                  # Express.js (Chạy ở port 4001)
│       ├── .env                       # Cấu hình môi trường (NeonDB, Upstash Redis, JWT)
│       ├── .env.example
│       ├── package.json
│       └── src/
│           ├── index.js               # Entry point Express, cấu hình CORS & Cookie Parser
│           ├── config/
│           │   ├── db.js              # Kết nối NeonDB qua thư viện pg (Pool)
│           │   └── redis.js           # Kết nối Upstash Redis qua ioredis
│           ├── controllers/
│           │   └── auth.controller.js # Xử lý signup, signin, signout, refresh, getCurrentUser
│           ├── middleware/
│           │   └── auth.middleware.js # Middleware xác thực Bearer accessToken
│           ├── routes/
│           │   └── auth.routes.js     # Định tuyến /api/auth/*
│           └── scripts/
│               └── init-db.js         # Migration tạo bảng users trên NeonDB
└── frontend/                          # Next.js App Router (Chạy ở port 3000)
    ├── .env.local                     # Biến môi trường frontend (NEXT_PUBLIC_AUTH_API_URL)
    ├── .env.local.example
    ├── package.json
    └── src/
        ├── middleware.js              # Next.js Middleware chặn /orders và /checkout
        ├── components/
        │   └── AmazonLogo.jsx         # Logo Amazon phong cách SVG
        ├── context/
        │   └── AuthContext.jsx        # Quản lý state đăng nhập toàn ứng dụng
        ├── lib/
        │   └── axios.js               # Axios instance (withCredentials, Interceptors auto-refresh)
        └── app/
            ├── globals.css            # Pure CSS Design System phong cách Amazon
            ├── layout.jsx             # Root layout bao bọc bởi AuthProvider
            ├── page.jsx               # Trang chủ hiển thị trạng thái và test API
            ├── (auth)/
            │   ├── auth.module.css    # CSS Modules cho form đăng nhập/đăng ký Amazon
            │   ├── signin/page.jsx    # Trang /signin chuẩn style Amazon
            │   └── signup/page.jsx    # Trang /signup chuẩn style Amazon
            ├── orders/page.jsx        # Trang /orders được bảo vệ bởi middleware
            └── checkout/page.jsx      # Trang /checkout được bảo vệ bởi middleware
```

---

## 2. Cài Đặt và Cấu Hình Môi Trường

### Yêu cầu môi trường

- **Node.js 20.9+** (Next.js 16 yêu cầu), kèm `npm`.
- Tài khoản **[Neon](https://neon.tech)** (PostgreSQL) để lấy `DATABASE_URL`.
- Tài khoản **[Upstash](https://upstash.com)** (Redis) để lấy `UPSTASH_REDIS_URL`.

### Bước 1: Cài đặt dependencies

Chạy lần lượt tại thư mục gốc của dự án:

```bash
npm install
npm --prefix services/auth-service install
npm --prefix frontend install
```

### Bước 2: Tạo file môi trường từ file mẫu

Các file `.env` và `.env.local` bị `.gitignore` bỏ qua nên không có sẵn sau khi clone, cần copy từ file mẫu:

```bash
# macOS / Linux / Git Bash
cp services/auth-service/.env.example services/auth-service/.env
cp frontend/.env.local.example frontend/.env.local
```

```powershell
# Windows PowerShell
Copy-Item services/auth-service/.env.example services/auth-service/.env
Copy-Item frontend/.env.local.example frontend/.env.local
```

`frontend/.env.local` giữ nguyên giá trị mặc định (`NEXT_PUBLIC_AUTH_API_URL=http://localhost:4001`) nếu chạy local.

### Bước 3: Điền thông tin vào `services/auth-service/.env`

Mở file `services/auth-service/.env` và cập nhật thông tin thực tế của bạn:

```env
PORT=4001
NODE_ENV=development
CLIENT_URL=http://localhost:3000

# 1. NeonDB (PostgreSQL)
# Lấy từ dashboard của Neon.tech (nhớ giữ nguyên ?sslmode=require)
DATABASE_URL=postgresql://[user]:[password]@[endpoint].neon.tech/neondb?sslmode=require

# 2. Upstash Redis
# Lấy từ console của Upstash (chọn Node.js / ioredis connection string có tiền tố rediss://)
UPSTASH_REDIS_URL=rediss://default:[token]@[endpoint].upstash.io:6379

# 3. JWT Secrets
JWT_ACCESS_SECRET=super_secret_access_jwt_key_amazon_clone_min_32_chars
JWT_REFRESH_SECRET=super_secret_refresh_jwt_key_amazon_clone_min_32_chars
JWT_ACCESS_EXPIRES_IN=15m
JWT_REFRESH_EXPIRES_IN=7d
```

### Bước 4: Khởi tạo bảng `users` trên NeonDB

Chạy lệnh sau tại thư mục gốc:

```bash
npm run auth:init-db
```

Hoặc chạy trực tiếp trong `services/auth-service`:
```bash
cd services/auth-service
node src/scripts/init-db.js
```

Lệnh này sẽ tự động chạy câu lệnh SQL:
```sql
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    full_name VARCHAR(255) NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(50) DEFAULT 'customer',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_users_email ON users (email);
```

---

## 3. Chạy riêng phần đăng nhập (2 terminal)

### Terminal 1: Chạy Backend `auth-service` (Port 4001)
```bash
npm run auth:dev
```
Backend sẽ khởi chạy tại: `http://localhost:4001` và kiểm tra kết nối với NeonDB & Upstash Redis.

### Terminal 2: Chạy Frontend Next.js (Port 3000)
```bash
npm run frontend:dev
```
Frontend sẽ khởi chạy tại: `http://localhost:3000`.

---

## 4. Chi Tiết API Endpoints (Express.js)

| Phương thức | Endpoint | Yêu cầu xác thực | Mô tả |
|---|---|---|---|
| `POST` | `/api/auth/signup` | Public | Đăng ký tài khoản mới, kiểm tra trùng email, hash bcrypt, lưu vào NeonDB |
| `POST` | `/api/auth/signin` | Public | Đăng nhập, trả về `accessToken` (15m), lưu `refreshToken` vào Upstash Redis (`auth:rt:<userId>`, TTL 7 ngày) và set `httpOnly` Cookie |
| `POST` | `/api/auth/refresh` | Cookie | Đọc `refreshToken` từ cookie, kiểm tra với Upstash Redis và cấp `accessToken` mới |
| `POST` | `/api/auth/signout` | Cookie | Xóa key `auth:rt:<userId>` trên Upstash Redis và xóa cookie |
| `GET` | `/api/auth/me` | Bearer Token | Lấy thông tin user hiện tại qua middleware xác thực |
| `GET` | `/api/auth/health` | Public | Kiểm tra trạng thái kết nối của NeonDB và Upstash Redis |

---

## 5. Frontend & Next.js Middleware Flow

1. **Giao diện chuẩn Amazon**:
   - Logo Amazon với đường cong miệng cười màu cam `#FF9900`.
   - Khung thẻ giữa màu trắng có viền `#d5d9d9` và bo góc 8px.
   - Nút bấm chính màu vàng Amazon (`#ffd814`, hover `#f7ca00`).
   - Hiệu ứng focus input có quầng cam sáng (`box-shadow: 0 0 3px 2px rgba(228, 121, 17, 0.5)`).
   - Hộp báo lỗi Amazon "There was a problem" với icon cảnh báo màu đỏ.

2. **Axios Interceptor tự động refresh**:
   - `src/lib/axios.js` tự động gắn `Authorization: Bearer <accessToken>`.
   - Khi API trả về mã lỗi `401 Unauthorized`, interceptor tự động xếp hàng các request đồng thời, gọi `POST /api/auth/refresh` (cookie `httpOnly` được gửi tự động nhờ `withCredentials: true`), cập nhật token mới vào bộ nhớ và retry request gốc một cách trong suốt.

3. **Next.js Route Protection (`src/middleware.js`)**:
   - Kiểm tra các route `/orders` và `/checkout`.
   - Nếu chưa đăng nhập: tự động điều hướng sang `/signin?redirect=/orders` (hoặc `/checkout`).
   - Sau khi người dùng đăng nhập thành công, hệ thống tự động đưa người dùng trở lại đúng trang mục tiêu ban đầu.
