# Phạm vi trách nhiệm của dịch vụ thanh toán

`payment-service` (cổng HTTP 4009) quản lý phiên thanh toán với Stripe và VNPay, xác minh chữ ký, xử lý thanh toán giả lập và hoàn tiền. `order-service` (cổng HTTP 4005) gọi `payment-service` qua HTTP có xác thực. Sau khi xác minh kết quả, `payment-service` gửi kết quả về API thanh toán nội bộ của `order-service`.

`order-service` lưu trạng thái đơn hàng và thông tin giữ hàng trong cơ sở dữ liệu của mình. `payment-service` không truy cập cơ sở dữ liệu và có thể triển khai độc lập. Xem [đặc tả API thanh toán](PAYMENT.md).

# Tài Liệu Kiến Trúc & Giải Thích Chi Tiết Phân Hệ 1 (Auth, User & Bảo Mật)

> **Mục đích tài liệu:** Phân tích 100% luồng hoạt động thực tế của hệ thống hiện tại (từ giao diện **Frontend Next.js**, qua **API / Middleware / Controller của `auth-service`**, xuống tới **NeonDB PostgreSQL** và **Upstash Redis / Lua Scripts**) cho toàn bộ các tính năng thuộc **Phân hệ 1** trong `plan.md`.

---

## 1. Tổng Quan Kiến Trúc Hệ Thống Hiện Tại

### 1.1. Sơ Đồ Kiến Trúc Tổng Thể (High-Level Architecture)

```mermaid
flowchart TB
    subgraph Browser["Trình duyệt Người dùng (Client)"]
        Memory["RAM (Biến JS currentAccessToken)\nLưu Access Token (15 phút)"]
        Cookies["Cookies Trình duyệt\n1. refreshToken (httpOnly, 7 ngày)\n2. auth_session=1 (Readable, 7 ngày)"]
        NextUI["Next.js 16 App Router (:3000)\nPages: /, /signin, /signup, /account, /orders, /checkout"]
    end

    subgraph Edge["Next.js Edge / Server"]
        NextMW["src/middleware.js\nKiểm tra cookie auth_session / refreshToken\nChặn truy cập /account, /orders, /checkout"]
    end

    subgraph Backend["auth-service (Express.js — Port 4001)"]
        CORS["CORS (credentials: true) + cookie-parser"]
        RL["Rate Limiter Middleware\n(Lua Sliding Window Log)"]
        AuthMW["verifyAccessToken Middleware\n(Kiểm tra chữ ký JWT Access Token)"]
        ActiveMW["requireActiveSession Middleware\n(Kiểm tra session còn sống trên Redis)"]
        RBACMW["requireRole(..., { fresh: true })\n(Kiểm tra role trong JWT hoặc NeonDB)"]
        Controllers["Controllers\nauth | session | address | seller"]
    end

    subgraph Storage["Tầng Lưu Trữ Đám Mây (Cloud Data Layer)"]
        Redis[("Upstash Redis (Serverless RAM)\n- SET auth:sessions:<userId>\n- HASH auth:session:<userId>:<sid>\n- ZSET rl:<name>:<identifier>\n- 3 Lua Scripts nguyên tử")]
        Neon[("NeonDB PostgreSQL (Serverless DB)\n- Bảng users\n- Bảng addresses\n- Bảng seller_applications")]
    end

    NextUI -->|Điều hướng trang| NextMW
    NextUI <-->|Axios + Bearer Token + httpOnly Cookie| CORS
    CORS --> RL --> AuthMW --> ActiveMW --> RBACMW --> Controllers
    Controllers <-->|ioredis + Lua Scripts| Redis
    Controllers <-->|pg Pool + SQL Transactions| Neon
```

---

### 1.2. Bản Đồ Toàn Bộ Các File Trong Codebase Hiện Tại

#### A. Backend (`services/auth-service/`)
| Đường dẫn File | Vai trò cốt lõi trong hệ thống |
| :--- | :--- |
| `src/index.js` | Khởi tạo Express server (`:4001`), cấu hình `trust proxy`, CORS (`credentials: true`), `cookieParser()`, healthcheck (`/health`, `/api/auth/health`), gắn router `/api/auth`. |
| `src/config/db.js` | Quản lý kết nối `pg.Pool` tới **NeonDB** (`connectionTimeoutMillis: 30000` cho cold-start), hàm `query()` có log thời gian chạy, và hàm `withTransaction(fn)` tự động `BEGIN` / `COMMIT` / `ROLLBACK`. |
| `src/config/redis.js` | Quản lý kết nối `ioredis` tới **Upstash Redis** (TLS `rediss://`) và đăng ký **3 Lua Scripts nguyên tử**: `rotateSession`, `touchSession`, `slidingWindowLimit`. |
| `src/utils/tokens.js` | Ký và xác thực JWT: `signAccessToken(user, sid)` (payload `{ userId, email, role, sid }`, hạn `15m`) và `signRefreshToken({ userId, sid, jti })` (hạn `7d`). |
| `src/utils/cookies.js` | Cấp phát và xóa bộ đôi cookie: `refreshToken` (`httpOnly: true`, chống XSS) và `auth_session='1'` (`httpOnly: false`, để Next.js nhận biết trạng thái đăng nhập). |
| `src/utils/userAgent.js` | Phân tích chuỗi `User-Agent` của trình duyệt thành `{ browser, os }` (VD: `{ browser: 'Edge', os: 'Windows' }`). |
| `src/services/session.service.js` | Tầng nghiệp vụ thao tác trực tiếp với Redis cho phiên đa thiết bị: `createSession`, `rotateSession`, `sessionExists`, `revokeSession`, `revokeOtherSessions`, `revokeAllSessions`, `listSessions`, `touchSession`. |
| `src/middleware/auth.middleware.js` | Middleware `verifyAccessToken`: Đọc header `Authorization: Bearer <token>`, giải mã JWT và gán `req.user = { userId, email, role, sid, iat, exp }`. |
| `src/middleware/rateLimit.middleware.js` | Middleware `rateLimit(...)`: Thực thi thuật toán Sliding Window Log qua Lua Script trên Redis; cung cấp `emailKey` (băm SHA-256 email) và `userIdKey`. |
| `src/middleware/rbac.middleware.js` | Middleware `requireRole(...roles, { fresh })` kiểm tra phân quyền (`customer`, `seller`, `admin`) và `requireActiveSession` kiểm tra phiên thiết bị chưa bị thu hồi. |
| `src/controllers/auth.controller.js` | Xử lý 5 API xác thực gốc: `signup`, `signin`, `signout`, `refresh` (Rotation + Reuse Detection), `getCurrentUser` (`/me`). |
| `src/controllers/session.controller.js` | Xử lý 3 API quản lý thiết bị: `getSessions`, `deleteSession`, `logoutOtherSessions`. |
| `src/controllers/address.controller.js` | Xử lý 5 API sổ địa chỉ: `listAddresses`, `createAddress`, `updateAddress`, `setDefaultAddress`, `deleteAddress`. |
| `src/controllers/seller.controller.js` | Xử lý 5 API nâng cấp Seller: `applyForSeller`, `getMyApplication` (cho Customer) và `listApplications`, `approveApplication`, `rejectApplication` (cho Admin). |
| `src/routes/auth.routes.js` | Định tuyến toàn bộ 18 endpoints của `/api/auth/*` và gắn các bộ Rate Limiter + Middleware bảo vệ tương ứng. |
| `src/scripts/init-db.js` | Script migration khởi tạo extension `pgcrypto`, 3 bảng (`users`, `addresses`, `seller_applications`), các `CHECK` constraints và Partial Unique Indexes. |
| `src/scripts/create-admin.js` | Script CLI tạo mới tài khoản `admin` hoặc nâng quyền một tài khoản có sẵn lên `admin`. |

