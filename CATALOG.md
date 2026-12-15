# Catalog tích hợp vào Amazon Clone

Bản này dựa trên `Pasted text.txt` ngày 25/10/2026: Express auth-service + Next.js 16.4.3, không phải dự án Spring Boot UserManagement. Mã auth gốc được giữ; frontend thêm các trang catalog và một link trên trang chủ. Không có repository GitHub được kết nối, nên đây là gói source để chép/merge vào repo của bạn, không phải thay đổi đã push.

## 1. Chạy trên Windows / PowerShell

Yêu cầu Node.js >= 20.9 (Node 22 LTS hoặc 24), MongoDB >= 5 (khuyến nghị Atlas), Redis/Upstash và auth-service hiện có.

Tại thư mục gốc:

```powershell
npm.cmd run install:all
Copy-Item services/catalog-service/.env.example services/catalog-service/.env
```

Điền `services/catalog-service/.env`:

- `MONGODB_URI`: connection string Atlas `mongodb+srv://...`; tạo database user và cấu hình IP access list cho máy chạy backend. `MONGODB_DB=amazon_catalog`.
- `UPSTASH_REDIS_URL`: URL giao thức Redis `rediss://default:...@...:6379`, không phải REST URL/token. Có thể dùng cùng Redis với auth-service vì key có prefix riêng.
- `JWT_ACCESS_SECRET`: **giống chính xác** auth-service/.env. Catalog không có secret mặc định. Đăng nhập vẫn gọi auth-service ở cổng 4001.
- `CLIENT_URL=http://localhost:3000`, `PORT=4002`.
- `CATALOG_CURRENCY=USD`. Hiện chỉ hỗ trợ USD, lưu số nguyên cent để tránh sai số số thực.
- R2: điền năm biến `R2_*` nếu muốn thử upload. Có thể chạy sản phẩm/Buy Box khi chưa cấu hình R2; upload sẽ trả 503.

Thêm vào `frontend/.env.local` đang có, giữ nguyên biến auth:

```env
NEXT_PUBLIC_AUTH_API_URL=http://localhost:4001
NEXT_PUBLIC_CATALOG_API_URL=http://localhost:4002
```

Nếu chưa có file này: `Copy-Item frontend/.env.local.example frontend/.env.local`.

Chạy seed một lần; có thể chạy lại, chỉ thêm dữ liệu thiếu, không xóa database:

```powershell
npm.cmd run catalog:seed
```

Mở ba terminal ở thư mục gốc:

```powershell
# Terminal 1 — giữ cấu hình NeonDB và Redis của auth-service hiện có
npm.cmd run auth:dev
# Terminal 2
npm.cmd run catalog:dev
# Terminal 3
npm.cmd run frontend:dev
```

Truy cập:

- http://localhost:3000/products — tìm theo tên, danh mục và specs.
- http://localhost:3000/products/20000000-0000-4000-8000-000000000001 — SPU demo, hai SKU và ba offers.
- http://localhost:3000/catalog/manage — nhập dữ liệu và upload, yêu cầu đúng role.
- http://localhost:4002/api/catalog/health — kiểm tra MongoDB và Redis.

Dữ liệu demo không có ảnh giả và không cần R2. Nút Add to Cart hiển thị người bán mặc định nhưng được vô hiệu hóa vì dự án chưa có chức năng giỏ hàng. Catalog không đặt hàng hoặc trừ tồn kho; khi bổ sung checkout phải kiểm tra lại giá/tồn kho và giữ hàng nguyên tử ở phía server.

## 2. Tài khoản admin và seller

Signup cũ chỉ tạo `customer`. Catalog không tự cấp quyền từ dữ liệu trình duyệt. Tạo tài khoản qua frontend, rồi chủ dự án cập nhật role trong **Neon SQL Editor** của database auth hiện tại:

```sql
UPDATE users SET role = 'admin' WHERE email = 'YOUR_ADMIN_EMAIL';
UPDATE users SET role = 'seller' WHERE email = 'YOUR_SELLER_EMAIL';
SELECT id, email, role FROM users WHERE email IN ('YOUR_ADMIN_EMAIL', 'YOUR_SELLER_EMAIL');
```

