# Kết quả kiểm tra — 01/11/2026

- `node --test` với MongoDB 7.0.14 + Redis 7.2.4 thật: **22/22 pass**, không skip. Bao gồm 11 domain/R2 tests và integration test có 10 bài con.
- 1.000 request đồng thời trên cùng key cache trống: loader chạy **1 lần**, cả 1.000 request nhận kết quả.
- Đã kiểm tra lease hết hạn, invalidation trong lúc loader đang chạy, Redis outage, ownership seller, JWT 401/403, unique SKU và truy vấn danh mục con/specs.
- Next.js 16.4.3 production build: **pass**, có đủ `/products`, `/products/[id]`, `/catalog/manage`.
- ESLint các file frontend mới: **pass**.
- ESLint toàn bộ source snapshot gốc vẫn có 1 error `react-hooks/set-state-in-effect` và 1 warning điều hướng trong `frontend/src/context/AuthContext.jsx` có sẵn từ trước. AuthContext không được chỉnh trong bản tích hợp này.
- Build có warning convention `middleware` cũ; đây là file gốc, chưa migrate sang `proxy`.
- R2 tests sử dụng SDK signer thật với credentials giả và mock S3 HEAD/DELETE. Chưa thử browser upload tới bucket R2 thật vì chưa có credentials/CORS của bạn.
- Chưa kết nối Atlas/Upstash/Neon production và chưa push vào GitHub.

Các runtime MongoDB/Redis dùng kiểm thử không được đóng gói trong ZIP. Chỉ source, lockfiles, examples và hướng dẫn được giao.