#### B. Frontend (`frontend/`)
| Đường dẫn File | Vai trò cốt lõi trong hệ thống |
| :--- | :--- |
| `src/lib/axios.js` | Khởi tạo Axios instance (`withCredentials: true`), lưu `currentAccessToken` trong biến RAM, tự động đính kèm Bearer token, bắt lỗi `401` để tự động gọi `/api/auth/refresh` theo cơ chế **Single-Flight** (`refreshPromise`) và retry khi gặp `409 REFRESH_IN_PROGRESS`. |
| `src/context/AuthContext.jsx` | Quản lý state toàn cục `{ user, accessToken, loading, isAuthenticated }`, tự động khôi phục phiên khi F5 trang (`checkAuth`), lắng nghe sự kiện `auth:session_expired`. |
| `src/middleware.js` | Next.js Middleware chặn người dùng chưa đăng nhập khi vào `/orders`, `/checkout`, `/account` và chuyển hướng sang `/signin?redirect=...`. |
| `src/lib/format.js` | Tiện ích chuẩn hóa thông báo lỗi từ Axios (`getErrorMessage`) và định dạng thời gian tương đối (`timeAgo`: *"just now"*, *"5 minutes ago"*). |
| `src/app/page.jsx` | Trang chủ hiển thị thông tin tổng quan tài khoản, điều hướng tới `/account`, `/orders`, `/checkout` và công cụ test nhanh session. |
| `src/app/(auth)/signin/page.jsx` | Giao diện Đăng nhập, kiểm tra định dạng đầu vào, gọi `signin()` và điều hướng về trang `redirect`. |
| `src/app/(auth)/signup/page.jsx` | Giao diện Đăng ký tài khoản mới, sau khi đăng ký thành công sẽ tự động gọi `signin()` và chuyển trang. |
| `src/app/account/page.jsx` | Trang **Settings & security** tập hợp 4 bảng điều khiển: Hồ sơ cá nhân, Quản lý thiết bị, Sổ địa chỉ, và Đăng ký/Xét duyệt Seller. |
| `src/components/account/SessionsPanel.jsx` | Giao diện liệt kê các thiết bị đang đăng nhập, nút đăng xuất từng thiết bị và nút *"Sign out of other devices"*. |
| `src/components/account/AddressesPanel.jsx` | Giao diện CRUD sổ địa chỉ, gắn nhãn `Home`/`Company`/`Other`, đặt địa chỉ mặc định. |
| `src/components/account/SellerPanel.jsx` | Giao diện dành cho `customer` nộp đơn mở gian hàng, xem trạng thái `pending`/`approved`/`rejected` và tự động làm mới token khi được duyệt. |
| `src/components/account/AdminSellerReview.jsx` | Giao diện dành riêng cho `admin` xem danh sách đơn đăng ký Seller đang chờ, nhập ghi chú và bấm **Approve** / **Reject**. |

---

## 2. Giải Thích Chi Tiết Nền Tảng Xác Thực Cốt Lõi (Core Auth Flow)

Trước khi đi vào 4 Sub-features nâng cao, toàn bộ hệ thống vận hành dựa trên mô hình **Dual-Token (Access Token trong RAM + Refresh Token trong `httpOnly` Cookie)**:

1. **Tại sao không lưu Access Token vào `localStorage`?**
   - Nếu lưu vào `localStorage`, bất kỳ đoạn mã độc XSS nào chạy được trên trình duyệt đều có thể đọc `localStorage.getItem('token')` và đánh cắp tài khoản.
   - Hệ thống hiện tại lưu `currentAccessToken` **hoàn toàn trong biến bộ nhớ RAM của JavaScript** (`frontend/src/lib/axios.js` dòng 6) và React state (`AuthContext.jsx` dòng 10). Khi đóng tab hoặc F5, biến RAM biến mất nhưng được khôi phục an toàn thông qua cookie `refreshToken`.
2. **Tại sao cần 2 Cookies (`refreshToken` và `auth_session`)?**
   - **`refreshToken` (`httpOnly: true`, `sameSite: lax/none`, `maxAge: 7 ngày`):** JavaScript ở trình duyệt (`document.cookie`) **tuyệt đối không thể đọc được** cookie này, giúp chống tấn công XSS đánh cắp Refresh Token. Trình duyệt chỉ tự động đính kèm nó khi gọi API tới `auth-service`.
   - **`auth_session=1` (`httpOnly: false`, `maxAge: 7 ngày`):** Không chứa bất kỳ thông tin nhạy cảm nào, chỉ đóng vai trò là "cờ báo hiệu" (indicator) để:
     - `AuthContext.jsx` (dòng 28) biết có nên gọi `/api/auth/refresh` khi vừa mở trang hay không (tránh việc khách vãng lai chưa đăng nhập mà mỗi lần vào trang chủ lại bắn 1 request `/refresh` bị lỗi 401 đỏ lòm trong Console).
     - `frontend/src/middleware.js` (dòng 11) kiểm tra nhanh ở phía Next.js để chuyển hướng các trang `/account`, `/orders`, `/checkout` về `/signin`.

---

## 3. Giải Thích Chi Tiết 100% Các Sub-Features Của Phân Hệ 1

---

### SUB-FEATURE 1: Refresh Token Rotation & Reuse Detection (Xoay Vòng Token & Phát Hiện Đánh Cắp)