Đăng xuất/đăng nhập lại để JWT chứa role mới. Chỉ thực hiện SQL bằng tài khoản quản trị database của bạn; không tạo endpoint công khai để nâng role.

Admin mở `/catalog/manage`, chọn **Duyệt / cập nhật seller**, thay `AUTH_USER_ID` bằng `users.id` của seller, lưu `{ "name": "My Store", "reputation": 4.8, "active": true }`. Sau đó seller đăng nhập và gửi offer cho SKU. Seller chỉ sửa offer gắn với `userId` trong JWT của chính mình; reputation do admin quản lý. Các seller demo chỉ để hiển thị, không phải tài khoản đăng nhập.

## 3. Cấu trúc mới

```text
services/catalog-service/
  src/config/          env, MongoDB, Redis và indexes
  src/middleware/      JWT HS256, role checks, lỗi JSON
  src/routes/          catalog API
  src/services/        validation, Buy Box, cache mutex, R2
  src/scripts/seed.js  dữ liệu mẫu không phá dữ liệu cũ
  test/                domain + integration tests
  r2-cors.json          cấu hình bucket CORS
frontend/src/
  app/products/        danh sách và chi tiết SPU/SKU
  app/catalog/manage/  công cụ quản lý JSON và upload
  components/CatalogShell.jsx
  components/catalog.module.css
  lib/catalog.js       đọc catalog + dùng lại JWT/refresh interceptor cũ
```

## 4. Mô hình và quyết định dữ liệu

| Collection | Dữ liệu | Index chính |
|---|---|---|
| categories | parentId, path có chứa cả ID chính nó, depth, attributeDefinitions | path; unique(parentId, name) |
| products | SPU: name, brand, description, categoryId/categoryPath, specs[], variationAxes[], media[], status | categoryPath + status; specs.key + specs.value; text(name, brand) |
| skus | spuId, barcode, attributes[], variantKey chuẩn hóa, currency | unique(spuId, variantKey); unique(barcode) |
| offers | skuId, spuId, sellerId, priceMinor, shippingMinor, stock, active, currency | unique(skuId, sellerId); spuId; sellerId + spuId |
| sellers | _id = auth user ID, name, reputation, active | _id |
| uploads | ticket, productId, ownerId, key, size, contentType, expiresAt | TTL expiresAt |

Giá thuộc offer vì cùng SKU có thể do nhiều seller bán với giá khác nhau. SKU đại diện biến thể vật lý, không thay đổi theo người bán. SKU phải có đúng một giá trị hợp lệ cho mỗi variation axis; tổ hợp giống nhau và barcode trùng trả 409.

Mỗi danh mục khai báo specs riêng; product chỉ nhận key đúng định nghĩa, đúng kiểu string/number/boolean và đủ trường required. Định nghĩa thuộc chính danh mục đó, **không tự kế thừa từ cha**. Category ID/path, danh mục của SPU và variationAxes không cho sửa qua API ở bản này để tránh cần migration hàng loạt. Có thể sửa tên/mô tả/thương hiệu/specs/status của SPU.

Đường dẫn ví dụ: `,rootUuid,parentUuid,leafUuid,`. Product lưu bản sao `categoryPath`. Truy vấn `{ categoryPath: { $regex: '^,rootUuid,parentUuid,' }, status: 'active' }` lấy cả cây con trong một MongoDB query cho products; API có thêm một lookup danh mục để lấy prefix. Không có truy vấn đệ quy. Đừng thay bằng regex không có `^` nếu muốn tận dụng index tiền tố.

Lọc specs dùng `$all` + `$elemMatch` để key và value cùng thuộc một phần tử mảng. Ví dụ:

```text
GET /api/catalog/products?specs={"screen_size":{"min":6,"max":7}}
```

Hãy URL-encode JSON khi gọi thật; giao diện tự thực hiện việc này. Index giúp truy vấn nhưng không đảm bảo mọi tổ hợp nhiều specs đều nhanh; dùng Atlas Explain và đo workload trước khi bổ sung index theo ngành hàng. Trang danh sách tối đa 50 SPU/request; danh mục tối đa 1.000 node/request ở bản đầu.

