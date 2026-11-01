Dưới đây là danh sách toàn bộ các tính năng từ cốt lõi đến cực khó (chuẩn kiến trúc Amazon thực tế), được chia theo đúng các Microservices trong stack Next.js + Express.js (REST/gRPC) + NeonDB + MongoDB Atlas + Upstash Redis + Cloudflare R2 của bạn:
1. Phân hệ Auth, User & Bảo mật (auth-service — NeonDB + Upstash Redis)
Ngoài Sign Up / Sign In / Sign Out cơ bản của Week 1, hệ thống thực tế cần các cơ chế bảo mật cấp cao:
- Refresh Token Rotation & Reuse Detection (Khá khó):
    * Mỗi lần dùng Refresh Token để lấy Access Token mới, hệ thống hủy luôn Refresh Token cũ và cấp một cặp mới tinh.
    * Kịch bản chống hack: Nếu một Refresh Token cũ đã bị hủy mà vẫn được gửi lên (dấu hiệu token đã bị đánh cắp và cả hacker lẫn chủ tài khoản cùng dùng), lập tức xóa sạch toàn bộ token của User đó trên Redis để cưỡng chế đăng xuất trên mọi thiết bị.
- Quản lý Phiên đăng nhập đa thiết bị (Multi-device Session Management):
    * Thay vì lưu 1 key auth:rt:<userId>, dùng cấu trúc Redis Hash hoặc Set để lưu danh sách thiết bị đang đăng nhập (kèm IP, trình duyệt, thời gian hoạt động cuối). Cho phép người dùng vào trang cá nhân bấm "Đăng xuất khỏi thiết bị khác".
- Rate Limiting bằng thuật toán Sliding Window / Token Bucket (Upstash Redis):
    * Chặn IP hoặc tài khoản gọi API /signin quá 5 lần/phút hoặc spam API đặt hàng. Tự viết middleware trên Express.js dùng lệnh INCR và EXPIRE hoặc Lua Script trên Redis.
- Sổ địa chỉ & Phân quyền Đa vai trò (RBAC):
    * 1 User có nhiều địa chỉ nhận hàng (mặc định, nhà riêng, công ty).
    * Hỗ trợ nâng cấp tài khoản từ Customer lên Seller (có luồng duyệt hồ sơ cửa hàng riêng).
2. Phân hệ Sản phẩm & Danh mục Đa biến thể (catalog-service — MongoDB Atlas + Redis + R2)
Sản phẩm trên Amazon không bao giờ là một mặt hàng phẳng (chỉ có tên và giá), mà là một cấu trúc dữ liệu cực kỳ phức tạp:
- Kiến trúc SPUs & SKUs (Biến thể sản phẩm động — Khó):
    * SPU (Standard Product Unit): Thông tin chung (VD: iPhone 16 Pro Max, mô tả, thương hiệu).
    * SKU (Stock Keeping Unit): Tổ hợp biến thể thực tế có giá và mã vạch riêng (VD: Màu Titan Tự Nhiên + 256GB = $1199, Màu Đen + 512GB = $1399).
    * Lưu trữ dạng Attribute Pattern trong MongoDB để mỗi ngành hàng (Laptop, Quần áo, Sách) có một bộ thông số kỹ thuật (Specs) hoàn toàn khác nhau nhưng vẫn đánh Index lọc siêu nhanh.
- Cây danh mục Đa cấp (Hierarchical Category Tree):
    * Ví dụ: Điện tử $\rightarrow$ Máy tính & Phụ kiện $\rightarrow$ Linh kiện $\rightarrow$ Card đồ họa. Áp dụng Materialized Paths (lưu đường dẫn dạng ,1,5,23,) trong MongoDB để truy vấn toàn bộ sản phẩm thuộc danh mục con chỉ bằng 1 câu lệnh mà không cần đệ quy.Thuật toán "Buy Box" (Đặc sản của Amazon — Rất thú vị):Trên Amazon, 1 sản phẩm (cùng 1 SPU) có thể được bán bởi nhiều Seller khác nhau với mức giá và phí ship khác nhau. Viết thuật toán tự động tính điểm (dựa trên Giá rẻ nhất + Tồn kho + Điểm uy tín Seller) để chọn ra Seller chiến thắng hiển thị ở nút "Add to Cart" mặc định.
