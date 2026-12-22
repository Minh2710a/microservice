# Amazon Clone với kiến trúc microservice

Cửa hàng sử dụng **thanh toán bằng mã QR** cho tất cả đơn hàng mới. Người mua dùng camera điện thoại để quét mã QR qua bất kỳ kết nối Internet nào. Mã QR mở đường dẫn `/amazon-clone/checkout/payment/<sessionId>` qua HTTPS. Trang thanh toán hiển thị tên người mua, sản phẩm, số lượng, phí vận chuyển, các khoản giảm giá và tổng tiền bằng VND. Toàn bộ giao diện thanh toán sử dụng tiếng Anh.

**Đây là tính năng mô phỏng thanh toán.** Khi người mua xác nhận, hệ thống cập nhật đơn hàng và trừ số lượng hàng đã giữ trong kho. Nếu người mua hủy, hệ thống trả lại số hàng và mã giảm giá đã giữ. Hệ thống không chuyển khoản, không trừ tiền từ thẻ và không xử lý giao dịch qua bên thứ ba. Trạng thái `PAID` chỉ ghi nhận thao tác xác nhận của người mua, không chứng minh người bán đã nhận tiền.

<a id="run-checkout-locally"></a>

## Chạy quy trình đặt hàng và thanh toán trên máy cá nhân

Chuẩn bị Node.js 24, npm, PostgreSQL và Redis. Từ thư mục gốc của dự án, chạy `npm run install:all` để cài đặt các thư viện.

