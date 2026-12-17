# Dịch vụ thanh toán

**`services/payment-service` chạy trên cổng 4009**, độc lập với `order-service` trên cổng 4005. Dịch vụ này tích hợp Stripe và VNPay, tạo phiên thanh toán, xác minh chữ ký, xử lý thanh toán giả lập và hoàn tiền. Khách hàng nhập thông tin thẻ trên trang do nhà cung cấp dịch vụ thanh toán lưu trữ.

`payment-service` không lưu trạng thái và không truy cập cơ sở dữ liệu đơn hàng. `order-service` lưu tổng tiền, mã tham chiếu phiên thanh toán của nhà cung cấp, thông tin nhận tiền, trạng thái cần đối soát và thông tin giữ hàng. Hai dịch vụ giao tiếp qua HTTP và xác thực bằng trường `X-Payment-Internal-Key` trong phần đầu yêu cầu. Mỗi dịch vụ chạy độc lập, không nhập trực tiếp mã nguồn của dịch vụ khác.

```text
Giao diện -> order-service -> payment-service -> Stripe / VNPay
                  ^                  |
                  |                  v
           API nội bộ  <-  Kết quả đã xác minh từ cổng thanh toán
                  |
                  v
         Trừ tồn kho hoặc hủy giữ hàng
```

## Cài đặt và cấu hình

1. Chạy `npm run install:all` để cài đặt các thư viện cần thiết. Nếu đã cài đặt dự án, chỉ cần chạy `npm --prefix services/payment-service ci` để bổ sung dịch vụ thanh toán.
2. Sao chép `services/payment-service/.env.example` thành `services/payment-service/.env`. Cấu hình `auth-service`, `inventory-service` và `order-service` theo tệp mẫu của từng dịch vụ. Cả ba dịch vụ phải dùng cùng khóa bí mật cho JWT truy cập.
3. Chạy `npm run order:init-db`. **Bước này bắt buộc kể cả với cơ sở dữ liệu hiện có.** Lệnh sẽ thêm hai cột `payment_received_at` và `payment_review_required` mà vẫn giữ nguyên các đơn hàng đã lưu.
4. Tạo khóa bí mật dùng chung bằng lệnh `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Đặt **cùng một giá trị** cho `PAYMENT_INTERNAL_API_KEY` trong `order-service` và `payment-service`. Tuyệt đối không đưa khóa này vào biến môi trường của giao diện. Nếu thiếu khóa, `payment-service` sẽ không khởi động. Các API nội bộ từ chối yêu cầu thiếu khóa hoặc có khóa sai.
5. Đặt `PAYMENT_SERVICE_URL=http://localhost:4009` trong `order-service` và `ORDER_SERVICE_URL=http://localhost:4005` trong `payment-service`. Khi triển khai trên các máy chủ khác nhau, hãy dùng URL nội bộ của từng dịch vụ và dùng HTTPS nếu kết nối đi qua mạng không đáng tin cậy.
6. Mở hai cửa sổ dòng lệnh riêng để chạy `npm run payment:dev` và `npm run order:dev`. Khởi động giao diện và các dịch vụ còn lại theo [hướng dẫn chạy dự án](instructions.md). `payment-service` không cần khởi tạo hay cập nhật cơ sở dữ liệu riêng.

Khi chạy `npm start` tại thư mục gốc, gateway mặc định khởi động cả `payment` và chuyển tiếp các yêu cầu `/api/payments/*` đến cổng 4009. Nếu dùng `GATEWAY_SERVICES`, hãy thêm `payment` vào danh sách dịch vụ của nhóm Commerce. Gateway không công khai các API thanh toán nội bộ. Đặt `PAYMENT_PUBLIC_URL` thành URL gốc công khai của `payment-service` hoặc gateway Commerce.

### Chuyển từ phiên bản tích hợp thanh toán trong `order-service`