- Upload Ảnh/Video trực tiếp qua Presigned URLs (Cloudflare R2 / AWS S3):
    * Không bao giờ gửi file ảnh nặng vài MB đi xuyên qua server Express.js (gây nghẽn băng thông Node.js).
    * Cách làm chuẩn: Next.js xin catalog-service một Presigned URL (có hiệu lực 60 giây). Sau đó trình duyệt upload thẳng file ảnh lên Cloudflare R2, rồi chỉ gửi chuỗi URL kết quả về lưu vào MongoDB.
- Cache-Aside + Chống Cache Stampede (Upstash Redis):
    * Cache chi tiết sản phẩm hot trên Redis. Khi cache hết hạn, nếu có 1.000 người cùng truy cập 1 lúc, chỉ cho phép 1 request vào MongoDB lấy dữ liệu mới (dùng Mutex Lock trên Redis), 999 request còn lại chờ vài mili-giây để lấy kết quả từ cache.
3. Phân hệ Tìm kiếm & Gợi ý (search-service — MongoDB Atlas Search + Redis)
- Full-Text Search & Fuzzy Matching (Tìm kiếm mờ):
    * Khách gõ sai chính tả "iphne 16" hoặc "macbok" vẫn phải ra đúng kết quả nhờ Levenshtein Distance (Fuzzy Search) trên MongoDB Atlas Search (nhân Apache Lucene).
- Dynamic Faceted Filtering (Bộ lọc đa chiều theo ngữ cảnh — Khá khó):
    * Khi khách gõ "Laptop", cột bên trái tự động thống kê và hiển thị bộ lọc: Hãng (Dell: 42, Asus: 38), RAM (16GB: 50, 32GB: 12), Khoảng giá. Dùng $facet và $searchMeta trong Aggregation Pipeline để trả về cả danh sách sản phẩm lẫn số lượng đếm của từng bộ lọc trong 1 lần gọi duy nhất.
- Thanh Autocomplete Siêu tốc & Trending Searches:
    * Gợi ý từ khóa ngay khi đang gõ (Debounce 200ms ở Next.js).
    * Dùng cấu trúc dữ liệu Redis Sorted Set (ZINCRBY) để thống kê Top 10 từ khóa được tìm kiếm nhiều nhất trong 24h qua theo thời gian thực.
- Hệ thống Gợi ý "Frequently Bought Together" (Mua kèm giảm thêm):
    * Khi xem máy ảnh, gợi ý thẻ nhớ và túi đựng (dựa trên lịch sử các đơn hàng đã mua cùng nhau trong quá khứ).
4. Phân hệ Giỏ hàng Thông minh (cart-service — Upstash Redis + gRPC)
- Hợp nhất Giỏ hàng Khách vãng lai & Thành viên (Guest-to-User Cart Merging):
    * Khi chưa đăng nhập, khách vẫn thêm được hàng vào giỏ (lưu trên Redis theo cart:guest:<sessionId>).
    * Ngay khoảnh khắc khách bấm Sign In, hệ thống tự động gộp giỏ hàng Guest vào giỏ hàng User (cart:user:<userId>), cộng dồn số lượng nếu trùng SKU và xóa giỏ Guest đi.
- Kiểm tra Biến động giá & Tồn kho thời gian thực (Price Drift Detection qua gRPC):
    * Lúc khách thêm món hàng vào giỏ hôm qua, giá là 500.000đ. Hôm nay mở giỏ hàng ra, Seller đã tăng giá lên 550.000đ hoặc hàng đã hết.
    * Khi mở giỏ hàng, cart-service gọi gRPC sang catalog-service và inventory-service để đối chiếu. Nếu lệch giá, giao diện Next.js phải hiện dòng thông báo giống hệt Amazon: "Giá của sản phẩm X trong giỏ hàng đã thay đổi từ 500.000đ thành 550.000đ".
- Tính năng "Save for Later" (Lưu để mua sau):
    * Tách các món trong giỏ hàng sang danh sách chờ mà không cần xóa hẳn, giúp khách thanh toán trước một vài món cần gấp.
