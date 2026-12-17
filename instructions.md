# Khởi động dịch vụ thanh toán

1. Sao chép `services/payment-service/.env.example` thành `.env` trong cùng thư mục.
2. Đặt cùng một giá trị cho `PAYMENT_INTERNAL_API_KEY` trong `order-service` và `payment-service`. Chỉ lưu thông tin xác thực của Stripe và VNPay trong `payment-service`.
3. Ngoài các dịch vụ bên dưới, chạy thêm `npm run payment:dev` để khởi động `payment-service` trên cổng **4009**.
4. Truy cập `http://localhost:4009/api/payments/health` để kiểm tra trạng thái dịch vụ.

Xem [hướng dẫn thanh toán](PAYMENT.md) để cấu hình việc nhận kết quả từ cổng thanh toán và chạy kiểm thử.

# Hướng Dẫn Kiểm Thử Chi Tiết (Toàn Bộ 9 Features: 1 → 9)

Tài liệu này hướng dẫn từng bước cách khởi chạy và kiểm thử đầy đủ **9 phân hệ (Feature 1 đến Feature 9)** của dự án Amazon Clone Microservices, kèm **Tiêu chí đạt yêu cầu (Acceptance Criteria)** cụ thể cho từng kịch bản. Nếu bước nào không đạt, bạn chỉ cần báo lại **Mã kịch bản** (ví dụ: `F2-TC2`, `F4-TC1`, `F5-TC3`) để kiểm tra và sửa ngay.

---

## 0. Chuẩn Bị Môi Trường & Khởi Chạy Hệ Thống

### 0.1. Khởi tạo cơ sở dữ liệu & dữ liệu mẫu (chạy 1 lần tại `d:\project\web`)

```powershell
# 1. Tạo bảng & seed 44 SKU đồng nhất trên NeonDB cho các services
npm run auth:init-db
npm run inventory:init-db
npm run order:init-db
npm run notification:init-db

# 2. Đồng bộ tồn kho từ NeonDB lên Upstash Redis (quan trọng cho Flash Sale)
npm run inventory:sync-redis

# 3. Seed Catalog (9 danh mục đa cấp, 43 SPU / 44 SKU, 88 offers Buy Box bằng VND)
npm run catalog:seed

# 4. Seed Search (44 SKU đồng nhất), tạo Atlas Search Index & tính Frequently Bought Together
npm --prefix services/search-service run seed
npm run search:create-index
npm run search:build-fbt

# 5. Tạo tài khoản Admin (dùng để duyệt Seller, quản lý Catalog, tạo Voucher sàn, phân xử A-to-Z)
npm run auth:create-admin -- --email admin@amazon.test --password "Admin@123456" --name "Site Admin"
```

### 0.2. Khởi chạy đồng thời 9 terminals (chạy tại `d:\project\web`)

| Terminal | Lệnh chạy | Port mặc định* | Vai trò |
| :---: | :--- | :---: | :--- |
| 1 | `npm run auth:dev` | `4001` | `auth-service` (Feature 1) |
| 2 | `npm run catalog:dev` | `4002` | `catalog-service` (Feature 2) |
| 3 | `npm run search:dev` | `4003` | `search-service` (Feature 3) |
| 4 | `npm run cart:dev` | `4004` | `cart-service` (Feature 4) |
| 5 | `npm run order:dev` | `4005` / gRPC `50055` | `order-service` (Feature 5, 6, 7, 8, 9) |
| 6 | `npm run review:dev` | `4006` | `review-service` (Feature 6, 9) |
| 7 | `npm run notification:dev` | `4007` | `notification-service` (Feature 9) |
| 8 | `npm run inventory:dev` | `4008` / gRPC `50054` | `inventory-service` (Feature 4, 5, 6, 8, 9) |
| 9 | `npm run frontend:dev` | `3000` | Next.js 16 Frontend |

> *Lưu ý về Port:* Theo cấu hình triển khai Gateway (`scripts/gateway.mjs`) và `frontend/.env.local.example`, `cart-service` mặc định chạy `4004` và `inventory-service` chạy `4008`. Ở môi trường local, nếu `.env` của bạn cấu hình `inventory-service` ở `4004` và `cart-service` ở `4008`, chỉ cần khai báo khớp trong `frontend/.env.local`.

### 0.3. Kiểm tra nhanh Health Check trước khi test

Mở PowerShell hoặc trình duyệt kiểm tra các endpoint sau đều trả về HTTP `200 OK`:
- `http://localhost:4001/api/auth/health`
- `http://localhost:4002/api/catalog/health`
- `http://localhost:4003/health`
- `http://localhost:4004/health` *(hoặc port `cart-service` trong `.env`)*
- `http://localhost:4005/api/orders/health`
- `http://localhost:4006/api/reviews/health`
- `http://localhost:4007/api/notifications/health`
- `http://localhost:4008/api/inventory/health` *(hoặc port `inventory-service` trong `.env`)*
- `http://localhost:3000`

> **Mẹo chuẩn bị 3 tài khoản test:**
> 1. **Customer**: Đăng ký mới tại `http://localhost:3000/signup` (VD: `buyer@amazon.test` / `Buyer@123456`).
> 2. **Seller**: Đăng ký mới tài khoản thứ 2 (VD: `seller@amazon.test` / `Seller@123456`), sau đó nâng cấp lên Seller ở Feature 1 (`F1-TC6`) và gán shop mẫu bằng lệnh `npm run inventory:assign-seller`.
> 3. **Admin**: `admin@amazon.test` / `Admin@123456` (đã tạo ở bước 0.1).

---

## Feature 1: Phân Hệ Auth, User & Bảo Mật (`auth-service`)

### `F1-TC1`: Đăng ký, Đăng nhập, Đăng xuất & Bảo vệ Route (Next.js Middleware)
**Các bước thực hiện:**
1. Mở cửa sổ ẩn danh (Incognito), truy cập trực tiếp `http://localhost:3000/orders` (hoặc `/account`, `/seller`). Lưu ý: `/` và `/checkout` được mở cho Guest để hỗ trợ Guest Cart Merging (Feature 4).
2. Đăng ký tài khoản mới tại `/signup` với `buyer@amazon.test`.
3. Kiểm tra trang `/account` hiển thị đúng thông tin user và phiên đăng nhập hiện tại.
4. Bấm **Sign out ↗**, sau đó thử truy cập lại `/account`.

**Tiêu chí đạt yêu cầu:**
- Bước 1: Tự động chuyển hướng về `/signin?redirect=/orders` (không xem được nội dung trang bảo vệ).
- Bước 2: Đăng ký thành công, tự động đăng nhập, cookie `refreshToken` (`HttpOnly`) được set trong DevTools → Application → Cookies.
- Bước 3: `GET /api/auth/me` trả về JSON chứa `id`, `full_name`, `email`, `role: "customer"`.
- Bước 4: Sau khi Sign out, cookie bị xóa và truy cập `/account` bị đẩy lại về `/signin`.

---