- Cấu hình các dịch vụ trong bảng bên dưới theo tệp `.env.example` của từng dịch vụ.
- Dùng cùng một giá trị `JWT_ACCESS_SECRET` cho các dịch vụ xác thực, kho hàng, giỏ hàng và đơn hàng.
- Dùng chung khóa bí mật `PAYMENT_INTERNAL_API_KEY` cho dịch vụ đơn hàng và dịch vụ thanh toán.
- Nếu muốn quét mã bằng điện thoại, hãy [thiết lập địa chỉ HTTPS công khai](PAYMENT.md#access-from-a-phone) trước khi tạo đơn hàng.

Chạy các lệnh sau một lần để khởi tạo cơ sở dữ liệu. Nếu đang nâng cấp hệ thống đã cài đặt, hãy chạy cả `npm run order:init-db` để cập nhật cấu trúc dữ liệu đơn hàng.

```sh
npm run auth:init-db
npm run inventory:init-db
npm run order:init-db
```

Mở một cửa sổ dòng lệnh riêng cho từng dịch vụ và chạy lệnh tương ứng từ thư mục gốc.

| Dịch vụ | Lệnh khởi động | Cổng HTTP |
|---|---|---|
| Tài khoản và địa chỉ | `npm run auth:dev` | 4001 |
| Kho hàng | `npm run inventory:dev` | 4008 |
| Giỏ hàng | `npm run cart:dev` | 4004 |
| Thanh toán bằng mã QR | `npm run payment:dev` | 4009 |
| Đơn hàng | `npm run order:dev` | 4005 |
| Giao diện cửa hàng | `npm run frontend:dev` | 3000 |

### Thử đặt hàng và thanh toán

1. [Đăng ký tài khoản](http://localhost:3000/signup), thêm địa chỉ giao hàng trong mục **Your account** rồi thêm sản phẩm vào giỏ hàng.
2. Mở [trang thanh toán](http://localhost:3000/checkout) và nhấn **Place order** để đặt hàng.
3. Dùng camera điện thoại quét mã QR. Kiểm tra đơn hàng rồi chọn **Confirm payment** để xác nhận hoặc **Cancel payment** để hủy.
4. Theo dõi trạng thái tự động cập nhật trên trang đơn hàng. Mặc định, hệ thống giữ hàng trong 15 phút.

Chạy `npm run payment:test` để kiểm thử tự động. Xem thêm hướng dẫn [cấu hình thanh toán bằng mã QR](PAYMENT.md), [thiết lập danh mục sản phẩm](CATALOG.md) và [triển khai hệ thống](DEPLOY.md).

---

## Hướng dẫn cấu hình và sử dụng dịch vụ xác thực

### 1. Cấu trúc thư mục liên quan đến xác thực

```text
./
├── package.json                       # Các lệnh tiện ích chạy từ thư mục gốc
├── README.md
├── services/
│   └── auth-service/                  # Dịch vụ Express.js chạy trên cổng 4001
│       ├── .env                       # Cấu hình NeonDB, Upstash Redis và JWT
│       ├── .env.example
│       ├── package.json
│       └── src/
│           ├── index.js               # Khởi tạo Express, cấu hình CORS và đọc cookie
│           ├── config/
│           │   ├── db.js              # Quản lý nhóm kết nối NeonDB bằng pg
│           │   └── redis.js           # Kết nối Upstash Redis bằng ioredis
│           ├── controllers/
│           │   └── auth.controller.js # Xử lý đăng ký, đăng nhập, đăng xuất, làm mới phiên và lấy thông tin người dùng
│           ├── middleware/
│           │   └── auth.middleware.js # Xác thực mã truy cập theo cơ chế Bearer
│           ├── routes/
│           │   └── auth.routes.js     # Định tuyến các yêu cầu đến /api/auth/*
│           └── scripts/
│               └── init-db.js         # Khởi tạo bảng users trên NeonDB
└── frontend/                          # Giao diện Next.js App Router chạy trên cổng 3000
    ├── .env.local                     # Biến môi trường NEXT_PUBLIC_AUTH_API_URL
    ├── .env.local.example
    ├── package.json
    └── src/
        ├── middleware.js              # Kiểm tra phiên khi truy cập /orders, /account và /seller
        ├── components/
        │   └── AmazonLogo.jsx         # Biểu trưng Amazon ở định dạng SVG
        ├── context/
        │   └── AuthContext.jsx        # Quản lý trạng thái đăng nhập trên toàn ứng dụng
        ├── lib/
        │   └── axios.js               # Cấu hình Axios để gửi cookie và tự động làm mới mã truy cập
        └── app/
            ├── globals.css            # Định dạng chung cho giao diện theo phong cách Amazon
            ├── layout.jsx             # Bố cục gốc tích hợp AuthProvider
            ├── page.jsx               # Trang chủ
            ├── (auth)/
            │   ├── auth.module.css    # Định dạng biểu mẫu đăng nhập và đăng ký
            │   ├── signin/page.jsx    # Trang đăng nhập /signin
            │   └── signup/page.jsx    # Trang đăng ký /signup
            ├── orders/page.jsx        # Trang đơn hàng /orders
            └── checkout/page.jsx      # Trang thanh toán /checkout
```

### 2. Cài đặt và cấu hình môi trường

#### Yêu cầu

- **Node.js 20.9 trở lên** theo yêu cầu của Next.js 16, kèm theo `npm`.
- Tài khoản [Neon](https://neon.tech) để lấy chuỗi kết nối PostgreSQL (`DATABASE_URL`).
- Tài khoản [Upstash](https://upstash.com) để lấy chuỗi kết nối Redis (`UPSTASH_REDIS_URL`).

#### Bước 1. Cài đặt các thư viện

Chạy lần lượt các lệnh sau tại thư mục gốc của dự án.

```bash
npm install
npm --prefix services/auth-service install
npm --prefix frontend install
```

#### Bước 2. Tạo tệp cấu hình môi trường từ tệp mẫu

Git bỏ qua các tệp `.env` và `.env.local` theo cấu hình trong `.gitignore`. Sau khi tải mã nguồn về máy, hãy sao chép các tệp mẫu bằng lệnh phù hợp với môi trường của bạn.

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

Khi chạy trên máy cá nhân, bạn có thể giữ nguyên giá trị mặc định `NEXT_PUBLIC_AUTH_API_URL=http://localhost:4001` trong `frontend/.env.local`.

#### Bước 3. Cấu hình dịch vụ xác thực

Mở `services/auth-service/.env` và thay các giá trị mẫu bằng thông tin kết nối và khóa bí mật của bạn.

```env
PORT=4001
NODE_ENV=development
CLIENT_URL=http://localhost:3000

# 1. NeonDB (PostgreSQL)
# Sao chép chuỗi kết nối từ bảng điều khiển Neon và giữ nguyên ?sslmode=require
DATABASE_URL=postgresql://[user]:[password]@[endpoint].neon.tech/neondb?sslmode=require

# 2. Upstash Redis
# Trong bảng điều khiển Upstash, chọn Node.js / ioredis và sao chép chuỗi bắt đầu bằng rediss://
UPSTASH_REDIS_URL=rediss://default:[token]@[endpoint].upstash.io:6379

# 3. Khóa bí mật và thời hạn hiệu lực của JWT
JWT_ACCESS_SECRET=super_secret_access_jwt_key_amazon_clone_min_32_chars
JWT_REFRESH_SECRET=super_secret_refresh_jwt_key_amazon_clone_min_32_chars
JWT_ACCESS_EXPIRES_IN=15m
JWT_REFRESH_EXPIRES_IN=7d
```

#### Bước 4. Khởi tạo bảng `users` trên NeonDB

Tại thư mục gốc, chạy lệnh sau.

```bash
npm run auth:init-db
```

Bạn cũng có thể chuyển vào thư mục `services/auth-service` và chạy trực tiếp tệp khởi tạo.

```bash
cd services/auth-service
node src/scripts/init-db.js
```

Đoạn SQL sau minh họa cách khởi tạo bảng `users` và chỉ mục cho cột `email`.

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

### 3. Chạy riêng chức năng đăng nhập

Mở hai cửa sổ dòng lệnh tại thư mục gốc của dự án.

**Cửa sổ thứ nhất** chạy dịch vụ xác thực trên cổng 4001.

```bash
npm run auth:dev
```

Dịch vụ khởi động tại `http://localhost:4001` và kiểm tra kết nối với NeonDB và Upstash Redis.

**Cửa sổ thứ hai** chạy giao diện Next.js trên cổng 3000.

```bash
npm run frontend:dev
```

Mở [http://localhost:3000](http://localhost:3000) trong trình duyệt để sử dụng giao diện.

### 4. Các API xác thực của Express.js

| Phương thức | Đường dẫn | Yêu cầu xác thực | Chức năng |
|---|---|---|---|
| `POST` | `/api/auth/signup` | Không yêu cầu | Kiểm tra email trùng lặp, băm mật khẩu bằng bcrypt và lưu tài khoản mới vào NeonDB. |
| `POST` | `/api/auth/signin` | Không yêu cầu | Tạo phiên đăng nhập trên Upstash Redis, trả về `accessToken` (mặc định 15 phút) và lưu `refreshToken` (mặc định 7 ngày) trong cookie `httpOnly`. |
| `POST` | `/api/auth/refresh` | Cookie | Đọc `refreshToken` từ cookie, kiểm tra phiên trên Upstash Redis và cấp cặp mã mới. |
| `POST` | `/api/auth/signout` | Cookie | Thu hồi phiên của thiết bị hiện tại trên Upstash Redis và xóa cookie đăng nhập. |
| `GET` | `/api/auth/me` | Mã truy cập Bearer | Xác thực mã truy cập và trả về thông tin người dùng hiện tại. |
| `GET` | `/api/auth/health` | Không yêu cầu | Kiểm tra kết nối với NeonDB và Upstash Redis. |

### 5. Giao diện và quy trình xác thực trong Next.js

#### Giao diện theo phong cách Amazon

- Biểu trưng Amazon có đường cong hình nụ cười màu cam (`#FF9900`).
- Khung biểu mẫu nằm giữa trang, có nền trắng, viền màu `#d5d9d9` và các góc bo tròn 8 px.
- Nút chính có màu vàng `#ffd814` và chuyển sang `#f7ca00` khi người dùng di chuột lên nút.
- Khi người dùng chọn ô nhập liệu, ô có quầng sáng màu cam (`box-shadow: 0 0 3px 2px rgba(228, 121, 17, 0.5)`).
- Hộp báo lỗi hiển thị thông báo **There was a problem** kèm biểu tượng cảnh báo màu đỏ.

#### Tự động làm mới mã truy cập bằng Axios

1. `frontend/src/lib/axios.js` tự động thêm tiêu đề `Authorization: Bearer <accessToken>` vào yêu cầu.
2. Khi API trả về `401 Unauthorized`, các yêu cầu đồng thời cùng chờ một lần gọi `POST /api/auth/refresh`. Với cấu hình `withCredentials: true`, trình duyệt tự gửi cookie `httpOnly` chứa mã làm mới.
3. Axios lưu mã truy cập mới vào bộ nhớ rồi gửi lại các yêu cầu ban đầu.

#### Kiểm tra đăng nhập trước khi truy cập trang

- `frontend/src/middleware.js` kiểm tra cookie phiên khi người dùng truy cập `/orders`, `/account`, `/seller` và các trang con.
- Nếu chưa đăng nhập, người dùng được chuyển đến trang đăng nhập. Tham số `redirect` lưu đường dẫn ban đầu, chẳng hạn `/signin?redirect=/orders`.
- Sau khi đăng nhập thành công, người dùng được đưa trở lại trang đã yêu cầu.