#### A. Bài toán bảo mật cần giải quyết
Nếu một Refresh Token có hạn 7 ngày và được giữ nguyên không đổi suốt 7 ngày đó: giả sử kẻ tấn công (Hacker) đánh cắp được chuỗi Refresh Token này, cả Hacker lẫn chủ tài khoản đều có thể âm thầm dùng chung nó để lấy Access Token mới suốt 7 ngày mà hệ thống không hề hay biết.

Cơ chế **Refresh Token Rotation & Reuse Detection** giải quyết triệt để vấn đề này:
- **Rotation (Xoay vòng):** Mỗi Refresh Token chỉ có giá trị sử dụng **đúng 1 lần duy nhất**. Ngay khi dùng để đổi lấy Access Token mới, Refresh Token cũ bị hủy ngay lập tức và thay bằng một Refresh Token mới (có mã định danh `jti` mới).
- **Reuse Detection (Phát hiện dùng lại):** Nếu một Refresh Token có chữ ký JWT hợp lệ nhưng mã `jti` của nó đã bị xoay vòng từ trước mà vẫn được gửi lên server $\rightarrow$ Chắc chắn đã có ít nhất 2 bên (chủ tài khoản và kẻ trộm) cùng nắm giữ token đó. Hệ thống lập tức **xóa sạch toàn bộ phiên đăng nhập trên mọi thiết bị** của User đó trên Redis để cưỡng chế đăng xuất tất cả.

---

#### B. Thiết kế Dữ liệu trên Upstash Redis & Cấu trúc JWT

1. **Cấu trúc Payload của 2 loại JWT (`src/utils/tokens.js`):**
   - **Access Token (Hạn 15 phút):**
     ```json
     {
       "userId": "d290f1ee-6c54-4b01-90e6-d701748f0851",
       "email": "user@example.com",
       "role": "customer",
       "sid": "7c9e6679-7425-40de-944b-e07fc1f90ae7"
     }
     ```
   - **Refresh Token (Hạn 7 ngày):**
     ```json
     {
       "userId": "d290f1ee-6c54-4b01-90e6-d701748f0851",
       "sid": "7c9e6679-7425-40de-944b-e07fc1f90ae7",
       "jti": "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d"
     }
     ```
     Trong đó:
     - `sid` (*Session ID*): Định danh duy nhất cho **phiên đăng nhập trên thiết bị đó** (giữ nguyên suốt vòng đời đăng nhập của thiết bị).
     - `jti` (*JWT ID*): Định danh duy nhất cho **lượt cấp phát Refresh Token hiện tại** (thay đổi mới hoàn toàn sau mỗi lần gọi `/api/auth/refresh`).

2. **Cấu trúc Redis Hash lưu trạng thái của từng thiết bị (`auth:session:<userId>:<sid>`):**
   | Trường trong Hash | Ý nghĩa |
   | :--- | :--- |
   | `jti` | Mã `jti` của Refresh Token **đang hợp lệ duy nhất hiện tại**. |
   | `prev_jti` | Mã `jti` của Refresh Token **vừa mới bị thay thế ở lần xoay liền trước**. |
   | `rotated_at` | Thời điểm xoay token gần nhất (Unix timestamp tính bằng mili-giây). |
   | `ip` | Địa chỉ IP của thiết bị ở lần hoạt động gần nhất. |
   | `user_agent` | Chuỗi User-Agent của trình duyệt (tối đa 300 ký tự). |
   | `created_at` | Thời điểm đăng nhập ban đầu (mili-giây). |
   | `last_active` | Thời điểm hoạt động gần nhất (mili-giây). |

---

#### C. Luồng Hoạt Động Tại Backend (Lua Script Nguyên Tử & Controller)

```mermaid
sequenceDiagram
    autonumber
    participant Client as Trình duyệt / Kẻ tấn công
    participant Ctrl as auth.controller.js (refresh)
    participant Redis as Upstash Redis (Lua rotateSession)
    participant DB as NeonDB (Bảng users)

    Client->>Ctrl: POST /api/auth/refresh (Cookie: refreshToken chứa userId, sid, presentedJti)
    Ctrl->>Ctrl: verifyRefreshToken(refreshToken) kiểm tra chữ ký & hạn 7 ngày
    Ctrl->>Redis: Thực thi Lua Script rotateSession(key, presentedJti, newJti, nowMs, graceMs=10000)

    alt Trường hợp 1: Key không tồn tại trên Redis
        Redis-->>Ctrl: 'NO_SESSION'
        Ctrl-->>Client: 401 Unauthorized + Xóa sạch Cookies
    else Trường hợp 2: current jti == presentedJti (Hợp lệ)
        Redis->>Redis: HSET prev_jti=current, jti=newJti, rotated_at=nowMs + EXPIRE 7 ngày
        Redis-->>Ctrl: 'OK'
        Ctrl->>DB: SELECT id, full_name, email, role FROM users WHERE id = userId
        DB-->>Ctrl: Thông tin User mới nhất (cập nhật cả role nếu vừa lên Seller)
        Ctrl-->>Client: 200 OK + AccessToken mới + Set-Cookie refreshToken mới (chứa newJti)
    else Trường hợp 3: prev_jti == presentedJti VÀ (nowMs - rotated_at) <= 10.000ms
        Redis-->>Ctrl: 'RACE' (2 tab trình duyệt cùng refresh song song)
        Ctrl-->>Client: 409 Conflict (code: 'REFRESH_IN_PROGRESS', KHÔNG xóa cookie)
    else Trường hợp 4: presentedJti là token cũ ngoài cửa sổ 10s (Dấu hiệu bị đánh cắp!)
        Redis-->>Ctrl: 'REUSE'
        Ctrl->>Redis: revokeAllSessions(userId) -> Xóa sạch auth:sessions:<userId> & mọi thiết bị!
        Ctrl-->>Client: 401 Unauthorized (code: 'TOKEN_REUSE_DETECTED') + Xóa sạch Cookies
    end
```