## 5. Buy Box

Chỉ xếp hạng offer **cùng một SKU và USD**, seller active, offer active, stock > 0.

```text
total = priceMinor + shippingMinor
priceScore = lowestEligibleTotal / total  (1 nếu total = 0)
stockScore = min(stock / 20, 1)
reputationScore = reputation / 5
score = 0.70 * priceScore + 0.10 * stockScore + 0.20 * reputationScore
```

Điểm cao nhất thắng; hòa điểm thì tổng giá thấp hơn, tiếp theo seller ID tăng dần. Không có offer hợp lệ: `buyBox: null`. Đây là chính sách minh họa tự xây dựng, không phải thuật toán nội bộ của Amazon. Không so giá bản 256GB với bản 512GB để chọn cùng một Buy Box.

## 6. Redis cache-aside và stampede

Chi tiết SPU, SKUs và danh sách offers được cache chung dưới `catalog:product:{SPU_ID}`; TTL mặc định 60 giây. Các key dùng hash tag cho Redis Cluster. Request hụt cache lấy lock bằng `SET ... token PX 10000 NX`, kiểm tra lại cache rồi mới đọc MongoDB. Request khác chờ ngẫu nhiên 40–100ms và đọc lại cache; hết 12 giây trả 503. MongoDB aggregate timeout 5 giây.

Lua chỉ cho chủ lock hiện tại publish/unlock. Mỗi thay đổi SPU/SKU/offer/media hoặc uy tín/active của seller sẽ xóa cache **và lease hiện tại**, ngăn loader bắt đầu trước mutation ghi lại dữ liệu cũ. Khi lease đã hết hạn, loader cũ cũng không được publish. Lock có thời hạn, không phải bảo đảm loại trừ tuyệt đối khi hệ thống bị treo/network partition; cache này không dùng để giữ tồn kho.

Redis lỗi trả 503, không cho toàn bộ request tràn xuống MongoDB. Đây là lựa chọn ưu tiên bảo vệ database; Redis phải hoạt động để catalog phục vụ. MongoDB và Redis không có transaction chung: nếu ghi MongoDB thành công nhưng invalidate Redis thất bại, client nhận 503 và phải đọc lại/retry; dữ liệu cache cũ còn tối đa TTL. PUT offer và PATCH cùng dữ liệu có thể retry an toàn; POST tạo mới cần kiểm tra trước khi gửi lại để tránh bản ghi trùng. Bản nâng cấp production có thể bổ sung outbox/CDC cho invalidation.

## 7. R2 upload trực tiếp

1. Admin gọi `POST /products/:id/uploads` với `{ "contentType": "image/jpeg", "size": 12345 }`.
2. Catalog tạo key ngẫu nhiên gắn SPU và ticket, ký URL PUT có hạn **60 giây**, lưu ticket sống 10 phút để xác nhận.
3. Browser gọi `fetch(uploadUrl, { method: 'PUT', headers: signed.headers, body: file })` thẳng tới R2; không dùng Axios auth để tránh gửi JWT ra bucket.
4. Browser gửi `{ "ticketId": "..." }` tới `POST /products/:id/media`.
5. Catalog HEAD object để kiểm tra ticket metadata, content type và kích thước; chỉ server tự dựng URL từ key đã phát hành rồi thêm vào MongoDB. Không nhận URL tùy ý từ client. Object sai kích thước/type bị xóa.

Cấu hình CORS của R2 bucket từ `r2-cors.json`. Thay origin khi deploy. `R2_PUBLIC_BASE_URL` là public custom domain hoặc r2.dev đã bật quyền đọc. Credentials R2 chỉ tồn tại ở backend; không dùng biến `NEXT_PUBLIC_*` cho secret.

Loại file cho phép: JPEG/PNG/WebP/MP4/WebM, tối đa 50 MiB khai báo. Content-Type được ký; kiểm tra HEAD được thực hiện sau upload, không xác minh magic bytes. PUT URL không phải hard upload size limit ở tầng lưu trữ; object quá lớn có thể đã được truyền trước khi bị phát hiện/xóa. Ticket TTL chỉ dọn record MongoDB, không xóa object R2 chưa confirm; cần tác vụ dọn object mồ côi nếu triển khai thực tế. Presigned PUT có thể dùng lại trong 60 giây, không phải link dùng một lần.