5. Phân hệ Đặt hàng, Tồn kho & Thanh toán (order-service & inventory-service — NeonDB + Redis + RabbitMQ/gRPC)
Đây là "trái tim" ăn điểm kỹ thuật cao nhất của toàn bộ dự án:
- Chống bán lố tồn kho khi Flash Sale (High-Concurrency Overselling Prevention — Cực khó):
    * Giả sử chỉ còn 1 chiếc tai nghe giảm giá 90%, nhưng có 500 requests bấm "Đặt hàng" cùng một mili-giây.
    * Tầng 1 (Upstash Redis): Dùng Lua Script trên Redis để kiểm tra và trừ kho nguyên tử (Atomic Decrement) ngay trên RAM trong chưa đầy 1ms. Ai trừ thành công mới được đi tiếp xuống Database, 499 người còn lại bị chặn ngay tại cửa mà không làm sập NeonDB.
    * Tầng 2 (NeonDB PostgreSQL): Sử dụng Optimistic Locking (UPDATE inventory SET stock = stock - $1, version = version + 1 WHERE sku_id = $2 AND version = $3 AND stock >= $1) hoặc Pessimistic Locking (SELECT ... FOR UPDATE).
- Giữ hàng tạm thời 15 phút (Stock Reservation & Auto-Release):
    * Khi khách bấm sang màn hình nhập thẻ thanh toán, hệ thống tạm khóa (Reserve) món hàng đó trong 15 phút (chuyển từ available_stock sang reserved_stock).
    * Nếu khách thanh toán thành công $\rightarrow$ Trừ hẳn reserved_stock.
    * Nếu khách tắt trình duyệt bỏ đi $\rightarrow$ Sau đúng 15 phút, cơ chế Delayed Message (RabbitMQ / CloudAMQP) hoặc Redis Keyspace Notification tự động kích hoạt trả lại số lượng hàng đó về kho cho người khác mua.
- Idempotency Key (Chống trừ tiền / Tạo đơn trùng lặp — Rất quan trọng):
    * Khi mạng lag, khách bấm nút "Thanh toán" liên tục 3 lần.
    * Next.js sinh ra một mã Idempotency-Key (UUID) gắn vào Header. order-service kiểm tra trên Redis: nếu key này đang xử lý hoặc đã xử lý xong trong 5 phút qua, trả về đúng kết quả đơn hàng đầu tiên chứ tuyệt đối không tạo thành 3 đơn hàng.
- Saga Pattern điều phối giao dịch phân tán (Distributed Transaction):
    * Luồng chuẩn: Tạo Order (PENDING) $\rightarrow$ gọi gRPC sang Inventory Service giữ hàng $\rightarrow$ tạo link thanh toán Stripe / VNPay. Nếu bước thanh toán thất bại, phát sự kiện Compensating Transaction để mở khóa tồn kho và chuyển Order sang PAYMENT_FAILED.
- Tách Đơn hàng Tự động theo Người bán (Order Splitting):
    * Khách thanh toán 1 giỏ hàng gồm 3 món từ 2 Seller khác nhau. Hệ thống thu tiền 1 lần (1 Parent Order), nhưng dưới nền phải tự động tách thành 2 Sub-Orders riêng biệt để mỗi Seller tự chuẩn bị hàng và giao độc lập.
6. Phân hệ Đánh giá, Hỏi đáp & Seller Dashboard
- Đánh giá có nhãn "Verified Purchase" (Đã mua hàng thực tế):
    * Khi khách gửi Review (sao + ảnh thực tế vào MongoDB), review-service phải kiểm tra (qua gRPC hoặc bảng đồng bộ) xem userId đó đã từng có đơn hàng trạng thái DELIVERED chứa sản phẩm này trong NeonDB hay chưa. Nếu có, gắn nhãn Verified Purchase và cộng trọng số uy tín cao hơn khi tính điểm sao trung bình.
- Biểu đồ Phân bổ Sao & Bầu chọn "Đánh giá hữu ích":
    * Tính phần trăm 5 sao, 4 sao, 3 sao... và cho phép người dùng khác bấm nút "Helpful" (chống bấm trùng bằng Redis Set/HyperLogLog).
- Trang Quản trị cho Người bán (Seller Central) & Theo dõi Vận đơn:
    * Biểu đồ doanh thu theo thời gian thực, cảnh báo mặt hàng sắp hết kho (Low Stock Alert), quy trình bấm chuyển trạng thái đơn hàng theo State Machine nghiêm ngặt (PENDING $\rightarrow$ CONFIRMED $\rightarrow$ PACKING $\rightarrow$ SHIPPING $\rightarrow$ DELIVERED — không cho phép nhảy cóc trạng thái lùi).