1. **Giải thích Lua Script `rotateSession` (`src/config/redis.js` dòng 73–101):**
   - Tại sao bắt buộc phải dùng Lua Script mà không dùng lệnh `HGET` rồi `HSET` rời rạc trong Node.js?
   - Vì nếu 2 requests gửi lên cùng một mili-giây, việc đọc `HGET` ở Node.js rồi mới `HSET` sẽ gây ra **Race Condition** (cả 2 cùng đọc thấy `current == ARGV[1]` và cùng vượt qua). Khi viết bằng Lua Script, Redis thực thi toàn bộ khối lệnh **nguyên tử (atomic)** trong một bước duy nhất:
     - Kiểm tra `EXISTS KEYS[1] == 0` $\rightarrow$ trả về `'NO_SESSION'`.
     - Lấy `current = HGET(KEYS[1], 'jti')`. Nếu khớp với `presentedJti` (`ARGV[1]`): đẩy `current` sang `prev_jti`, ghi đè `jti = newJti` (`ARGV[2]`), cập nhật `rotated_at`, `last_active`, `ip`, `user_agent`, gia hạn TTL 7 ngày và trả về `'OK'`.
     - Nếu không khớp `current`, kiểm tra xem có phải là `prev_jti` vừa mới xoay trong vòng `graceMs` (`10.000ms` = 10 giây) hay không. Nếu đúng $\rightarrow$ trả về `'RACE'`.
     - Mọi trường hợp còn lại $\rightarrow$ trả về `'REUSE'` (Token cũ đã bị hủy từ lâu mà vẫn gửi lên!).
2. **Xử lý kịch bản chống hack trong `auth.controller.js` (dòng 277–292):**
   - Ngay khi nhận kết quả `status === 'REUSE'`, controller ghi log cảnh báo bảo mật `[Security] Refresh token reuse detected...` và gọi `await revokeAllSessions(decoded.userId)`.
   - Hàm `revokeAllSessions` (`session.service.js` dòng 109–117) lấy toàn bộ danh sách `sid` trong `SMEMBERS auth:sessions:<userId>`, dùng `redis.multi()` xóa tất cả các key `auth:session:<userId>:<sid>` và xóa luôn set `auth:sessions:<userId>`. Mọi thiết bị (kể cả thiết bị của Hacker lẫn chủ tài khoản) đều bị đăng xuất ngay lập tức.

---

#### D. Luồng Hoạt Động Tại Frontend (`frontend/src/lib/axios.js` & `AuthContext.jsx`)

1. **Cơ chế Single-Flight Refresh (`axios.js` dòng 47–60):**
   - Vì mỗi Refresh Token chỉ dùng được **1 lần**, nếu trên cùng 1 trang có 3 components (`SessionsPanel`, `AddressesPanel`, `SellerPanel`) cùng gọi API bị lỗi `401` (hoặc React StrictMode ở chế độ development chạy `useEffect` 2 lần liên tiếp), việc bắn 2-3 requests `/api/auth/refresh` song song sẽ khiến request thứ 2 gửi lên token cũ.
   - Biến `let refreshPromise = null` đảm bảo: khi có 1 lệnh gọi `refreshSession()` đang chạy, mọi lệnh gọi `refreshSession()` khác phát sinh cùng lúc sẽ **dùng chung chính Promise đó** chứ không tạo thêm HTTP request mới.
2. **Tự động Retry khi gặp `409 REFRESH_IN_PROGRESS` (`axios.js` dòng 18–42):**
   - Nếu người dùng mở 2 tab trình duyệt khác nhau (mỗi tab là 1 vùng nhớ JS riêng nên không chia sẻ `refreshPromise`), và cả 2 tab tình cờ gọi `/refresh` cùng lúc:
     - Tab 1 nhận `200 OK` và trình duyệt tự động lưu cookie `refreshToken` mới.
     - Tab 2 nhận `409 REFRESH_IN_PROGRESS` (nhờ cơ chế `RACE` 10 giây trên Redis). Hàm `performRefresh` tại Tab 2 tự động chờ `500ms` (`await sleep(500)`) rồi gọi lại `/api/auth/refresh` lần 2 — lúc này trình duyệt đã gửi kèm cookie mới do Tab 1 vừa nhận được, giúp cả 2 tab hoạt động mượt mà mà không bị đăng xuất nhầm.
3. **Bảo vệ phiên khi Redis hoặc mạng tạm thời gián đoạn (`Fail-Closed` ở Server, giữ trạng thái ở Client):**
   - Nếu Upstash Redis bị mất kết nối tạm thời, `signin` và `refresh` trả về `503 Service Unavailable` (`SESSION_STORE_UNAVAILABLE`) và **không xóa cookie của trình duyệt**.
   - Ở `AuthContext.jsx` (dòng 53–55) và `axios.js` (dòng 120), hàm `isSessionGone(error)` chỉ xóa cookie `auth_session` khi server trả về `401` hoặc `404`. Nếu gặp lỗi `503` hoặc rớt mạng, phiên đăng nhập của người dùng không bị mất oan.

---

### SUB-FEATURE 2: Quản Lý Phiên Đăng Nhập Đa Thiết Bị (Multi-Device Session Management)

#### A. Thiết kế Dữ liệu trên Upstash Redis
Thay vì chỉ lưu 1 key chuỗi `auth:rt:<userId>` (khiến đăng nhập ở điện thoại sẽ ghi đè làm văng phiên ở máy tính), hệ thống sử dụng kết hợp **Redis `SET`** và **Redis `HASH`**:

```mermaid
flowchart LR
    UserSet["SET: auth:sessions:<userId>\n(TTL: 7 ngày)"]
    UserSet --> Sid1["sid_1 (Chrome / Windows)"]
    UserSet --> Sid2["sid_2 (Safari / iOS)"]
    UserSet --> Sid3["sid_3 (Edge / macOS)"]

    Sid1 --> Hash1["HASH: auth:session:<userId>:sid_1\n{ jti, prev_jti, ip, user_agent, created_at, last_active }\n(TTL: 7 ngày)"]
    Sid2 --> Hash2["HASH: auth:session:<userId>:sid_2\n{ jti, prev_jti, ip, user_agent, created_at, last_active }\n(TTL: 7 ngày)"]
    Sid3 --> Hash3["HASH: auth:session:<userId>:sid_3\n{ jti, prev_jti, ip, user_agent, created_at, last_active }\n(TTL: 7 ngày)"]
```

---

#### B. Luồng Hoạt Động Tại Backend (`session.service.js`, `session.controller.js`, `rbac.middleware.js`)

1. **Khi Đăng nhập (`createSession` — `session.service.js` dòng 29–49):**
   - Sinh `sid = randomUUID()` và `jti = randomUUID()`.
   - Chạy một `redis.multi()` (Transaction) gồm 4 lệnh:
     1. `HSET auth:session:<userId>:<sid>` lưu `{ jti, ip, user_agent, created_at, last_active }`.
     2. `EXPIRE auth:session:<userId>:<sid> 604800` (7 ngày).
     3. `SADD auth:sessions:<userId> <sid>` (thêm `sid` vào danh sách thiết bị của user).
     4. `EXPIRE auth:sessions:<userId> 604800`.