### `F1-TC2`: Refresh Token Rotation & Reuse Detection (Chống đánh cắp token)
**Các bước thực hiện:**
1. Đăng nhập `buyer@amazon.test` qua PowerShell (lưu cookie cũ) hoặc dùng DevTools copy giá trị cookie `refreshToken` hiện tại (`RT_1`).
   ```powershell
   # Ví dụ test nhanh bằng curl.exe trong PowerShell:
   curl.exe -i -c cookies1.txt -X POST http://localhost:4001/api/auth/signin `
     -H "Content-Type: application/json" `
     -d "{\"email\":\"buyer@amazon.test\",\"password\":\"Buyer@123456\"}"
   ```
2. Gọi `POST /api/auth/refresh` lần 1 bằng `cookies1.txt` (lưu cookie mới sang `cookies2.txt`):
   ```powershell
   curl.exe -i -b cookies1.txt -c cookies2.txt -X POST http://localhost:4001/api/auth/refresh
   ```
3. **Giả lập hacker tái sử dụng token cũ:** Gọi `POST /api/auth/refresh` lần 2 bằng **`cookies1.txt`** (token `RT_1` đã bị hủy ở bước 2).
4. Thử gọi lại `POST /api/auth/refresh` bằng **`cookies2.txt`** (token mới của chủ tài khoản).

**Tiêu chí đạt yêu cầu:**
- Bước 2: Trả về `200 OK` kèm `accessToken` mới và `Set-Cookie: refreshToken=<RT_2>` mới khác `RT_1`.
- Bước 3: Trả về `401 Unauthorized` (phát hiện reuse token cũ) và lập tức xóa toàn bộ phiên của user trên Redis.
- Bước 4: `cookies2.txt` cũng trả về `401 Unauthorized` (chứng minh hệ thống đã cưỡng chế đăng xuất trên mọi thiết bị).

---

### `F1-TC3`: Quản lý phiên đăng nhập đa thiết bị (Multi-device Session Management)
**Các bước thực hiện:**
1. Đăng nhập `buyer@amazon.test` trên **Trình duyệt A** (thường) và **Trình duyệt B** (ẩn danh).
2. Trên Trình duyệt A, vào `http://localhost:3000/account` → mục **Active sessions / Devices**.
3. Kiểm tra danh sách thiết bị đang đăng nhập (hiển thị tên trình duyệt/OS, IP, thời gian hoạt động cuối, đánh dấu phiên hiện tại).
4. Bấm **Sign out other devices** (hoặc nút thu hồi riêng phiên của Trình duyệt B).
5. Quay sang Trình duyệt B, tải lại trang `/account` hoặc bấm **Get current user**.

**Tiêu chí đạt yêu cầu:**
- Bước 3: Hiển thị đủ ≥ 2 thiết bị đang hoạt động.
- Bước 4: Phiên của Trình duyệt B biến mất khỏi danh sách; Trình duyệt A vẫn hoạt động bình thường.
- Bước 5: Trình duyệt B bị mất phiên và đẩy về trang `/signin`.

---

### `F1-TC4`: Rate Limiting (Sliding Window trên Upstash Redis)
**Các bước thực hiện:**
1. Tại `/signin`, nhập email `buyer@amazon.test` và cố tình nhập **sai mật khẩu** liên tiếp **6 lần** trong vòng 1 phút (hoặc gửi 6 request `POST /api/auth/signin` bằng `curl.exe`).

**Tiêu chí đạt yêu cầu:**
- 5 lần đầu: Trả về `401 Unauthorized` (sai mật khẩu).
- Lần thứ 6: Trả về **`429 Too Many Requests`** kèm thông báo *"Too many sign-in attempts. Please wait a minute and try again."* và header `Retry-After` / `X-RateLimit-*`.
- Sau khi đợi hết 60 giây, có thể thử đăng nhập lại bình thường.

---

### `F1-TC5`: Sổ địa chỉ nhận hàng (Address Book CRUD)
**Các bước thực hiện:**
1. Đăng nhập `buyer@amazon.test`, vào `/account` → mục **Addresses**.
2. Thêm địa chỉ #1 (Nhà riêng) và địa chỉ #2 (Công ty).
3. Bấm đặt địa chỉ #2 làm **Default**.
4. Sửa tên/số điện thoại địa chỉ #1, sau đó xóa địa chỉ #1.