## 8. API

Tất cả endpoint dưới `http://localhost:4002/api/catalog`.

| Method | Path | Quyền |
|---|---|---|
| GET | /health | Public |
| GET | /categories?parentId=... hoặc ?rootId=... | Public |
| POST | /categories | admin |
| GET | /products?q=...&categoryId=...&specs=...&page=1&limit=12 | Public, chỉ active |
| POST | /products | admin |
| GET | /products/:id | Public, chỉ active; trả skus[].offers và skus[].buyBox |
| PATCH | /products/:id | admin |
| POST | /products/:id/skus | admin |
| PUT | /sellers/:authUserId | admin |
| PUT | /skus/:id/offer | seller, chỉ offer của chính mình |
| POST | /products/:id/uploads | admin |
| POST | /products/:id/media | admin |

JWT thiếu/sai/hết hạn: 401. JWT đúng nhưng thiếu role: 403. Dữ liệu sai: 400. Không có bản ghi: 404. Trùng unique index: 409. Cache bận/lỗi: 503. JSON tối đa 128KB; giới hạn ghi 120 request/phút/IP theo process. Nếu dùng reverse proxy, cấu hình trust proxy đúng hạ tầng trước khi bật limiter ở production; khi nhiều replica nên giới hạn tại gateway chung.

## 9. Kiểm thử

```powershell
npm.cmd run catalog:test
npm.cmd --prefix frontend run build
npm.cmd --prefix frontend run lint -- src/app/products src/app/catalog src/components/CatalogShell.jsx src/lib/catalog.js
```

`catalog:test` chạy domain tests, mặc định bỏ qua integration để không tự kết nối database. Chạy integration với **MongoDB/Redis thử nghiệm riêng**, không dùng thông tin production. Bài test tạo rồi xóa database MongoDB có prefix `catalog_test_`, chỉ xóa các Redis key do test tạo.

```powershell
$env:MONGODB_URI = 'mongodb://127.0.0.1:27017'
$env:UPSTASH_REDIS_URL = 'redis://127.0.0.1:6379'
npm.cmd --prefix services/catalog-service run test:integration
```

Integration kiểm tra phân quyền, cây danh mục, query specs, unique SKU, seller ownership, Buy Box, invalidation, 1.000 request hụt cache dùng chung một loader, lease expiry và Redis outage. Các test R2 ký URL thật bằng credentials giả và mock phản hồi HEAD/DELETE; luồng browser upload vẫn cần kiểm thử với bucket thật sau khi bạn cấu hình credentials/CORS.

## 10. Chép vào repository hiện tại

Tạo branch từ repo của bạn: `git switch -c feature/catalog-service`. Chép folder `services/catalog-service` và các file frontend mới vào repo. Merge thay đổi `package.json` gốc, `frontend/.env.local.example` và link Sản phẩm trong `frontend/src/app/page.jsx`. Không ghi đè `.env`/`.env.local`; các file đó không có trong ZIP.

Bản ZIP cũng chứa source auth/frontend gốc để chạy độc lập. Nếu repo đã có thay đổi sau 25/10, chỉ merge phần catalog kể trên; không ghi đè toàn bộ repo. Chạy lại cài đặt/build/tests rồi commit theo workflow hiện tại.

## Tài liệu đối chiếu

- MongoDB Materialized Paths: https://www.mongodb.com/docs/manual/tutorial/model-tree-structures-with-materialized-paths/
- MongoDB Attribute Pattern: https://www.mongodb.com/docs/manual/data-modeling/design-patterns/group-data/attribute-pattern/
- Redis lock ownership / expiry: https://redis.io/docs/latest/develop/clients/patterns/distributed-locks/
- R2 presigned URLs: https://developers.cloudflare.com/r2/api/s3/presigned-urls/
- R2 CORS: https://developers.cloudflare.com/r2/buckets/cors/