2. **Khi Xem danh sách thiết bị (`GET /api/auth/sessions` — `session.controller.js` dòng 22–30):**
   - Đi qua chuỗi middleware: `verifyAccessToken` $\rightarrow$ `requireActiveSession` (đảm bảo thiết bị đang gọi chưa bị thu hồi phiên).
   - Gọi `touchSession(userId, sid)` thực thi Lua Script `touchSession`:
     ```lua
     if redis.call('EXISTS', KEYS[1]) == 1 then
       redis.call('HSET', KEYS[1], 'last_active', ARGV[1])
       return 1
     end
     return 0
     ```
     *(Lý do dùng Lua: Nếu gọi `HSET` trực tiếp vào một key vừa mới bị xóa hoặc hết hạn, Redis sẽ tự tạo lại một Hash mới không có TTL và không có `jti`. Lua Script kiểm tra `EXISTS == 1` trước khi `HSET` để tránh làm "sống lại" một phiên đã chết).*
   - Hàm `listSessions(userId, currentSid)` (`session.service.js` dòng 123–158):
     - Lấy toàn bộ `sids` bằng `SMEMBERS auth:sessions:<userId>`.
     - Dùng `redis.pipeline()` gọi `HGETALL` cho tất cả `sids` chỉ trong **1 vòng mạng (1 network round-trip)**.
     - **Lazy Cleanup (Dọn rác tự động):** Nếu một `sid` nào đó trong `SET` mà `HASH` của nó đã hết hạn TTL 7 ngày (rỗng), hệ thống gom vào mảng `stale` và gọi `SREM auth:sessions:<userId>` để dọn sạch.
     - Dùng `parseUserAgent(data.user_agent)` (`src/utils/userAgent.js`) để bóc tách tên trình duyệt (`Edge`, `Opera`, `Firefox`, `Chrome`, `Safari`) và hệ điều hành (`Windows`, `Android`, `iOS`, `macOS`, `Linux`).
     - Đánh dấu `current: sid === currentSid` cho thiết bị đang gọi API và sắp xếp giảm dần theo `last_active`.
3. **Khi Đăng xuất 1 thiết bị từ xa (`DELETE /api/auth/sessions/:sid` — `session.controller.js` dòng 37–60):**
   - Kiểm tra `sid` có đúng định dạng UUID không; chặn trường hợp tự xóa chính `currentSid` của mình (hướng dẫn dùng `/signout`).
   - Gọi `revokeSession(userId, sid)`: chạy `MULTI` xóa `DEL auth:session:<userId>:<sid>` và `SREM auth:sessions:<userId> <sid>`.
4. **Khi bấm "Đăng xuất khỏi các thiết bị khác" (`POST /api/auth/sessions/logout-others` — dòng 67–82):**
   - Hàm `revokeOtherSessions(userId, keepSid)` lọc tất cả `sid !== keepSid` trong `SET`, sau đó xóa toàn bộ các `HASH` của thiết bị khác và rút chúng khỏi `SET` trong một `MULTI` duy nhất, giữ lại đúng phiên `keepSid` hiện tại.

---

#### C. Luồng Hoạt Động Tại Frontend (`SessionsPanel.jsx`)
- Khi người dùng mở trang `/account`, component `SessionsPanel` tự động gọi `GET /api/auth/sessions`.
- Hiển thị danh sách thiết bị:
  - Thiết bị có `session.current === true` được gắn huy hiệu màu xanh lá **`This device`** và ẩn nút xóa đơn lẻ.
  - Các thiết bị khác hiển thị nút **`Sign out`** ở từng dòng.
  - Nút **`Sign out of other devices`** ở góc trên phải sẽ tự động bị khóa (`disabled`) nếu `otherCount === 0` (chỉ có 1 thiết bị đang đăng nhập).

---

### SUB-FEATURE 3: Rate Limiting Bằng Thuật Toán Sliding Window Log (Upstash Redis)

#### A. Tại sao chọn Sliding Window Log bằng Lua Script?
Nếu dùng bộ đếm cố định theo phút (`INCR` + `EXPIRE 60` — *Fixed Window*), kẻ tấn công có thể gửi 5 requests ở giây thứ `00:59` và gửi tiếp 5 requests ở giây thứ `01:01` $\rightarrow$ Tổng cộng 10 requests chỉ trong 2 giây mà không bị chặn (hiện tượng *Boundary Burst*).

Hệ thống hiện tại cài đặt thuật toán **Sliding Window Log** bằng cấu trúc **Redis Sorted Set (`ZSET`)** trong Lua Script `slidingWindowLimit` (`src/config/redis.js` dòng 130–151):

```mermaid
flowchart LR
    Req["Request đến Middleware"] --> Lua["Lua: slidingWindowLimit\nKEYS[1] = rl:<name>:<id>"]
    Lua --> Step1["1. ZREMRANGEBYSCORE\nXóa các request cũ hơn (now - windowMs)"]
    Step1 --> Step2["2. ZCARD\nĐếm số request còn lại trong cửa sổ trượt"]
    Step2 --> Check{"count >= limit?"}
    Check -->|Có (Vượt ngưỡng)| Block["Lấy mốc cũ nhất ZRANGE 0 0 WITHSCORES\nTính retryAfter = window - (now - oldest)\nTrả về HTTP 429 + Header Retry-After"]
    Check -->|Không (Hợp lệ)| Allow["3. ZADD KEYS[1] now '<now>-<uuid>'\n4. PEXPIRE KEYS[1] windowMs\nTrả về { allowed: 1, count + 1 }"]
```

#### B. Phân tích Chi tiết Lua Script & Middleware (`src/middleware/rateLimit.middleware.js`)

1. **Cách hoạt động của Lua Script `slidingWindowLimit`:**
   ```lua
   local now = tonumber(ARGV[1])
   local window = tonumber(ARGV[2])
   local limit = tonumber(ARGV[3])

   -- Xóa toàn bộ các lượt gọi đã rơi ra ngoài cửa sổ trượt [now - window, now]
   redis.call('ZREMRANGEBYSCORE', KEYS[1], 0, now - window)
   local count = redis.call('ZCARD', KEYS[1])

   if count >= limit then
     -- Không ghi nhận request bị từ chối vào ZSET để người dùng được mở khóa
     -- ngay khi request đầu tiên trong cửa sổ hết hạn
     local oldest = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
     local retryAfter = window - (now - tonumber(oldest[2]))
     if retryAfter < 1 then retryAfter = 1 end
     return { 0, count, retryAfter }
   end

   redis.call('ZADD', KEYS[1], now, ARGV[4])
   redis.call('PEXPIRE', KEYS[1], window)
   return { 1, count + 1, 0 }
   ```
   - **Điểm tinh tế quan trọng:** Khi `count >= limit`, script **không `ZADD`** request bị chặn vào `ZSET`. Nếu ghi cả request bị chặn vào `ZSET`, người dùng lỡ bấm thêm sẽ bị kéo dài thời gian khóa vô tận. Nhờ thiết kế này, thời gian chờ `Retry-After` được tính chính xác tới từng giây dựa trên thời điểm của request hợp lệ đầu tiên (`oldest[2]`).