**Tiêu chí đạt yêu cầu:**
- Thêm, sửa, xóa và đổi mặc định hoạt động mượt không lỗi; chỉ có duy nhất 1 địa chỉ mang nhãn `Default`.
- Khi mở `/checkout`, địa chỉ mặc định (#2) tự động được chọn sẵn trong dropdown **Delivery address**.

---

### `F1-TC6`: Nâng cấp Customer → Seller & Phân quyền RBAC
**Các bước thực hiện:**
1. Đăng nhập tài khoản `seller@amazon.test` (ban đầu `role = customer`).
2. Thử truy cập `/seller` → kiểm tra bị chặn.
3. Vào `/account` → mục **Sell on Amazon** → điền tên cửa hàng (VD: `Apple Flagship Store`) và gửi đơn đăng ký (`Apply`).
4. Đăng xuất, đăng nhập bằng tài khoản **Admin** (`admin@amazon.test`), vào `/account` → mục **Seller applications** → bấm **Approve** cho đơn của `seller@amazon.test`.
5. Đăng nhập lại `seller@amazon.test` và truy cập `/seller`.

**Tiêu chí đạt yêu cầu:**
- Bước 2: Hiển thị thông báo *"Seller Central is for seller accounts"* và nút chuyển về `/account`.
- Bước 3: Đơn hiển thị trạng thái `pending`.
- Bước 4: Admin thấy danh sách đơn và duyệt thành công; nếu tài khoản `customer` gọi API `/api/auth/admin/seller-applications` phải bị chặn `403 Forbidden`.
- Bước 5: Role của `seller@amazon.test` đã là `seller` và vào được trang `/seller` đầy đủ.

---

## Feature 2: Phân Hệ Sản Phẩm & Danh Mục Đa Biến Thể (`catalog-service`)

### `F2-TC1`: Cây Danh Mục Đa Cấp (Materialized Paths) & Lọc Specs JSON
**Các bước thực hiện:**
1. Mở `http://localhost:3000/products` (hoặc bấm mục **Catalog** trên header).
2. Chọn danh mục cha **Electronics** trong dropdown *Category tree* → bấm **Filter catalog**.
3. Nhập `{"ram":{"min":16}}` vào ô *Specs filter (JSON)* → bấm **Filter catalog**.

**Tiêu chí đạt yêu cầu:**
- Bước 1: Hiển thị đủ 43 SPU / 44 SKU đồng bộ với Home (kèm ảnh, phân trang 12 sản phẩm/trang).
- Bước 2: Trả về toàn bộ sản phẩm thuộc mọi danh mục con (`Smartphones`, `Laptops`, `Tablets & Desktops`, `Audio & Wearables`, `Accessories`) chỉ trong 1 truy vấn không đệ quy.
- Bước 3: Chỉ hiển thị các sản phẩm có `specs` khớp `ram >= 16` (VD: `MacBook Pro 14" M4`, `Dell XPS 13`, `Asus Vivobook 15`, `MacBook Air M3`).

---

### `F2-TC2`: Chọn Biến Thể SPU/SKU, Thuật Toán Buy Box & Nối Add to Cart
**Các bước thực hiện:**
1. Từ `/products`, mở chi tiết `iPhone 16 Pro Max` (`/catalog/20000000-0000-4000-8000-000000000001`).
2. Đổi biến thể trong dropdown **Select Variant** giữa `Natural Titanium · 256GB` và `Black Titanium · 512GB`.
3. Quan sát bảng **Compare Sellers (Buy Box Ranking)** và thẻ **Buy Box** bên phải.
4. Bấm **Add to Cart**, sau đó bấm **Go to Checkout →**.

**Tiêu chí đạt yêu cầu:**
- Bước 2–3: Giá VND, mã SKU (`inventorySkuId`) và bảng xếp hạng Seller tự động cập nhật; Seller có điểm `0.70*price + 0.10*stock + 0.20*reputation` cao nhất mang huy hiệu **★ Buy Box**.
- Bước 4: Sản phẩm được thêm vào Redis `cart-service` (hiện thông báo xanh) và xuất hiện đúng trong `/checkout`.

---

### `F2-TC3`: Quản Trị Catalog (`/catalog/manage`) & Upload Ảnh/Video Cloudflare R2
**Các bước thực hiện:**
1. Đăng nhập `admin@amazon.test` → vào `/seller` → bấm **Manage Catalog & Offers →** (mở `/catalog/manage`).
2. Chọn thao tác **Create Category** hoặc **Update SPU**, nhập JSON hợp lệ và bấm **Save changes**.
3. *(Nếu đã cấu hình Cloudflare R2)* Nhập SPU ID và chọn file ảnh/video → bấm **Upload & Confirm**.

**Tiêu chí đạt yêu cầu:**
- Bước 2: API trả về `200`/`201` và tự động invalidate cache Redis của SPU vừa sửa.
- Bước 3: Trình duyệt xin Presigned PUT URL 60s, PUT thẳng lên R2 (không đi qua Express) rồi xác thực `HeadObject` thành công; nếu chưa cấu hình R2 trả `503` an toàn.

---

### `F2-TC4`: Xóa Sản Phẩm (SPU/SKU/Offers) cho Admin trên Catalog
**Các bước thực hiện:**
1. Đăng nhập `admin@amazon.test`, mở `/products` hoặc `/catalog/<spuId>`.
2. Kiểm tra nút **🗑** / **🗑 Delete Product** chỉ hiển thị với tài khoản `admin` (không hiện với `customer`).
3. Bấm xóa 1 sản phẩm thử nghiệm và xác nhận hộp thoại.

**Tiêu chí đạt yêu cầu:**
- Gọi `DELETE /api/catalog/products/:id` xóa sạch SPU, SKUs, Offers liên quan và invalidate cache Redis; sản phẩm biến mất ngay khỏi `/products`.

---

## Feature 3: Phân Hệ Tìm Kiếm Mờ & Gợi Ý (`search-service`)

### `F3-TC1`: Full-Text Fuzzy Search & Dynamic Faceted Filtering trên Home (`/`)
**Các bước thực hiện:**
1. Mở `http://localhost:3000` (cả khi chưa đăng nhập lẫn đã đăng nhập).
2. Gõ từ khóa sai chính tả vào ô tìm kiếm ở Home: `iphne` hoặc `macbok` → bấm **Search**.
3. Bấm chọn các chip lọc động **Brand**, **RAM** (`16GB`), **Price** (`10M – 30M ₫`) ngay dưới thanh tìm kiếm.

**Tiêu chí đạt yêu cầu:**
- Bước 2: MongoDB Atlas Search (`maxEdits: 2`) vẫn trả đúng `iPhone 16 Pro Max`, `iPhone 16 Pro`, `MacBook Pro 14" M4`, `MacBook Air M3` kèm ảnh và tồn kho sống từ `inventory-service`.
- Bước 3: Số lượng đếm `(count)` của từng facet khớp với kết quả trả về; bấm **✕ Clear filters** khôi phục đủ 44 sản phẩm.

---

### `F3-TC2`: Autocomplete Debounce 200ms & Top 10 Trending Searches 24h
**Các bước thực hiện:**
1. Tại trang chủ `/`, bấm vào ô tìm kiếm khi đang trống → quan sát dropdown **🔥 Trending searches (24h)**.
2. Gõ chậm `mac` (dừng > 200ms) → quan sát dropdown **Suggestions** và tab Network.
3. Thực hiện tìm kiếm 1 từ khóa mới (VD: `lindt`) vài lần, sau đó kiểm tra lại Trending.

**Tiêu chí đạt yêu cầu:**
- Bước 2: Chỉ gửi 1 request `GET /api/search/autocomplete?q=mac` sau khi dừng gõ 200ms (không bắn liên tục mỗi phím) và hiển thị tối đa 8 gợi ý.
- Bước 3: Từ khóa `lindt` tăng điểm trong Redis Sorted Set `search:trending:<hour>` và xuất hiện trong danh sách Trending.

---

### `F3-TC3`: Gợi Ý "Frequently Bought Together" (FBT)
**Các bước thực hiện:**
1. Thêm `iPhone 16 Pro Max` hoặc `Dell Inspiron 15` vào giỏ hàng từ Home.
2. Mở `http://localhost:3000/checkout` và kéo xuống cuối trang mục **Frequently bought together**.

**Tiêu chí đạt yêu cầu:**
- Hiển thị các sản phẩm mua kèm liên quan (VD: `AirPods Pro`, `Anker Nano Charger`, `Chuot Logitech M331`, `Balo laptop 15.6 inch`) kèm ảnh, giá VND và nút **+ Add to cart** hoạt động trực tiếp.

---

## Feature 4: Phân Hệ Giỏ Hàng Thông Minh (`cart-service`)

### `F4-TC1`: Giỏ Hàng Guest & Tự Động Hợp Nhất Guest-to-User Cart Merging
**Các bước thực hiện:**
1. Mở cửa sổ ẩn danh (**chưa đăng nhập**), truy cập `http://localhost:3000`.
2. Bấm **Add to cart** cho 2 sản phẩm bất kỳ → mở `/checkout`.
3. Kiểm tra huy hiệu **`Guest Cart`**, cookie `cart_guest_id` (`HttpOnly`) trong DevTools.
4. Bấm **Sign in & merge cart →** và đăng nhập `buyer@amazon.test`.

**Tiêu chí đạt yêu cầu:**
- Bước 2–3: Giỏ Guest lưu trên Upstash Redis (`cart:guest:<id>`), vẫn xem và chỉnh số lượng được trên `/checkout`.
- Bước 4: Ngay khi đăng nhập, `CartContext` tự động gọi `POST /api/cart/merge`, cộng dồn các sản phẩm Guest vào `cart:user:<userId>`, xóa cookie `cart_guest_id` và xóa khóa Guest trên Redis.

---

### `F4-TC2`: Price Drift Detection & Stock Check Thời Gian Thực qua gRPC
**Các bước thực hiện:**
1. Thêm 1 SKU vào giỏ hàng (VD: `Lindt Excellence 85% Cocoa` giá `135.000 ₫`).
2. Cập nhật `unit_price` của SKU đó trên NeonDB (bảng `inventory`) thành `150000`, sau đó F5 lại trang `/checkout`.
3. Bấm nút **Accept new prices** trên hộp cảnh báo.

**Tiêu chí đạt yêu cầu:**
- Bước 2: `cart-service` gọi gRPC `GetSkuSnapshots` tới `inventory-service:50054`, phát hiện lệch giá và hiển thị hộp cảnh báo đỏ *"Price of Lindt Excellence 85% Cocoa changed from 135.000 ₫ to 150.000 ₫"*.
- Bước 3: Gọi `POST /api/cart/accept-price-changes` cập nhật `priceAtAdd` mới trên Redis và tắt hộp cảnh báo.

---

### `F4-TC3`: Tính Năng Save for Later & Move to Cart
**Các bước thực hiện:**
1. Trên `/checkout`, với 1 món trong giỏ, bấm **Save for later**.
2. Kiểm tra món đó chuyển xuống khung **Saved for later** (tổng tiền Checkout tự giảm tương ứng).
3. Bấm **Move to cart** trên món đó.

**Tiêu chí đạt yêu cầu:**
- Chuyển qua lại nguyên tử giữa Redis Hash `cart:*` và `saved:*` (không mất dữ liệu); khi chuyển về giỏ nếu đã có SKU trùng thì tự cộng dồn số lượng.

---

### `F4-TC4`: Xóa Sạch Giỏ Hàng Redis Sau Khi Đặt Đơn Checkout
**Các bước thực hiện:**
1. Đăng nhập `buyer@amazon.test`, đặt 1 đơn hàng thành công trên `/checkout`.
2. Quay lại Home `/` hoặc `/checkout` kiểm tra số đếm trên nút **Checkout** ở header.

**Tiêu chí đạt yêu cầu:**
- Sau khi `POST /api/orders/checkout` trả `201`, Frontend tự gọi `DELETE /api/cart` xóa sạch `cart:user:<userId>` trên Redis; số đếm giỏ về `0` trên mọi tab.

---

## Feature 5: Phân Hệ Đặt Hàng, Tồn Kho & Thanh Toán (`inventory-service` & `order-service`)

### `F5-TC1`: Đặt hàng & Tự động tách đơn theo Seller (Order Splitting)
**Các bước thực hiện:**
1. Đăng nhập `buyer@amazon.test` (đảm bảo đã có ít nhất 1 địa chỉ ở `/account`).
2. Vào `http://localhost:3000/checkout`.
3. Chọn ít nhất **2 sản phẩm từ 2 Seller khác nhau** (VD: `iPhone 16 Pro Max` của *Apple Flagship Store* + `Anker Nano Charger` của *Anker Official Store*).
4. Kiểm tra phần **Order summary** bên phải hiển thị tách thành **Package 1** và **Package 2**.
5. Chọn phương thức thanh toán **Mock payment (demo buttons)** và bấm **Place order**.

**Tiêu chí đạt yêu cầu:**
- Chuyển sang trang `/orders/<orderId>` với **1 Parent Order** trạng thái `AWAITING_PAYMENT`, có mã đơn dạng `AMZ-...`.
- Bên trong hiển thị **2 Sub-Orders riêng biệt** (mã `...-S1`, `...-S2`), mỗi Sub-Order đúng sản phẩm và phí ship của Seller tương ứng.
- Số lượng tồn kho (`available_stock`) của các SKU đã chọn giảm tương ứng khi kiểm tra lại trên `/checkout`.

---

### `F5-TC2`: Idempotency Key (Chống tạo đơn trùng lặp khi bấm nhiều lần)
**Các bước thực hiện:**
1. Chạy script kiểm thử đồng thời có sẵn hoặc gửi 5 request `POST /api/orders/checkout` song song với **cùng 1 header `Idempotency-Key`**:
   ```powershell
   node scripts/test-concurrency.mjs
   ```
2. Kiểm tra danh sách đơn trong `/orders`.

**Tiêu chí đạt yêu cầu:**
- Trong 5 request cùng `Idempotency-Key`: chỉ có **đúng 1** đơn hàng được tạo (`201 Created`), các request còn lại nhận `X-Idempotency-Replayed: true` hoặc `409 IDEMPOTENCY_IN_PROGRESS`.
- Tồn kho chỉ bị trừ đúng 1 lần duy nhất.

---

### `F5-TC3`: Chống bán lố khi Flash Sale (2-Tier Atomic Defense: Redis Lua + NeonDB Lock)
**Các bước thực hiện:**
1. Đảm bảo `sku-flash-headphone` được reset về tồn kho `1` (`POST /api/inventory/demo/flash-sale-reset`).
2. Chạy `node scripts/test-concurrency.mjs` (hoặc bắn 50 request `POST /api/orders/checkout` đồng thời mua `sku-flash-headphone`).
3. Kiểm tra lại tồn kho của `Sony WH-CH520 (FLASH SALE -90%)` trên Home / Seller Central.

**Tiêu chí đạt yêu cầu:**
- Số đơn thành công (`201`): **Đúng 1** (không bao giờ ≥ 2).
- Các request còn lại bị chặn ngay với `409 OUT_OF_STOCK` (tầng Redis Lua $< 1\text{ms}$).
- Tồn kho của `sku-flash-headphone` là **0 (`Sold out`)**, tuyệt đối không bao giờ bị âm (`< 0`).

---

### `F5-TC4`: Giữ hàng tạm thời 15 phút & Tự động nhả kho (Stock Reservation & Auto-Release)
**Các bước thực hiện:**
1. Ghi nhớ số lượng tồn kho hiện tại (`N`) của 1 SKU trên `/checkout` (VD: `Anker 737 Power Bank`).
2. Đặt 1 đơn hàng gồm 2 chiếc sản phẩm đó → chuyển sang `/orders/<id>` ở trạng thái `AWAITING_PAYMENT`.
3. Kiểm tra đồng hồ đếm ngược 15 phút (`14:5x`) đang chạy, và kiểm tra tồn kho trên `/checkout` đã giảm còn `N - 2`.
4. Quay lại `/orders/<id>`, bấm nút **Mock: fast-forward 15 min** (hoặc đợi hết 15 phút thực tế).

**Tiêu chí đạt yêu cầu:**
- Trạng thái Parent Order và tất cả Sub-Orders chuyển sang **`EXPIRED`**.
- Quay lại `/checkout` tải lại trang: tồn kho của SKU đó tự động tăng lại đúng bằng **`N`** (đã nhả kho trên cả NeonDB và Redis).

---

### `F5-TC5`: Saga Pattern — Thanh toán Thành công vs. Thất bại (Compensating Transaction) & Hủy đơn
**Các bước thực hiện:**
1. **Nhánh lỗi (Compensating Transaction):**
   - Đặt 1 đơn mới (ghi nhớ tồn kho `N` → giảm còn `N - 1`).
   - Tại `/orders/<id>`, bấm **Mock: card declined**.
2. **Nhánh hủy đơn:**
   - Đặt 1 đơn mới khác → tại `/orders/<id>`, bấm **Cancel order** → xác nhận OK.
3. **Nhánh thành công (Happy Path):**
   - Đặt 1 đơn mới khác (chọn sản phẩm của *Apple Flagship Store* để dùng tiếp cho Feature 6 & 8).
   - Tại `/orders/<id>`, bấm **Mock: payment succeeded**.

**Tiêu chí đạt yêu cầu:**
- Nhánh lỗi: Đơn chuyển sang **`PAYMENT_FAILED`**, toàn bộ Sub-Orders chuyển `PAYMENT_FAILED`, tồn kho hoàn lại đúng `N`. Trong Saga Logs ghi nhận bước bù trừ (`COMPENSATE_RELEASE_STOCK` / `COMPENSATED`).
- Nhánh hủy: Đơn chuyển **`CANCELLED`**, tồn kho hoàn lại ngay lập tức.
- Nhánh thành công: Parent Order chuyển **`PAID`**, toàn bộ Sub-Orders chuyển **`CONFIRMED`**, tồn kho bị trừ hẳn (`reserved_stock` giảm về 0, `available_stock` giữ nguyên `N - 1`).

---

## Feature 6: Phân Hệ Đánh Giá, Hỏi Đáp (Q&A) & Seller Central Dashboard

### Chuẩn bị cho Feature 6: Gán Shop mẫu cho tài khoản Seller
Chạy lệnh sau tại `d:\project\web` để chuyển toàn bộ sản phẩm & đơn hàng của *Apple Flagship Store* sang tài khoản `seller@amazon.test`:
```powershell
npm run inventory:assign-seller -- --email seller@amazon.test --shop "Apple Flagship Store"
```

---

### `F6-TC1`: Seller Central Dashboard — Doanh thu, Cảnh báo Sắp hết kho & Restock
**Các bước thực hiện:**
1. Đăng nhập `seller@amazon.test`, mở `http://localhost:3000/seller`.
2. Kiểm tra các thẻ thống kê đầu trang (`Revenue · last 14 days`, `Revenue · all time`, `To process`, `In transit`, `Delivered`, `Low stock items`), biểu đồ **Revenue per day**, và mục **Best sellers**.
3. Tại bảng **Stock / Inventory**, tìm 1 SKU và bấm nhập thêm hàng (**Restock** `+5` hoặc đặt `low_stock_threshold` cao hơn tồn kho hiện tại để kích hoạt cảnh báo).

**Tiêu chí đạt yêu cầu:**
- Doanh thu và số đơn khớp với các đơn `PAID`/`CONFIRMED` đã thanh toán ở Feature 5.
- Khi `available_stock <= low_stock_threshold`, SKU hiển thị cảnh báo **Low stock** và số đếm `Low stock items` tăng lên.
- Sau khi Restock `+5`, tồn kho tăng ngay trên cả `/seller` lẫn `/checkout` (đồng bộ NeonDB + Upstash Redis).

---

### `F6-TC2`: State Machine Vận đơn Nghiêm ngặt (Fulfilment State Machine)
**Các bước thực hiện:**
1. Tại `/seller` → bảng **Packages / Sub-orders**, tìm Sub-Order đang ở trạng thái `CONFIRMED` (tạo ở `F5-TC5`).
2. Chuyển tuần tự từng bước:
   - `CONFIRMED` → bấm chuyển sang **`PACKING`**.
   - `PACKING` → thử chuyển sang **`SHIPPING`** mà **không nhập** `tracking_number` → sau đó nhập `carrier = GHN`, `tracking_number = GHN998877` và bấm chuyển sang **`SHIPPING`**.
   - `SHIPPING` → bấm chuyển sang **`DELIVERED`**.
3. **Kiểm tra chống nhảy cóc / lùi trạng thái:** Dùng DevTools/curl gửi `PATCH /api/orders/seller/sub-orders/<subOrderId>/status` với `{ "to_status": "PACKING" }` (lùi từ `DELIVERED` về `PACKING`) hoặc thử nhảy thẳng `CONFIRMED` → `DELIVERED` trên một đơn khác.

**Tiêu chí đạt yêu cầu:**
- Bước 2: Chuyển `PACKING` → `SHIPPING` bị từ chối nếu thiếu mã vận đơn; khi nhập đủ thì chuyển thành công và hiện lịch sử trạng thái bên trang `/orders/<id>` của khách.
- Khi tất cả Sub-Orders của 1 Parent Order đều `DELIVERED`, trạng thái Parent Order tự động cập nhật thành **`COMPLETED`**.
- Bước 3: Bị chặn cứng với HTTP **`400 Bad Request`** (`INVALID_STATE_TRANSITION`).

---

### `F6-TC3`: Đánh giá "Verified Purchase", Điểm Sao Trọng Số & Biểu Đồ Phân Bổ Sao
**Các bước thực hiện:**
1. Đăng nhập `buyer@amazon.test` (người vừa nhận đơn `DELIVERED` sản phẩm `iPhone 16 Pro Max` ở `F6-TC2`).
2. Truy cập trang sản phẩm `http://localhost:3000/products/spu-iphone-16-promax` (có thể bấm trực tiếp vào tên sản phẩm từ `/checkout` hoặc `/orders`).
3. Kiểm tra thông báo đủ điều kiện đánh giá **Verified Purchase** → viết đánh giá **5 sao** (tiêu đề + nội dung) và gửi.
4. Đăng nhập tài khoản khác **chưa từng mua** sản phẩm đó (VD: `admin@amazon.test`), vào cùng trang `/products/spu-iphone-16-promax`, viết đánh giá **1 sao** và gửi.

**Tiêu chí đạt yêu cầu:**
- Đánh giá của `buyer@amazon.test` có huy hiệu **`Verified Purchase`** (trọng số `1.5`).
- Đánh giá của tài khoản chưa mua **không có** huy hiệu `Verified Purchase` (trọng số `1.0`).
- Biểu đồ phân bổ sao hiển thị đúng `50%` (5 sao) và `50%` (1 sao).
- Điểm trung bình có trọng số (**Weighted Average**) là `(5 × 1.5 + 1 × 1.0) / (1.5 + 1.0) = 3.4` (cao hơn trung bình thô `3.0`).

---

### `F6-TC4`: Bầu chọn "Helpful" (Chống bấm trùng bằng Redis Set) & Phản hồi của Seller
**Các bước thực hiện:**
1. Trên trang `/products/spu-iphone-16-promax`, bấm nút **Helpful** trên 1 đánh giá → quan sát số đếm.
2. Bấm lại nút **Helpful** đó lần thứ 2.
3. Đăng nhập `seller@amazon.test`, vào `/products/spu-iphone-16-promax`, bấm **Reply** dưới đánh giá của khách và gửi phản hồi.

**Tiêu chí đạt yêu cầu:**
- Bấm lần 1: `helpful_count` tăng `+1` và nút chuyển trạng thái đã chọn.
- Bấm lần 2: Toggle bỏ chọn, `helpful_count` giảm `-1` (không bao giờ cộng dồn lên +2 từ cùng 1 user).
- Bước 3: Phản hồi của Seller hiển thị ngay dưới đánh giá kèm tên Shop và thời gian.

---

### `F6-TC5`: Hỏi đáp sản phẩm (Q&A)
**Các bước thực hiện:**
1. Trên `/products/spu-iphone-16-promax` → mục **Customer questions & answers**, đăng nhập `buyer@amazon.test` đặt 1 câu hỏi (VD: *"Máy có hỗ trợ eSIM không shop?"*).
2. Bấm nút **Upvote** cho câu hỏi đó (bấm lần 1 tăng, lần 2 giảm).
3. Đăng nhập `seller@amazon.test`, vào cùng trang và gửi câu trả lời cho câu hỏi đó.

**Tiêu chí đạt yêu cầu:**
- Câu hỏi xuất hiện ngay trong danh sách; Upvote chống bấm trùng hoạt động đúng.
- Câu trả lời của Seller hiển thị kèm huy hiệu **`Seller`**; nếu tài khoản đã mua (`DELIVERED`) trả lời thì hiển thị huy hiệu **`Verified Buyer`**.

---

### `F6-TC6`: Quản Lý Ảnh Sản Phẩm (Canvas Compress) & Xóa Sản Phẩm An Toàn cho Seller/Admin
**Các bước thực hiện:**
1. Đăng nhập `seller@amazon.test` (hoặc `admin@amazon.test`) → vào `/seller` → bảng **Inventory & Product Photos**.
2. Bấm **📷 Photo** trên 1 SKU → chọn ảnh từ máy tính (hoặc dán URL `https://...`) → bấm **Save photo** → kiểm tra ảnh mới trên Home (`/`).
3. Bấm **🗑 Delete** trên 1 SKU thử nghiệm (không có đơn đang giữ hàng `reserved_stock = 0`) → xác nhận xóa.
4. Thử xóa 1 SKU đang có `reserved_stock > 0` (đang ở trạng thái `AWAITING_PAYMENT`).

**Tiêu chí đạt yêu cầu:**
- Bước 2: Ảnh tải từ thiết bị tự nén qua HTML5 Canvas (≤ 640px, JPEG 0.82) và cập nhật ngay lên Home (`/`).
- Bước 3: Gọi `DELETE /api/inventory/seller/skus/:skuId` xóa thành công trên NeonDB và dọn key tồn kho trên Redis; SKU biến mất khỏi danh sách.
- Bước 4: Nút **🗑 Delete** bị khóa (hoặc API trả `409 HAS_ACTIVE_RESERVATIONS`), không cho xóa SKU đang có khách giữ hàng thanh toán.

---

## Feature 7: Hệ Thống Mã Giảm Giá, Voucher & Flash Coupon

### `F7-TC1`: Cộng dồn Voucher Sàn + Voucher Shop & Live Preview
**Các bước thực hiện:**
1. Đăng nhập `buyer@amazon.test`, vào `/checkout`.
2. Thêm `iPhone 16 Pro Max` (thuộc *Apple Flagship Store*, giá > 5.000.000₫) vào giỏ hàng.
3. Tại hộp **Vouchers & promo codes**, bấm chọn cả **`WELCOME50K`** (Voucher sàn giảm 50.000₫) và **`APPLE10`** (Voucher shop giảm 10%, tối đa 1.000.000₫).
4. Thử chọn thêm **`FREESHIP`** cùng lúc với `WELCOME50K` (2 voucher sàn) để xem hệ thống xử lý giới hạn 1 voucher sàn / đơn.

**Tiêu chí đạt yêu cầu:**
- Khi chọn `WELCOME50K` + `APPLE10`: Live preview tự động tính tổng giảm **`1.050.000₫`** (`50.000₫` + `1.000.000₫` trần), dòng **Voucher discount** và **Total** trong Order Summary cập nhật ngay lập tức.
- Khi chọn 2 voucher sàn cùng lúc hoặc đơn không đạt `min_order_amount`, hộp thông báo lỗi hiển thị rõ mã nào không hợp lệ và lý do.

---

### `F7-TC2`: Tích hợp Saga — Giữ lượt & Hoàn lượt Voucher khi hủy/thất bại
**Các bước thực hiện:**
1. Ghi nhớ số lượt còn lại của mã `WELCOME50K` (hiển thị trong ngoặc `(500)` trên nút voucher tại `/checkout`).
2. Đặt đơn có áp mã `WELCOME50K` → chuyển sang `/orders/<id>` (`AWAITING_PAYMENT`).
3. Mở tab khác vào `/checkout`: kiểm tra số lượt còn lại của `WELCOME50K` đã giảm đi `1`.
4. Quay lại `/orders/<id>`, bấm **Cancel order** (hoặc **Mock: card declined** / **Mock: fast-forward 15 min**).
5. Tải lại `/checkout` kiểm tra lại số lượt còn lại của `WELCOME50K`.

**Tiêu chí đạt yêu cầu:**
- Bước 3: Lượt voucher bị giữ tạm (`RESERVED`), số lượt khả dụng giảm `1`.
- Bước 5: Sau khi hủy/thất bại/hết hạn, lượt voucher được **hoàn trả lại đúng số ban đầu** (cả trên NeonDB lẫn Redis) và user có thể dùng lại mã đó.

---

### `F7-TC3`: Flash Coupon — Chống dùng lố lượt đồng thời (Redis Lua `claimVouchers`)
**Các bước thực hiện:**
1. Gọi `POST /api/orders/vouchers/demo/reset` để đưa mã `FLASH50` về đúng `1` lượt khả dụng.
2. Gửi 20 request `POST /api/orders/checkout` đồng thời áp mã `FLASH50` (qua script/curl song song).

**Tiêu chí đạt yêu cầu:**
- Số đơn thành công (`201`): **Đúng 1** người nhận được `FLASH50`.
- 19 request còn lại bị chặn ngay với `409 VOUCHER_EXHAUSTED` tại tầng Redis Lua `claimVouchers`.
- Tồn kho của 19 người thất bại đều được hoàn trả (không bị rò rỉ tồn kho).

---

### `F7-TC4`: Quản lý Voucher cho Seller (`/seller`) & Admin (`/account`)
**Các bước thực hiện:**
1. Đăng nhập `seller@amazon.test` → vào `/seller` → mục **Shop vouchers** → tạo mã mới (VD: `APPLE500K`, giảm cố định `500000`, đơn tối thiểu `2000000`, giới hạn `10` lượt).
2. Đăng nhập `admin@amazon.test` → vào `/account` → mục **Platform vouchers** → tạo mã sàn mới (VD: `VIP100K`).
3. Vào `/checkout` kiểm tra 2 mã mới xuất hiện và áp dụng được; quay lại bấm **Disable / Toggle** 1 mã rồi kiểm tra mã đó không còn áp dụng được tại `/checkout`.

**Tiêu chí đạt yêu cầu:**
- Seller tạo được mã `SELLER` scope gắn đúng shop mình; Admin tạo được mã `PLATFORM` scope.
- Nút bật/tắt (`is_active`) có hiệu lực ngay lập tức trên `/checkout`.

---

## Feature 8: Quy Trình Trả Hàng, Hoàn Tiền & Khiếu Nại A-to-Z Guarantee

> **Điều kiện tiên quyết:** Có ít nhất 2 Sub-Order ở trạng thái **`DELIVERED`** thuộc *Apple Flagship Store* (1 đơn để test nhánh Approve → Refund, 1 đơn để test nhánh Reject → A-to-Z Dispute).

### `F8-TC1`: Luồng chuẩn — Trả hàng, Nhập lại kho (gRPC `ReturnStock`) & Hoàn tiền
**Các bước thực hiện:**
1. Đăng nhập `buyer@amazon.test` → mở `/orders/<id>` của đơn có Sub-Order `DELIVERED`.
2. Trong hộp Sub-Order, bấm **Return or replace items** → chọn lý do (`DAMAGED`), nhập mô tả (≥ 10 ký tự), dán URL ảnh minh chứng (tùy chọn) → bấm **Submit return**.
3. Ghi nhớ tồn kho hiện tại (`S`) của SKU trong đơn hàng đó.
4. Đăng nhập `seller@amazon.test` → mở `/seller` → mục **Return requests** → bấm **Approve return**.
5. Quay lại `buyer@amazon.test` tại `/orders/<id>` → chọn đơn vị vận chuyển (`GHN`), nhập mã vận đơn trả (`RET-001`) → bấm **Mark shipped back**.
6. Quay lại `seller@amazon.test` tại `/seller` → mục **Return requests** → giữ dấu tick **"Items intact — return to stock"** → bấm **Confirm received & refund**.

**Tiêu chí đạt yêu cầu:**
- Bước 2: Sinh mã **`RMA-...`**, trạng thái **`REQUESTED`**.
- Bước 4: Trạng thái chuyển **`APPROVED`**.
- Bước 5: Trạng thái chuyển **`SHIPPED_BACK`**, hiện thông tin hãng vận chuyển & mã vận đơn trả.
- Bước 6: Trạng thái chuyển **`REFUNDED`**, hiện `refund_status = REFUNDED` kèm `refund_id`. Tồn kho của SKU tăng thêm đúng bằng số lượng trả (`S + qty`) nhờ gRPC `ReturnStock`.

---

### `F8-TC2`: Luồng tranh chấp — Seller Từ chối → Khiếu nại A-to-Z → Admin Phân xử
**Các bước thực hiện:**
1. Với một Sub-Order `DELIVERED` thứ 2, `buyer@amazon.test` gửi yêu cầu trả hàng (`REQUESTED`).
2. `seller@amazon.test` vào `/seller` → thử bấm **Reject** khi để trống ô Note → sau đó nhập lý do từ chối (≥ 3 ký tự, VD: *"Sản phẩm đã quá hạn đổi trả theo ảnh"*) và bấm **Reject**.
3. `buyer@amazon.test` vào `/orders/<id>` → thấy trạng thái **`Return rejected`** kèm lời nhắn Seller → bấm **File A-to-Z Guarantee claim** → nhập lý do khiếu nại (≥ 10 ký tự) → bấm **Submit A-to-Z claim**.
4. Đăng nhập `admin@amazon.test` → vào `/account` → mục **A-to-Z Guarantee disputes** → nhập ghi chú Admin và bấm **Refund customer** (hoặc **Deny claim**).

**Tiêu chí đạt yêu cầu:**
- Bước 2: Bắt buộc phải có lý do mới được Reject; sau khi Reject trạng thái là **`REJECTED`**.
- Bước 3: Trạng thái chuyển **`DISPUTED`** (`A-to-Z claim open`).
- Bước 4:
  - Nếu Admin chọn **Refund customer**: Trạng thái chuyển **`REFUNDED`**, tự động hoàn tiền cho khách.
  - Nếu Admin chọn **Deny claim**: Trạng thái chuyển **`CLOSED_DENIED`**, đóng khiếu nại.

---

### `F8-TC3`: Kiểm tra ràng buộc nghiệp vụ Returns
**Các bước thực hiện:**
1. Mở một đơn hàng chưa `DELIVERED` (VD: `CONFIRMED` hoặc `SHIPPING`): kiểm tra nút **Return or replace items** không hiển thị (nếu gọi API `POST /api/orders/returns` trực tiếp phải trả về lỗi `400`).
2. Với Sub-Order đã có yêu cầu trả hàng, thử gọi `POST /api/orders/returns` lần 2.

**Tiêu chí đạt yêu cầu:**
- Không cho phép tạo yêu cầu trả hàng khi Sub-Order chưa `DELIVERED`.
- Không cho phép tạo quá 1 yêu cầu trả hàng cho cùng 1 Sub-Order (trả lỗi `409 Conflict`).

---

## Feature 9: Trung Tâm Thông Báo Thời Gian Thực (SSE) & Back-in-Stock Alert

### `F9-TC1`: Thông báo Thời gian thực qua SSE (không cần tải lại trang)
**Các bước thực hiện:**
1. Mở **2 cửa sổ trình duyệt song song**:
   - **Cửa sổ 1:** Đăng nhập `buyer@amazon.test` (đứng ở trang chủ `/` hoặc `/orders`). Mở DevTools → Network → lọc `stream` để thấy kết nối `GET /api/notifications/stream?token=...` đang ở trạng thái `200` (type: `eventsource`).
   - **Cửa sổ 2:** Đăng nhập `seller@amazon.test` tại `/seller` (hoặc `/products/spu-iphone-16-promax`).
2. Trên Cửa sổ 2, thực hiện bất kỳ hành động nào liên quan đến `buyer@amazon.test`:
   - Chuyển trạng thái Sub-Order (`CONFIRMED` → `PACKING` → `SHIPPING` → `DELIVERED`), hoặc
   - Duyệt/từ chối yêu cầu trả hàng, hoặc
   - Phản hồi Review / trả lời câu hỏi Q&A của khách.
3. Quan sát **Cửa sổ 1** (không bấm F5).

**Tiêu chí đạt yêu cầu:**
- Trong vòng **< 1 giây**, Cửa sổ 1 lập tức bật **Toast góc màn hình** hiển thị tiêu đề + nội dung thông báo, đồng thời **badge đỏ** trên biểu tượng chuông 🔔 tăng lên `+1`.
- Bấm vào thông báo trong dropdown (hoặc trên Toast): tự động đánh dấu đã đọc (`unread` giảm `1`) và điều hướng thẳng đến đúng trang đích (`/orders/<id>`, `/products/<spuId>`, ...).
- Bấm **Mark all read**: toàn bộ badge đỏ biến mất (`unread = 0`), tải lại trang vẫn giữ trạng thái đã đọc.

---

### `F9-TC2`: Theo dõi Có hàng lại (Back-in-Stock Watchlist & Alert)
**Các bước thực hiện:**
1. Đảm bảo SKU `Sony WH-CH520 (FLASH SALE -90%)` (`spu-sony-wh-ch520`) đang hết hàng (`0 in stock / Sold out` — nếu còn hàng thì chạy `Run flash sale` ở `F5-TC3` để đưa về `0`).
2. Mở **Cửa sổ 1** (`buyer@amazon.test`), truy cập `http://localhost:3000/products/spu-sony-wh-ch520`.
3. Tại biến thể đang **Sold out**, bấm nút **🔔 Notify me when back in stock** → nút đổi sang **✓ Watching (cancel)**.
4. Mở **Cửa sổ 2** (hoặc đăng nhập `admin@amazon.test` vào `/seller` vì Admin có quyền quản lý kho mọi shop), tìm `Sony WH-CH520` trong bảng **Stock** và bấm **Restock `+5`** (hoặc hủy/hết hạn đơn Flash Sale đang giữ hàng để tồn kho tăng từ `0` → `> 0`).
5. Quan sát **Cửa sổ 1**.

**Tiêu chí đạt yêu cầu:**
- Ngay khi tồn kho chuyển từ `0` lên `> 0`, Cửa sổ 1 lập tức nhận được **SSE Toast + thông báo chuông** kiểu `BACK_IN_STOCK` (*"... is back in stock!"*).
- Bấm vào thông báo điều hướng về `/products/spu-sony-wh-ch520`, thấy sản phẩm đã có hàng trở lại và trạng thái watch đã chuyển `NOTIFIED` (nếu Seller restock thêm lần 2 sẽ **không gửi thông báo trùng lặp**).

---

## Bảng Checklist Nghiệm Thu Nhanh

| Feature | Mã Test Case | Nội dung cốt lõi | Kết quả (Pass / Fail) |
| :---: | :---: | :--- | :---: |
| **F1** | `F1-TC1` | Sign Up / Sign In / Sign Out & Next.js Middleware chặn route | `[ ]` |
| **F1** | `F1-TC2` | Refresh Token Rotation & Reuse Detection (xóa sạch phiên khi tái sử dụng RT cũ) | `[ ]` |
| **F1** | `F1-TC3` | Multi-device Sessions & Đăng xuất thiết bị khác | `[ ]` |
| **F1** | `F1-TC4` | Rate Limiting Sliding Window (lần 6 → `429`) | `[ ]` |
| **F1** | `F1-TC5` | Sổ địa chỉ (CRUD + Default đồng bộ sang `/checkout`) | `[ ]` |
| **F1** | `F1-TC6` | Nâng cấp Customer → Seller & Admin duyệt (RBAC) | `[ ]` |
| **F2** | `F2-TC1` | Cây danh mục Materialized Paths & Lọc Specs JSON trên `/products` | `[ ]` |
| **F2** | `F2-TC2` | Chọn biến thể SPU/SKU, Buy Box Ranking & Add to Cart nối Redis | `[ ]` |
| **F2** | `F2-TC3` | Quản trị Catalog (`/catalog/manage`) & Upload ảnh/video Cloudflare R2 | `[ ]` |
| **F2** | `F2-TC4` | Admin xóa SPU/SKU/Offers trên Catalog (`/products`, `/catalog/[id]`) | `[ ]` |
| **F3** | `F3-TC1` | Fuzzy Search (`iphne`/`macbok`) & Dynamic Facets (`Brand`/`RAM`/`Price`) trên Home | `[ ]` |
| **F3** | `F3-TC2` | Autocomplete Debounce 200ms & Top 10 Trending Searches 24h (Redis ZSET) | `[ ]` |
| **F3** | `F3-TC3` | Gợi ý Frequently Bought Together (FBT) trong `/checkout` | `[ ]` |
| **F4** | `F4-TC1` | Guest Cart (`cart:guest:<id>`) & Tự động Merge vào User Cart khi Sign in | `[ ]` |
| **F4** | `F4-TC2` | Price Drift Detection & Stock Check qua gRPC + nút *Accept new prices* | `[ ]` |
| **F4** | `F4-TC3` | Save for Later & Move to Cart nguyên tử trên Redis | `[ ]` |
| **F4** | `F4-TC4` | Tự động xóa giỏ Redis (`DELETE /api/cart`) sau khi đặt đơn Checkout | `[ ]` |
| **F5** | `F5-TC1` | Order Splitting (1 Parent Order → N Sub-Orders theo Seller) | `[ ]` |
| **F5** | `F5-TC2` | Idempotency Key (5 click cùng lúc → chỉ tạo 1 đơn) | `[ ]` |
| **F5** | `F5-TC3` | Flash Sale (50 buyers, stock=1 → đúng 1 người thắng, không âm kho) | `[ ]` |
| **F5** | `F5-TC4` | Giữ hàng 15 phút & Auto-Release (fast-forward → `EXPIRED` + nhả kho) | `[ ]` |
| **F5** | `F5-TC5` | Saga Happy Path (`PAID`) vs. Compensate (`PAYMENT_FAILED` / `CANCELLED`) | `[ ]` |
| **F6** | `F6-TC1` | Seller Central Dashboard (Doanh thu, Best Sellers, Low Stock, Restock) | `[ ]` |
| **F6** | `F6-TC2` | Fulfilment State Machine nghiêm ngặt (chặn nhảy cóc / lùi trạng thái) | `[ ]` |
| **F6** | `F6-TC3` | Review Verified Purchase (1.5x vs 1.0x), Biểu đồ phân bổ sao | `[ ]` |
| **F6** | `F6-TC4` | Helpful Vote (toggle Redis Set) & Seller Reply | `[ ]` |
| **F6** | `F6-TC5` | Q&A (Đặt câu hỏi, Upvote, Trả lời kèm badge Seller / Verified Buyer) | `[ ]` |
| **F6** | `F6-TC6` | Quản lý ảnh sản phẩm (Canvas) & Xóa SKU an toàn (`DELETE /seller/skus/:skuId`) | `[ ]` |
| **F7** | `F7-TC1` | Stackable Vouchers (Sàn + Shop) & Live Preview giảm giá | `[ ]` |
| **F7** | `F7-TC2` | Saga Voucher (Giữ lượt & Hoàn lượt khi hủy / thanh toán lỗi / hết hạn) | `[ ]` |
| **F7** | `F7-TC3` | Flash Coupon `FLASH50` (20 buyers, 1 lượt → đúng 1 thắng, 19 `409`) | `[ ]` |
| **F7** | `F7-TC4` | Seller tạo Shop Voucher & Admin tạo Platform Voucher + Toggle | `[ ]` |
| **F8** | `F8-TC1` | Return Happy Path (`REQUESTED` → `APPROVED` → `SHIPPED_BACK` → `REFUNDED` + Restock gRPC) | `[ ]` |
| **F8** | `F8-TC2` | A-to-Z Guarantee (`REJECTED` → `DISPUTED` → Admin `REFUNDED` / `CLOSED_DENIED`) | `[ ]` |
| **F8** | `F8-TC3` | Chặn trả hàng đơn chưa `DELIVERED` & chặn tạo trùng RMA | `[ ]` |
| **F9** | `F9-TC1` | SSE Real-time Notification Bell (Toast + Badge tức thì + Mark read) | `[ ]` |
| **F9** | `F9-TC2` | Back-in-Stock Watchlist (Restock từ 0 → >0 kích hoạt SSE 1 lần duy nhất) | `[ ]` |