- Chuyển các biến `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `VNPAY_TMN_CODE`, `VNPAY_HASH_SECRET` và `VNPAY_URL` từ môi trường của `order-service` sang `payment-service`.
- Thay biến `PUBLIC_URL` dùng cho thanh toán trước đây bằng `PAYMENT_PUBLIC_URL` trong `payment-service`.
- Đăng ký lại các URL nhận kết quả với nhà cung cấp theo hướng dẫn bên dưới. Các đường dẫn cũ `/api/orders/webhooks/stripe` và `/api/orders/payments/vnpay/*` đã bị xóa. Dịch vụ mới vẫn sử dụng được các bản ghi đơn hàng và phiên thanh toán hiện có. Với phiên VNPay đang xử lý còn dùng URL chuyển hướng cũ, khách hàng vẫn có thể mở trang chi tiết đơn hàng trong khi hệ thống cập nhật trạng thái qua URL nhận thông báo (IPN) mới.
- Triển khai đồng thời `order-service` và `payment-service`. Để đặt hàng, `order-service` cần kết nối được với `payment-service`.
- Các URL trên giao diện và các đường dẫn dành cho khách hàng `/api/orders/config`, `/checkout` và `/:orderId/pay` vẫn giữ nguyên. Trước khi chuyển yêu cầu thanh toán giả lập cho `payment-service`, `order-service` kiểm tra xem đơn hàng có thuộc về người gửi yêu cầu hay không.

### Phương thức thanh toán khả dụng

Giao diện gọi `GET /api/orders/config` để lấy danh sách phương thức thanh toán. Nếu không có phương thức nào khả dụng, trang thanh toán hiển thị thông báo và vô hiệu hóa nút đặt hàng.

- **Stripe** yêu cầu cả khóa API và khóa bí mật của webhook.
- **VNPay** yêu cầu mã đơn vị chấp nhận thanh toán và khóa bí mật để ký dữ liệu.
- **Thanh toán giả lập** luôn bị tắt trong môi trường chính thức (`production`), bất kể giá trị của `ENABLE_DEMO_ENDPOINTS`.

### Stripe

Khai báo các biến sau trong `services/payment-service/.env`.

```dotenv
STRIPE_SECRET_KEY=sk_test_replace_me
STRIPE_WEBHOOK_SECRET=whsec_replace_me
CLIENT_URL=http://localhost:3000
```

Khi kiểm thử trên máy cá nhân, chạy lệnh sau để chuyển tiếp sự kiện từ Stripe về dịch vụ thanh toán.

```sh
stripe listen --events checkout.session.completed,checkout.session.async_payment_succeeded,checkout.session.async_payment_failed,checkout.session.expired --forward-to localhost:4009/api/payments/webhooks/stripe
```

Sao chép khóa ký mà Stripe CLI hiển thị vào `STRIPE_WEBHOOK_SECRET` rồi khởi động lại `payment-service`. Khi triển khai, đăng ký URL HTTPS công khai có đường dẫn `/api/payments/webhooks/stripe` với cùng các sự kiện trên và chọn định dạng dữ liệu **snapshot**. Dùng khóa ký của webhook đã đăng ký thay cho khóa của Stripe CLI.

Mỗi phiên thanh toán sử dụng tổng tiền bằng VND đã lưu trong đơn hàng và một khóa chống xử lý trùng (`idempotency key`) được giữ nguyên khi gửi lại yêu cầu tới Stripe. Stripe Checkout chỉ chấp nhận thanh toán bằng thẻ. Máy chủ xác minh chữ ký trên nội dung gốc của yêu cầu và kiểm tra dấu thời gian. Trước khi cập nhật trạng thái, hệ thống khóa bản ghi đơn hàng để đối chiếu mã phiên, nhà cung cấp, số tiền và loại tiền tệ.

Xem [hướng dẫn cấu hình webhook của Stripe](https://docs.stripe.com/webhooks) và [API tạo phiên Stripe Checkout](https://docs.stripe.com/api/checkout/sessions/create).

### VNPay

Khai báo các biến sau trong `services/payment-service/.env`.

```dotenv
VNPAY_TMN_CODE=replace_me
VNPAY_HASH_SECRET=replace_me
VNPAY_URL=https://sandbox.vnpayment.vn/paymentv2/vpcpay.html
PAYMENT_PUBLIC_URL=https://your-public-payment-service.example
CLIENT_URL=http://localhost:3000
```

Đăng ký URL nhận thông báo kết quả giao dịch (IPN) `PAYMENT_PUBLIC_URL/api/payments/vnpay/ipn` với VNPay. VNPay phải truy cập được URL này từ bên ngoài nên chỉ dùng `localhost` là chưa đủ. Hệ thống tự động thêm đường dẫn chuyển hướng `/api/payments/vnpay/return` và thời điểm hết hạn giữ hàng vào URL thanh toán. Số tiền gửi đến VNPay bằng số tiền tính theo VND nhân với 100.

**Chỉ thông báo IPN đã xác minh mới cập nhật đơn hàng.** Khi trình duyệt quay lại từ VNPay, hệ thống kiểm tra các tham số và chuyển khách hàng đến trang đơn hàng. Trang này định kỳ gọi API đơn hàng có xác thực để lấy trạng thái mới nhất.

| Mã phản hồi IPN | Ý nghĩa |
|---|---|
| `00` | Đã xử lý thành công |
| `02` | Đã xử lý thông báo này trước đó |
| `04` | Số tiền không khớp |
| `97` | Tham số hoặc chữ ký không hợp lệ |
| `99` | Cần thử xử lý lại |

Xem [tài liệu tích hợp VNPay](https://sandbox.vnpayment.vn/apis/docs/thanh-toan-pay/pay.html).

## Xử lý thanh toán và khôi phục khi có sự cố

### Đặt hàng và xác nhận thanh toán

- Khi đặt hàng, yêu cầu phải chỉ định một `payment_method` khả dụng và gửi kèm trường `Idempotency-Key` trong phần đầu HTTP như trước. Máy chủ lấy giá từ dịch vụ tồn kho và tính tổng tiền sau khi áp dụng mã giảm giá.
- Trang chi tiết đơn hàng hiển thị liên kết thanh toán của nhà cung cấp cho đến khi hết hạn giữ hàng. Trang này chỉ xác nhận thanh toán dựa trên trạng thái đã lưu. Tham số `?payment=success` trên URL không có giá trị xác nhận.
- Khi xác minh được giao dịch thành công, hệ thống trừ số hàng đã giữ khỏi tồn kho và xác nhận các kiện hàng. Nếu nhà cung cấp gửi lại kết quả, hệ thống không trừ kho lần nữa, kể cả khi đơn hàng đã hoàn tất. Khi xác minh được giao dịch thất bại, hệ thống hủy giữ hàng và hoàn lại lượt sử dụng mã giảm giá.

### Gián đoạn dịch vụ và yêu cầu thử lại

- Nếu cơ sở dữ liệu hoặc dịch vụ tồn kho gặp sự cố, hệ thống yêu cầu nhà cung cấp gửi lại thông báo. Hệ thống cũng yêu cầu gửi lại nếu thông báo đến trước khi lưu xong phiên thanh toán.
- Khi `order-service` ngừng hoạt động, webhook Stripe trả về HTTP `503` và API nhận IPN của VNPay trả về mã `99` để nhà cung cấp có thể thử lại.
- Khi `payment-service` ngừng hoạt động, API đặt hàng và API lấy cấu hình thanh toán trả về HTTP `503`. Các yêu cầu hoàn tiền chưa rõ kết quả vẫn ở trạng thái `REFUND_PENDING` để đối soát.

### Hoàn tiền và thanh toán muộn

Mỗi yêu cầu hoàn tiền dùng một khóa chống xử lý trùng được tạo từ mã yêu cầu hủy đơn hàng con hoặc mã yêu cầu trả hàng. `payment-service` gửi cùng khóa này đến Stripe mỗi lần thử lại để tránh hoàn tiền nhiều lần. Với VNPay, nhân viên vận hành vẫn phải xử lý hoàn tiền thủ công.

Nếu khách hàng thanh toán thành công sau khi đơn đã bị hủy, hết hạn hoặc sau khi dịch vụ tồn kho đã hủy giữ hàng, hệ thống ghi nhận khoản tiền và đặt `payment_review_required = TRUE`. Đơn hàng không được kích hoạt lại. Khách hàng sẽ thấy thông báo khoản thanh toán đang được xem xét để hoàn tiền.

**Nhân viên vận hành phải đối soát các khoản thanh toán muộn.** Hệ thống lưu các khoản này trong cơ sở dữ liệu nhưng không tự động hoàn tiền. Quy trình hoàn tiền khi hủy đơn hàng con hoặc trả hàng được xử lý riêng. Phiên Stripe có thể vẫn còn hiệu lực sau khi hết hạn giữ hàng, nên khách hàng vẫn có thể thanh toán muộn qua liên kết cũ.

Dùng truy vấn sau để liệt kê các khoản thanh toán muộn đang chờ đối soát.

```sql
SELECT id, order_code, payment_method, payment_session_id,
       total_amount, currency, payment_received_at
FROM orders
WHERE payment_review_required = TRUE
ORDER BY payment_received_at;
```

Kiểm tra giao dịch trên trang quản trị của nhà cung cấp và hoàn tiền tại đó nếu cần. Chỉ bỏ cờ yêu cầu đối soát sau khi đã ghi lại kết quả xử lý trong nhật ký vận hành.

## Kiểm thử

Chạy lệnh sau với **Node.js 24**.

```sh
npm run payment:test
```

Lệnh này chạy bộ kiểm thử của cả hai dịch vụ trong cùng tiến trình, sử dụng tính năng giả lập mô-đun đang ở giai đoạn thử nghiệm của Node.js. Các bài kiểm thử mở cổng HTTP trên máy cục bộ để kiểm tra giao tiếp giữa hai dịch vụ và mô phỏng các thao tác với hạ tầng cùng cổng thanh toán. Bộ kiểm thử không thu tiền hay kết nối đến nhà cung cấp thật.

Các bài kiểm thử bao gồm các trường hợp sau.

- Xác minh chữ ký, phát hiện dữ liệu bị sửa đổi và đối chiếu nhà cung cấp, mã phiên, số tiền và loại tiền tệ với đơn hàng.
- Xác thực nội bộ và kiểm tra việc vô hiệu hóa thanh toán giả lập trong môi trường chính thức.
- Phân biệt thông báo IPN với yêu cầu từ trình duyệt khi quay lại từ VNPay và xử lý thông báo gửi lặp.
- Xử lý lỗi tồn kho, hết hạn giữ hàng, gián đoạn dịch vụ và ngăn hoàn tiền trùng khi thử lại.

Trước khi triển khai, hãy kiểm thử tích hợp với cơ sở dữ liệu và dịch vụ tồn kho đã cấu hình. Thực hiện trọn vẹn một giao dịch mua hàng trong môi trường thử nghiệm (sandbox) của từng nhà cung cấp đã cấu hình. Kiểm tra thêm các trường hợp thanh toán bị từ chối hoặc bị hủy, thông báo gửi lặp và thanh toán sau khi hết hạn giữ hàng. Bộ kiểm thử tự động không thay thế được bước kiểm tra tích hợp này.

## Các API và yêu cầu truy cập

| Dịch vụ | Phương thức và đường dẫn | Yêu cầu truy cập và xử lý |
|---|---|---|
| `payment-service` | `GET /health`, `GET /api/payments/health` | Công khai, dùng để kiểm tra dịch vụ có đang chạy hay không |
| `payment-service` | `POST /api/payments/webhooks/stripe` | Chữ ký Stripe |
| `payment-service` | `GET /api/payments/vnpay/ipn`, `GET /api/payments/vnpay/return` | Chữ ký VNPay |
| `payment-service` | `GET /internal/payments/config` | Khóa bí mật dùng chung |
| `payment-service` | `POST /internal/payments/sessions` | Khóa bí mật dùng chung và dữ liệu đơn hàng tại thời điểm tạo phiên do `order-service` cung cấp |
| `payment-service` | `POST /internal/payments/mock` | Khóa bí mật dùng chung, chỉ khả dụng ngoài môi trường chính thức khi bật thanh toán giả lập |
| `payment-service` | `POST /internal/payments/refunds` | Khóa bí mật dùng chung và khóa chống xử lý trùng giữ nguyên khi thử lại |
| `order-service` | `GET /internal/payments/sessions/:method/:sessionId` | Khóa bí mật dùng chung, chỉ trả về thông tin thanh toán tối thiểu |
| `order-service` | `POST /internal/payments/results` | Khóa bí mật dùng chung, `order-service` khóa bản ghi đơn hàng khi xác minh thanh toán |