2. **Bảo vệ Kép trên API `/api/auth/signin` (`src/routes/auth.routes.js` dòng 35–47 & 70):**
   Route `/signin` được gắn **2 lớp Rate Limiter liên tiếp**:
   ```javascript
   router.post('/signin', signinIpLimiter, signinAccountLimiter, signin);
   ```
   - **Lớp 1 (`signinIpLimiter` — key `rl:signin:ip:<req.ip>`):** Chặn 1 địa chỉ IP thử đăng nhập quá **5 lần / 60 giây** (chống quét nhiều tài khoản từ 1 máy).
   - **Lớp 2 (`signinAccountLimiter` — key `rl:signin:account:<sha256(email)>`):** Dùng hàm `emailKey` băm SHA-256 địa chỉ email trong `req.body.email` (giữ quyền riêng tư, không lưu email thô làm key Redis). Chặn trường hợp Hacker dùng mạng Botnet (nhiều IP khác nhau) cùng tấn công dò mật khẩu của **1 tài khoản cố định** quá **5 lần / 60 giây**.

3. **Bảng Tổng Hợp Các Bộ Rate Limiter Đang Hoạt Động:**
   | Tên Limiter | Key Redis | Giới hạn | Áp dụng cho các Routes |
   | :--- | :--- | :---: | :--- |
   | `signin:ip` | `rl:signin:ip:<ip>` | 5 lần / 60s | `POST /api/auth/signin` |
   | `signin:account` | `rl:signin:account:<sha256(email)>` | 5 lần / 60s | `POST /api/auth/signin` |
   | `signup:ip` | `rl:signup:ip:<ip>` | 5 lần / 60s | `POST /api/auth/signup` |
   | `refresh:ip` | `rl:refresh:ip:<ip>` | 30 lần / 60s | `POST /api/auth/refresh` |
   | `user-write` | `rl:user-write:<userId>` | 30 lần / 60s | Tạo/sửa/xóa địa chỉ, Admin duyệt/từ chối Seller |
   | `seller-apply` | `rl:seller-apply:<userId>` | 5 lần / 60s | `POST /api/auth/seller/apply` |

4. **Headers phản hồi chuẩn HTTP & Chế độ Fail-Open:**
   - Mọi request đi qua đều được gắn header `X-RateLimit-Limit` và `X-RateLimit-Remaining`.
   - Khi vượt ngưỡng, trả về `HTTP 429 Too Many Requests`, header `Retry-After: <seconds>`, và JSON `{ success: false, code: 'RATE_LIMITED', message, retryAfter }`.
   - Nếu Redis gặp sự cố kết nối (`catch` ở dòng 57), middleware log cảnh báo và gọi `next()` (**Fail-Open**) để không làm tê liệt hệ thống.

---

### SUB-FEATURE 4A: Sổ Địa Chỉ Nhận Hàng (Multi-Address Book)

#### A. Thiết kế Bảng `addresses` trên NeonDB PostgreSQL (`src/scripts/init-db.js` dòng 42–64)

```sql
CREATE TABLE IF NOT EXISTS addresses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label VARCHAR(20) NOT NULL DEFAULT 'home' CHECK (label IN ('home', 'company', 'other')),
  recipient_name VARCHAR(255) NOT NULL,
  phone VARCHAR(30) NOT NULL,
  address_line VARCHAR(255) NOT NULL,
  ward VARCHAR(100),
  district VARCHAR(100),
  city VARCHAR(100) NOT NULL,
  postal_code VARCHAR(20),
  country VARCHAR(100) NOT NULL DEFAULT 'Vietnam',
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_addresses_user ON addresses (user_id);

-- Ràng buộc cấp Database: Mỗi user chỉ có TỐI ĐA 1 địa chỉ mặc định tại mọi thời điểm
CREATE UNIQUE INDEX IF NOT EXISTS uq_addresses_one_default
  ON addresses (user_id) WHERE is_default;
```

> [!IMPORTANT]
> **Điểm nhấn thiết kế Database (`uq_addresses_one_default`):**
> Thay vì chỉ kiểm tra bằng code JavaScript, việc đánh **Partial Unique Index** `ON addresses (user_id) WHERE is_default` đảm bảo ở cấp độ PostgreSQL Engine rằng một `user_id` **không bao giờ có thể có 2 dòng cùng mang `is_default = TRUE`**, trong khi vẫn cho phép có nhiều dòng `is_default = FALSE`.

---

#### B. Luồng Xử Lý & Chống Race Condition Tại Backend (`src/controllers/address.controller.js`)

1. **Thêm địa chỉ mới (`POST /api/auth/addresses` — dòng 84–132):**
   - Kiểm tra hợp lệ các trường (`label` thuộc `home|company|other`, `phone` khớp biểu thức chính quy `/^\+?[0-9][0-9\s.-]{7,19}$/`, độ dài chuỗi).
   - Mở Transaction (`withTransaction`) và thực hiện **Pessimistic Row Lock trên dòng của User**:
     ```sql
     SELECT id FROM users WHERE id = $1 FOR UPDATE;
     ```
     *Tại sao khóa dòng `users`?* Nếu người dùng đang có 9 địa chỉ và bắn 2 requests thêm địa chỉ cùng lúc, việc khóa dòng `users` buộc 2 transactions phải xếp hàng tuần tự, đảm bảo giới hạn `MAX_ADDRESSES_PER_USER = 10` không bao giờ bị vượt qua, và việc kiểm tra "đây có phải địa chỉ đầu tiên không" (`count === 0`) luôn chính xác.
   - **Quy tắc tự động chọn mặc định:**
     `const makeDefault = value.is_default || count.rows[0].total === 0;`
     Nếu đây là địa chỉ đầu tiên của User, nó **tự động trở thành địa chỉ mặc định (`is_default = TRUE`)** dù người dùng không tích vào ô checkbox.
   - Nếu `makeDefault === true`, chạy lệnh `UPDATE addresses SET is_default = FALSE WHERE user_id = $1 AND is_default` trước khi `INSERT` địa chỉ mới.
2. **Cập nhật địa chỉ (`PUT /api/auth/addresses/:id` — dòng 139–180):**
   - Khóa dòng địa chỉ `SELECT id FROM addresses WHERE id = $1 AND user_id = $2 FOR UPDATE`.
   - Công thức giữ an toàn cho cờ mặc định: `is_default = (is_default OR $12)`. Nếu địa chỉ đó đang là mặc định thì vẫn giữ nguyên là mặc định (không bao giờ làm tài khoản rơi vào trạng thái không có địa chỉ mặc định nào).
3. **Đặt làm địa chỉ mặc định (`POST /api/auth/addresses/:id/default` — dòng 185–213):**
   - Trong 1 Transaction: Hạ cờ `is_default = FALSE` của địa chỉ mặc định cũ $\rightarrow$ Bật `is_default = TRUE` cho địa chỉ được chọn.
4. **Xóa địa chỉ & Tự động đôn địa chỉ kế tiếp (`DELETE /api/auth/addresses/:id` — dòng 219–248):**
   - Thực hiện `DELETE FROM addresses WHERE id = $1 AND user_id = $2 RETURNING is_default`.
   - Nếu dòng vừa xóa có `is_default === true`, hệ thống tự động tìm địa chỉ được tạo gần nhất còn lại của User đó và đôn lên làm mặc định ngay trong cùng Transaction:
     ```sql
     UPDATE addresses SET is_default = TRUE, updated_at = NOW()
     WHERE id = (
       SELECT id FROM addresses WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1
     );
     ```

---

#### C. Luồng Hoạt Động Tại Frontend (`AddressesPanel.jsx`)
- Hiển thị danh sách địa chỉ được sắp xếp `ORDER BY is_default DESC, created_at DESC` (địa chỉ `Default` luôn nằm trên cùng kèm huy hiệu xanh).
- Hỗ trợ mở form tạo mới (`+ Add address`) hoặc chỉnh sửa tại chỗ (`Edit`) với thông báo lỗi chi tiết dưới từng ô input (`fieldErrors`) trả về từ Backend.

---

### SUB-FEATURE 4B: Phân Quyền Đa Vai Trò (RBAC) & Luồng Nâng Cấp Customer $\rightarrow$ Seller

#### A. Thiết kế Bảng `users` & `seller_applications` trên NeonDB (`src/scripts/init-db.js`)

1. **Ràng buộc 3 vai trò trên bảng `users` (dòng 34–38):**
   ```sql
   ALTER TABLE users ADD CONSTRAINT users_role_check
     CHECK (role IN ('customer', 'seller', 'admin'));
   ```
2. **Bảng `seller_applications` (dòng 68–90):**
   ```sql
   CREATE TABLE IF NOT EXISTS seller_applications (
     id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
     user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     shop_name VARCHAR(150) NOT NULL,
     description TEXT NOT NULL,
     phone VARCHAR(30) NOT NULL,
     business_address VARCHAR(255) NOT NULL,
     tax_code VARCHAR(50),
     status VARCHAR(20) NOT NULL DEFAULT 'pending'
       CHECK (status IN ('pending', 'approved', 'rejected')),
     review_note TEXT,
     reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
     reviewed_at TIMESTAMP WITH TIME ZONE,
     created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
   );

   -- Ràng buộc cấp Database: Mỗi user chỉ được có TỐI ĐA 1 hồ sơ đang ở trạng thái 'pending'
   CREATE UNIQUE INDEX IF NOT EXISTS uq_seller_applications_one_pending
     ON seller_applications (user_id) WHERE status = 'pending';
   ```
   - Nhờ Partial Unique Index `uq_seller_applications_one_pending`, một khách hàng không thể spam nộp 2 đơn chờ duyệt cùng lúc (DB sẽ chặn với mã lỗi PostgreSQL `23505`), nhưng nếu đơn trước bị từ chối (`status = 'rejected'`), họ hoàn toàn có thể nộp lại đơn mới!

---

#### B. Middleware Phân Quyền RBAC Có Kiểm Tra Tức Thời (`src/middleware/rbac.middleware.js`)

```javascript
export const requireRole = (...args) => { ... }
```
- **Hai chế độ kiểm tra quyền:**
  1. **Kiểm tra nhanh qua JWT (`requireRole('seller', 'admin')`):** Đọc trực tiếp `req.user.role` trong Access Token (không tốn truy vấn DB).
  2. **Kiểm tra tươi từ Database (`requireRole(ROLES.ADMIN, { fresh: true })`):**
     Vì Access Token có hạn 15 phút, thông tin `role` bên trong token có thể bị trễ tới 15 phút nếu tài khoản vừa bị thu hồi quyền. Khi truyền `{ fresh: true }` (được áp dụng cho toàn bộ các route `/api/auth/admin/*` tại `auth.routes.js` dòng 94), middleware sẽ truy vấn trực tiếp `SELECT role FROM users WHERE id = $1 LIMIT 1` trên NeonDB ở mỗi request để đảm bảo an toàn tuyệt đối.

---

#### C. Luồng Duyệt Hồ Sơ Seller Từ Đầu Đến Cuối (End-to-End Workflow)

```mermaid
sequenceDiagram
    autonumber
    participant Cust as Customer (SellerPanel.jsx)
    participant Admin as Admin (AdminSellerReview.jsx)
    participant API as auth-service (seller.controller.js)
    participant DB as NeonDB (users & seller_applications)

    Cust->>API: POST /api/auth/seller/apply { shop_name, description, phone, business_address, tax_code }
    API->>DB: Kiểm tra role hiện tại trong bảng users == 'customer'
    API->>DB: INSERT INTO seller_applications (status = 'pending')
    DB-->>API: Bản ghi hồ sơ mới (Index uq_seller_applications_one_pending chặn nộp trùng)
    API-->>Cust: 201 Created (Hiển thị badge vàng "Application pending")

    Admin->>API: GET /api/auth/admin/seller-applications?status=pending
    API->>DB: requireRole('admin', { fresh: true }) -> JOIN seller_applications & users
    DB-->>Admin: Danh sách các hồ sơ đang chờ duyệt

    alt Admin bấm Approve (Duyệt)
        Admin->>API: POST /api/auth/admin/seller-applications/:id/approve { note }
        API->>DB: BEGIN TRANSACTION
        API->>DB: SELECT ... FROM seller_applications WHERE id = $1 FOR UPDATE (Khóa dòng chống 2 Admin duyệt trùng)
        API->>DB: UPDATE seller_applications SET status = 'approved', reviewed_by = adminId, reviewed_at = NOW()
        API->>DB: UPDATE users SET role = 'seller' WHERE id = applicantUserId AND role = 'customer'
        API->>DB: COMMIT
        API-->>Admin: 200 OK (Đã nâng cấp thành Seller)
    else Admin bấm Reject (Từ chối — bắt buộc có lý do >= 3 ký tự)
        Admin->>API: POST /api/auth/admin/seller-applications/:id/reject { note: "Thiếu địa chỉ kho..." }
        API->>DB: UPDATE seller_applications SET status = 'rejected', review_note = note
        API-->>Admin: 200 OK (Khách hàng có thể sửa và nộp lại đơn mới)
    end

    Cust->>API: Mở lại trang /account -> GET /api/auth/seller/application
    API-->>Cust: Trả về application.status === 'approved'
    Cust->>Cust: SellerPanel phát hiện app.status === 'approved' trong khi user.role === 'customer'\n-> Tự động gọi checkAuth() (/api/auth/refresh) để nhận Access Token mới mang role = 'seller'!
```

1. **Chống xung đột khi 2 Admin cùng duyệt 1 đơn (`seller.controller.js` dòng 139–162):**
   - Hàm `reviewApplication` mở Transaction và chạy `SELECT id, user_id, status FROM seller_applications WHERE id = $1 FOR UPDATE`.
   - Nếu Admin A và Admin B bấm duyệt cùng lúc: Admin A giữ khóa dòng, chuyển `status` sang `'approved'` và nâng `users.role = 'seller'`. Khi Admin B vào tới nơi, `found.rows[0].status !== 'pending'` nên nhận ngay mã `409 Conflict` (*"This application has already been reviewed"*).
2. **Tự động đồng bộ Role mới ở Frontend (`SellerPanel.jsx` dòng 47–56):**
   - Khi khách hàng mở trang `/account`, nếu đơn của họ vừa được Admin duyệt (`app?.status === 'approved'`) nhưng Access Token hiện tại trên trình duyệt vẫn đang lưu `user?.role === 'customer'`, `SellerPanel` sẽ tự động gọi `checkAuth()` (kích hoạt `/api/auth/refresh`).
   - Backend đọc lại `role` mới từ NeonDB, cấp Access Token mới có `role: 'seller'`, và giao diện lập tức cập nhật huy hiệu tài khoản thành **`seller`** mà không bắt người dùng phải đăng xuất rồi đăng nhập lại.

---

## 4. Bảng Tổng Hợp Toàn Bộ 18 API Endpoints Của Phân Hệ 1

| # | Method | Endpoint | Middleware Bảo Vệ | Chức năng chính |
| :-: | :---: | :--- | :--- | :--- |
| 1 | `GET` | `/health` | Public | Kiểm tra trạng thái sống của container `auth-service` |
| 2 | `GET` | `/api/auth/health` | Public | Kiểm tra kết nối thực tế tới NeonDB (`SELECT NOW()`) & Upstash Redis (`PING`) |
| 3 | `POST` | `/api/auth/signup` | `signupLimiter` (5/60s/IP) | Đăng ký tài khoản mới (`bcrypt` salt 10 vòng, role mặc định `customer`) |
| 4 | `POST` | `/api/auth/signin` | `signinIpLimiter` + `signinAccountLimiter` (5/60s) | Xác thực mật khẩu, tạo phiên trên Redis (`SET` + `HASH`), cấp JWT + Cookies |
| 5 | `POST` | `/api/auth/signout` | Public (Xác thực chữ ký `refreshToken`) | Thu hồi phiên của thiết bị hiện tại trên Redis và xóa Cookies |
| 6 | `POST` | `/api/auth/refresh` | `refreshLimiter` (30/60s/IP) | Xoay vòng Refresh Token nguyên tử bằng Lua (`OK` / `RACE` / `REUSE` / `NO_SESSION`) |
| 7 | `GET` | `/api/auth/me` | `verifyAccessToken` | Lấy thông tin mới nhất của người dùng hiện tại từ NeonDB |
| 8 | `GET` | `/api/auth/sessions` | `verifyAccessToken` + `requireActiveSession` | Cập nhật `last_active` và trả về danh sách mọi thiết bị đang đăng nhập |
| 9 | `POST` | `/api/auth/sessions/logout-others` | `verifyAccessToken` + `requireActiveSession` | Đăng xuất khỏi tất cả các thiết bị khác (giữ lại thiết bị hiện tại) |
| 10 | `DELETE` | `/api/auth/sessions/:sid` | `verifyAccessToken` + `requireActiveSession` | Đăng xuất từ xa 1 thiết bị cụ thể theo `sid` |
| 11 | `GET` | `/api/auth/addresses` | `verifyAccessToken` | Lấy danh sách sổ địa chỉ của người dùng (địa chỉ mặc định lên đầu) |
| 12 | `POST` | `/api/auth/addresses` | `verifyAccessToken` + `userWriteLimiter` | Thêm địa chỉ mới (tối đa 10, địa chỉ đầu tiên tự động là mặc định) |
| 13 | `PUT` | `/api/auth/addresses/:id` | `verifyAccessToken` + `userWriteLimiter` | Cập nhật thông tin địa chỉ nhận hàng |
| 14 | `POST` | `/api/auth/addresses/:id/default` | `verifyAccessToken` + `userWriteLimiter` | Đặt 1 địa chỉ làm địa chỉ mặc định |
| 15 | `DELETE` | `/api/auth/addresses/:id` | `verifyAccessToken` + `userWriteLimiter` | Xóa địa chỉ (nếu xóa mặc định sẽ tự đôn địa chỉ mới nhất còn lại lên thay) |
| 16 | `POST` | `/api/auth/seller/apply` | `verifyAccessToken` + `sellerApplyLimiter` | Khách hàng nộp hồ sơ đăng ký làm người bán (`pending`) |
| 17 | `GET` | `/api/auth/seller/application` | `verifyAccessToken` | Xem trạng thái hồ sơ đăng ký người bán gần nhất của bản thân |
| 18 | `GET` | `/api/auth/admin/seller-applications` | `verifyAccessToken` + `requireRole('admin', { fresh: true })` | Admin xem danh sách hồ sơ đăng ký Seller theo trạng thái (`pending`/`approved`/`rejected`) |
| 19 | `POST` | `/api/auth/admin/seller-applications/:id/approve` | `verifyAccessToken` + `requireRole('admin', { fresh: true })` + `userWriteLimiter` | Admin duyệt hồ sơ và nâng cấp `users.role` từ `customer` lên `seller` |
| 20 | `POST` | `/api/auth/admin/seller-applications/:id/reject` | `verifyAccessToken` + `requireRole('admin', { fresh: true })` + `userWriteLimiter` | Admin từ chối hồ sơ kèm lý do (`review_note`) |

