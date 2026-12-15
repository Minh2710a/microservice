# Chi Tiết Tech Stack, Built-in Attributes / Methods & Vị Trí Xuất Hiện (Features 1–9)

> Tài liệu này tổng hợp đầy đủ theo đúng mã nguồn thực tế của dự án cho toàn bộ 9 phân hệ (**Features 1, 2, 3, 4, 5, 6, 7, 8, 9**). Với mỗi phân hệ gồm 3 phần:
> - **(X.1)** Toàn bộ **Tech Stack** mà phân hệ sử dụng (kèm phiên bản trong `package.json`).
> - **(X.2)** Toàn bộ **Built-in Attributes** (~ object attributes), **Methods** (~ functions / hooks / constructors) của từng Tech Stack mà phân hệ sử dụng.
> - **(X.3)** Toàn bộ **Vị trí xuất hiện** (đường dẫn file + chính xác từng số dòng `L...`).

---

## Mục Lục
- [Feature 1: Phân hệ Auth, User & Bảo mật](#feature-1)
- [Feature 2: Phân hệ Danh mục Sản phẩm (Catalog), Biến thể & Buy Box](#feature-2)
- [Feature 3: Phân hệ Tìm kiếm Thông minh (Search), Facets & Gợi ý Sản phẩm](#feature-3)
- [Feature 4: Phân hệ Giỏ hàng Thông minh (Cart), Guest Merge & Price Drift](#feature-4)
- [Feature 5: Phân hệ Đặt hàng, Tồn kho & Thanh toán](#feature-5)
- [Feature 6: Phân hệ Đánh giá, Hỏi đáp (Q&A) & Seller Central Dashboard](#feature-6)
- [Feature 7: Hệ thống Mã giảm giá, Voucher & Flash Coupon](#feature-7)
- [Feature 8: Quy trình Trả hàng, Hoàn tiền & Khiếu nại A-to-Z Guarantee](#feature-8)
- [Feature 9: Trung tâm Thông báo Thời gian thực (SSE) & Back-in-Stock Alert](#feature-9)

---

<a id="feature-1"></a>
## Feature 1: Phân hệ Auth, User & Bảo mật

- **Phạm vi mã nguồn:** `auth-service` (`:4001`) + Frontend Auth/Account/Middleware (`frontend/`)
- **Chức năng chính:** Sign Up/In/Out, Refresh Token Rotation & Reuse Detection, Multi-device Session Management, Sliding-Window Rate Limiting, Sổ địa chỉ (Address Book) và Phân quyền đa vai trò RBAC (Customer → Seller → Admin).

### 1.1. Danh sách Tech Stack sử dụng

| # | Tech Stack | Package / Phiên bản | Số lượng Attribute / Method sử dụng |
| :---: | :--- | :--- | :---: |
| 1 | **Express.js** | `express ^4.21.2` | 22 |
| 2 | **Express Middleware Libraries (cors, cookie-parser, dotenv)** | `cors ^2.8.5`, `cookie-parser ^1.4.7`, `dotenv ^16.4.7` | 3 |
| 3 | **Node.js & Web Platform Built-ins (crypto, fetch, EventSource, URL, Intl)** | Node.js 20+ & Browser Web APIs | 6 |
| 4 | **PostgreSQL / NeonDB (pg)** | `pg ^8.13.1` (NeonDB Serverless PostgreSQL) | 7 |
| 5 | **Upstash Redis (ioredis & Redis Lua)** | `ioredis ^5.4.2` (Upstash Redis + Server-side Lua Scripts) | 12 |
| 6 | **Authentication & Cryptography (jsonwebtoken, bcryptjs)** | `jsonwebtoken ^9.0.2`, `bcryptjs ^2.4.3` | 4 |
| 7 | **Next.js 16 (App Router, Middleware, Navigation)** | `next 16.4.3` | 11 |
| 8 | **React 19** | `react 19.3.0`, `react-dom 19.3.0` | 6 |
| 9 | **Axios HTTP Client** | `axios ^1.20.0` | 9 |

### 1.2 & 1.3. Built-in Attributes, Methods & Tất cả vị trí xuất hiện

#### Express.js

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `express()` | Method | `services/auth-service/src/index.js` (L11) |
| `express.json()` | Method | `services/auth-service/src/index.js` (L47) |
| `app.set()` | Method | `services/auth-service/src/index.js` (L20) |
| `app.use()` | Method | `services/auth-service/src/index.js` (L30, L46-L48, L52, L85, L88, L96) |
| `app.get()` | Method | `services/auth-service/src/index.js` (L59, L67) |
| `app.listen()` | Method | `services/auth-service/src/index.js` (L105) |
| `req.ip` | Attribute | `services/auth-service/src/index.js` (L15)<br>`services/auth-service/src/controllers/auth.controller.js` (L152, L268, L279)<br>`services/auth-service/src/middleware/rateLimit.middleware.js` (L25) |
| `res.status()` | Method | `services/auth-service/src/index.js` (L60, L73, L89, L98)<br>`services/auth-service/src/controllers/auth.controller.js` (L43, L52, L59, L68, L87, L94, L109, L124, L135, L157, L166, L174, L204, L210, L231, L243, L252, L274, L287, L297, L307, L326, L339, L346, L366, L372, L378)<br>`services/auth-service/src/controllers/session.controller.js` (L11, L27, L43, L46, L54, L57, L71)<br>`services/auth-service/src/controllers/address.controller.js` (L51, L58, L62, L74, L122, L125, L176, L209, L244)<br>`services/auth-service/src/controllers/seller.controller.js` (L14, L41, L50, L53, L63, L67, L87, L114, L127, L132, L135, L165, L168, L171)<br>`services/auth-service/src/middleware/auth.middleware.js` (L12, L26, L33)<br>`services/auth-service/src/middleware/rateLimit.middleware.js` (L68)<br>`services/auth-service/src/middleware/rbac.middleware.js` (L36, L41, L60, L69) |
| `res.json()` | Method | `services/auth-service/src/index.js` (L60, L73, L89, L98)<br>`services/auth-service/src/controllers/auth.controller.js` (L43, L52, L59, L68, L87, L94, L109, L124, L135, L157, L166, L174, L204, L210, L231, L243, L252, L274, L287, L297, L307, L326, L339, L346, L366, L372, L378)<br>`services/auth-service/src/controllers/session.controller.js` (L11, L27, L43, L46, L54, L57, L71)<br>`services/auth-service/src/controllers/address.controller.js` (L51, L58, L62, L74, L122, L125, L176, L209, L244)<br>`services/auth-service/src/controllers/seller.controller.js` (L14, L41, L50, L53, L63, L67, L87, L114, L127, L132, L135, L165, L168, L171)<br>`services/auth-service/src/middleware/auth.middleware.js` (L12, L26, L33)<br>`services/auth-service/src/middleware/rateLimit.middleware.js` (L68)<br>`services/auth-service/src/middleware/rbac.middleware.js` (L36, L41, L60, L69) |
| `req.body` | Attribute | `services/auth-service/src/controllers/auth.controller.js` (L39, L106)<br>`services/auth-service/src/controllers/address.controller.js` (L85, L143)<br>`services/auth-service/src/controllers/seller.controller.js` (L24-L28, L130)<br>`services/auth-service/src/middleware/rateLimit.middleware.js` (L82) |
| `req.cookies` | Attribute | `services/auth-service/src/controllers/auth.controller.js` (L187, L227) |
| `req.get()` | Method | `services/auth-service/src/controllers/auth.controller.js` (L153, L269) |
| `req.params` | Attribute | `services/auth-service/src/controllers/session.controller.js` (L40)<br>`services/auth-service/src/controllers/address.controller.js` (L140, L186, L220)<br>`services/auth-service/src/controllers/seller.controller.js` (L125) |
| `req.query` | Attribute | `services/auth-service/src/controllers/seller.controller.js` (L98-L100) |
| `req.headers` | Attribute | `services/auth-service/src/middleware/auth.middleware.js` (L9) |
| `router.post()` | Method | `services/auth-service/src/middleware/rateLimit.middleware.js` (L8)<br>`services/auth-service/src/routes/auth.routes.js` (L69-L72, L79, L84, L86, L90, L96-L97) |
| `res.set()` | Method | `services/auth-service/src/middleware/rateLimit.middleware.js` (L62-L63, L67) |
| `router.get()` | Method | `services/auth-service/src/middleware/rbac.middleware.js` (L13-L14)<br>`services/auth-service/src/routes/auth.routes.js` (L75, L78, L83, L91, L95) |
| `Router()` | Method | `services/auth-service/src/routes/auth.routes.js` (L32) |
| `router.put()` | Method | `services/auth-service/src/routes/auth.routes.js` (L85) |
| `router.delete()` | Method | `services/auth-service/src/routes/auth.routes.js` (L80, L87) |
| `res.cookie()` | Method | `services/auth-service/src/utils/cookies.js` (L27, L30, L41-L42) |

#### Express Middleware Libraries (cors, cookie-parser, dotenv)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `cors()` | Method | `services/auth-service/src/index.js` (L31) |
| `cookieParser()` | Method | `services/auth-service/src/index.js` (L46) |
| `dotenv.config()` | Method | `services/auth-service/src/index.js` (L9)<br>`services/auth-service/src/config/db.js` (L4)<br>`services/auth-service/src/config/redis.js` (L4)<br>`services/auth-service/src/controllers/auth.controller.js` (L18)<br>`services/auth-service/src/middleware/auth.middleware.js` (L4)<br>`services/auth-service/src/utils/tokens.js` (L4) |

#### Node.js & Web Platform Built-ins (crypto, fetch, EventSource, URL, Intl)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `process.env` | Attribute | `services/auth-service/src/index.js` (L12-L13, L18-L20, L51, L109)<br>`services/auth-service/src/config/db.js` (L8, L10, L19-L23, L38)<br>`services/auth-service/src/config/redis.js` (L6)<br>`services/auth-service/src/middleware/auth.middleware.js` (L6)<br>`services/auth-service/src/services/session.service.js` (L11)<br>`services/auth-service/src/utils/cookies.js` (L4)<br>`services/auth-service/src/utils/tokens.js` (L6-L9)<br>`services/auth-service/src/scripts/create-admin.js` (L17-L19)<br>`frontend/src/lib/axios.js` (L3) |
| `crypto.randomUUID()` | Method | `services/auth-service/src/controllers/auth.controller.js` (L142-L143, L260)<br>`services/auth-service/src/middleware/rateLimit.middleware.js` (L52) |
| `crypto.createHash()` | Method | `services/auth-service/src/middleware/rateLimit.middleware.js` (L84) |
| `process.exit()` | Method | `services/auth-service/src/scripts/init-db.js` (L93, L96)<br>`services/auth-service/src/scripts/create-admin.js` (L24, L36, L46, L49) |
| `process.argv` | Attribute | `services/auth-service/src/scripts/create-admin.js` (L13-L14) |
| `new URL()` | Constructor | `frontend/src/middleware.js` (L27) |

#### PostgreSQL / NeonDB (pg)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `new Pool()` | Constructor | `services/auth-service/src/config/db.js` (L27) |
| `pool.query()` | Method | `services/auth-service/src/config/db.js` (L36, L73)<br>`services/auth-service/src/scripts/init-db.js` (L8, L24, L34, L42, L68)<br>`services/auth-service/src/scripts/create-admin.js` (L28, L31, L39) |
| `pool.connect()` | Method | `services/auth-service/src/config/db.js` (L53) |
| `pool.on()` | Method | `services/auth-service/src/config/db.js` (L29) |
| `client.query()` | Method | `services/auth-service/src/config/db.js` (L55, L57, L61)<br>`services/auth-service/src/controllers/address.controller.js` (L91, L93, L104, L109, L148, L155, L160, L191, L197, L200, L225, L232)<br>`services/auth-service/src/controllers/seller.controller.js` (L140, L147, L156) |
| `client.release()` | Method | `services/auth-service/src/config/db.js` (L67) |
| `result.rows` | Attribute | `services/auth-service/src/config/db.js` (L74)<br>`services/auth-service/src/controllers/auth.controller.js` (L67, L85, L123, L130, L319, L332, L365, L374)<br>`services/auth-service/src/controllers/address.controller.js` (L74, L96, L102, L119, L152, L172, L195, L205, L229, L231)<br>`services/auth-service/src/controllers/seller.controller.js` (L47, L63, L87, L114, L144-L145, L157, L161)<br>`services/auth-service/src/middleware/rbac.middleware.js` (L33)<br>`services/auth-service/src/scripts/create-admin.js` (L30-L32) |

#### Upstash Redis (ioredis & Redis Lua)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `new Redis()` | Constructor | `services/auth-service/src/config/redis.js` (L8) |
| `redis.on()` | Method | `services/auth-service/src/config/redis.js` (L22, L26) |
| `redis.ping()` | Method | `services/auth-service/src/config/redis.js` (L35) |
| `redis.status` | Attribute | `services/auth-service/src/config/redis.js` (L32) |
| `redis.defineCommand()` | Method | `services/auth-service/src/config/redis.js` (L73, L109, L130) |
| `Lua redis.call()` | Method | `services/auth-service/src/config/redis.js` (L76, L80, L82, L89, L93-L94, L112-L113, L137-L138, L141, L147-L148) |
| ↳ `redis.call('EXISTS', ...)` | Lua Redis Command | `services/auth-service/src/config/redis.js` (L76, L112) |
| ↳ `redis.call('HGET', ...)` | Lua Redis Command | `services/auth-service/src/config/redis.js` (L80, L93-L94) |
| ↳ `redis.call('HSET', ...)` | Lua Redis Command | `services/auth-service/src/config/redis.js` (L82, L113) |
| ↳ `redis.call('EXPIRE', ...)` | Lua Redis Command | `services/auth-service/src/config/redis.js` (L89) |
| ↳ `redis.call('ZREMRANGEBYSCORE', ...)` | Lua Redis Command | `services/auth-service/src/config/redis.js` (L137) |
| ↳ `redis.call('ZCARD', ...)` | Lua Redis Command | `services/auth-service/src/config/redis.js` (L138) |
| ↳ `redis.call('ZRANGE', ...)` | Lua Redis Command | `services/auth-service/src/config/redis.js` (L141) |
| ↳ `redis.call('ZADD', ...)` | Lua Redis Command | `services/auth-service/src/config/redis.js` (L147) |
| ↳ `redis.call('PEXPIRE', ...)` | Lua Redis Command | `services/auth-service/src/config/redis.js` (L148) |
| `redis.exists()` | Method | `services/auth-service/src/services/session.service.js` (L78) |
| `redis.expire()` | Method | `services/auth-service/src/services/session.service.js` (L69) |
| `redis.srem()` | Method | `services/auth-service/src/services/session.service.js` (L154) |
| `redis.smembers()` | Method | `services/auth-service/src/services/session.service.js` (L94, L110, L124) |
| `redis.pipeline()` | Method | `services/auth-service/src/services/session.service.js` (L127) |
| `pipeline.exec()` | Method | `services/auth-service/src/services/session.service.js` (L46, L87, L101, L115, L129) |

#### Authentication & Cryptography (jsonwebtoken, bcryptjs)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `bcrypt.hash()` | Method | `services/auth-service/src/controllers/auth.controller.js` (L76)<br>`services/auth-service/src/scripts/create-admin.js` (L38) |
| `bcrypt.compare()` | Method | `services/auth-service/src/controllers/auth.controller.js` (L133) |
| `jwt.verify()` | Method | `services/auth-service/src/middleware/auth.middleware.js` (L21)<br>`services/auth-service/src/utils/tokens.js` (L40) |
| `jwt.sign()` | Method | `services/auth-service/src/utils/tokens.js` (L16, L33) |

#### Next.js 16 (App Router, Middleware, Navigation)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `NextResponse.next()` | Method | `frontend/src/middleware.js` (L33) |
| `NextResponse.redirect()` | Method | `frontend/src/middleware.js` (L30) |
| `request.nextUrl` | Attribute | `frontend/src/middleware.js` (L8) |
| `request.cookies.get()` | Method | `frontend/src/middleware.js` (L11-L12) |
| `request.url` | Attribute | `frontend/src/middleware.js` (L27) |
| `Link (next/link)` | Component | `frontend/src/app/page.jsx` (L27, L29, L34, L38-L39)<br>`frontend/src/app/(auth)/signin/page.jsx` (L171, L186)<br>`frontend/src/app/(auth)/signup/page.jsx` (L242, L258)<br>`frontend/src/app/account/page.jsx` (L36-L39, L50)<br>`frontend/src/components/AmazonLogo.jsx` (L5) |
| `useRouter()` | Hook | `frontend/src/app/(auth)/signin/page.jsx` (L11)<br>`frontend/src/app/(auth)/signup/page.jsx` (L11)<br>`frontend/src/app/account/page.jsx` (L18) |
| `router.push()` | Method | `frontend/src/app/(auth)/signin/page.jsx` (L49)<br>`frontend/src/app/(auth)/signup/page.jsx` (L67) |
| `useSearchParams()` | Hook | `frontend/src/app/(auth)/signin/page.jsx` (L12)<br>`frontend/src/app/(auth)/signup/page.jsx` (L12) |
| `searchParams.get()` | Method | `frontend/src/app/(auth)/signin/page.jsx` (L13)<br>`frontend/src/app/(auth)/signup/page.jsx` (L13) |
| `router.replace()` | Method | `frontend/src/app/account/page.jsx` (L23) |

#### React 19

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `useState()` | Hook | `frontend/src/context/AuthContext.jsx` (L9-L11)<br>`frontend/src/app/page.jsx` (L11-L12)<br>`frontend/src/app/(auth)/signin/page.jsx` (L18-L22)<br>`frontend/src/app/(auth)/signup/page.jsx` (L18-L24)<br>`frontend/src/components/account/SessionsPanel.jsx` (L9-L13)<br>`frontend/src/components/account/AddressesPanel.jsx` (L30-L33, L35-L40)<br>`frontend/src/components/account/SellerPanel.jsx` (L25-L31)<br>`frontend/src/components/account/AdminSellerReview.jsx` (L10-L15) |
| `useEffect()` | Hook | `frontend/src/context/AuthContext.jsx` (L61)<br>`frontend/src/app/account/page.jsx` (L21)<br>`frontend/src/components/account/SessionsPanel.jsx` (L27)<br>`frontend/src/components/account/AddressesPanel.jsx` (L54)<br>`frontend/src/components/account/SellerPanel.jsx` (L47)<br>`frontend/src/components/account/AdminSellerReview.jsx` (L29) |
| `useCallback()` | Hook | `frontend/src/context/AuthContext.jsx` (L25)<br>`frontend/src/components/account/SessionsPanel.jsx` (L15)<br>`frontend/src/components/account/AddressesPanel.jsx` (L42)<br>`frontend/src/components/account/SellerPanel.jsx` (L33)<br>`frontend/src/components/account/AdminSellerReview.jsx` (L17) |
| `useContext()` | Hook | `frontend/src/context/AuthContext.jsx` (L135) |
| `createContext()` | Method | `frontend/src/context/AuthContext.jsx` (L6) |
| `Suspense` | Component | `frontend/src/app/(auth)/signin/page.jsx` (L197)<br>`frontend/src/app/(auth)/signup/page.jsx` (L269) |

#### Axios HTTP Client

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `client.post()` | Method | `frontend/src/context/AuthContext.jsx` (L79, L91, L102)<br>`frontend/src/components/account/SessionsPanel.jsx` (L50)<br>`frontend/src/components/account/AddressesPanel.jsx` (L106, L126)<br>`frontend/src/components/account/SellerPanel.jsx` (L69)<br>`frontend/src/components/account/AdminSellerReview.jsx` (L44) |
| `axios.create()` | Method | `frontend/src/lib/axios.js` (L71) |
| `axios.post()` | Method | `frontend/src/lib/axios.js` (L25) |
| `client.interceptors.request.use()` | Method | `frontend/src/lib/axios.js` (L80) |
| `client.interceptors.response.use()` | Method | `frontend/src/lib/axios.js` (L91) |
| `response.data / response.status / response.headers` | Attribute | `frontend/src/lib/axios.js` (L97)<br>`frontend/src/app/page.jsx` (L15)<br>`frontend/src/components/account/AddressesPanel.jsx` (L113)<br>`frontend/src/components/account/SellerPanel.jsx` (L76) |
| `client.get()` | Method | `frontend/src/app/page.jsx` (L15)<br>`frontend/src/components/account/SessionsPanel.jsx` (L17)<br>`frontend/src/components/account/AddressesPanel.jsx` (L44)<br>`frontend/src/components/account/SellerPanel.jsx` (L35)<br>`frontend/src/components/account/AdminSellerReview.jsx` (L19) |
| `client.delete()` | Method | `frontend/src/components/account/SessionsPanel.jsx` (L35)<br>`frontend/src/components/account/AddressesPanel.jsx` (L140) |
| `client.put()` | Method | `frontend/src/components/account/AddressesPanel.jsx` (L103) |

---

<a id="feature-2"></a>
## Feature 2: Phân hệ Danh mục Sản phẩm (Catalog), Biến thể & Buy Box

- **Phạm vi mã nguồn:** `catalog-service` (`:4002`) + Frontend Catalog (`/products`, `/catalog/[id]`, `/catalog/manage`, `frontend/src/lib/catalog.js`)
- **Chức năng chính:** Lưu trữ SPU / SKU / Seller Offers & Category Attribute Schema trên MongoDB Atlas (`amazon_catalog`), Validation nghiêm ngặt bằng Zod, thuật toán xếp hạng Buy Box (giá + phí ship + uy tín seller), Cache-Aside kết hợp Redis Distributed Lease Lock + Lua Stampede Protection, Upload ảnh sản phẩm qua Cloudflare R2 Presigned URL + `HeadObject` verify, và Quản lý / Xóa sản phẩm Cascade cho Seller/Admin.

### 2.1. Danh sách Tech Stack sử dụng

| # | Tech Stack | Package / Phiên bản | Số lượng Attribute / Method sử dụng |
| :---: | :--- | :--- | :---: |
| 1 | **Express.js** | `express ^4.21.2` | 18 |
| 2 | **Express Middleware Libraries (cors, express-rate-limit)** | `cors ^2.8.5`, `express-rate-limit ^7.5.0`, `dotenv ^16.4.7` | 2 |
| 3 | **Zod Schema Validation (zod)** | `zod ^3.24.0` | 13 |
| 4 | **MongoDB Atlas (mongodb Node.js driver)** | `mongodb ^6.20.0` (MongoDB Atlas) | 21 |
| 5 | **Upstash Redis (ioredis & Redis Lua)** | `ioredis ^5.4.2` (Upstash Redis + Server-side Lua Scripts) | 9 |
| 6 | **Cloudflare R2 (@aws-sdk/client-s3 & @aws-sdk/s3-request-presigner)** | `@aws-sdk/client-s3 ^3.900.0`, `@aws-sdk/s3-request-presigner ^3.900.0` | 6 |
| 7 | **Authentication & Cryptography (jsonwebtoken)** | `jsonwebtoken ^9.0.2` | 1 |
| 8 | **Node.js & Web Platform Built-ins (crypto, fetch, AbortController, URLSearchParams, window.confirm)** | Node.js 20+ & Browser Web APIs | 8 |
| 9 | **Next.js 16 (App Router, Navigation)** | `next 16.4.3` | 4 |
| 10 | **React 19** | `react 19.3.0`, `react-dom 19.3.0` | 2 |
| 11 | **Axios HTTP Client** | `axios ^1.20.0` | 1 |

### 2.2 & 2.3. Built-in Attributes, Methods & Tất cả vị trí xuất hiện

#### Express.js

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `express()` | Method | `services/catalog-service/src/app.js` (L7) |
| `express.json()` | Method | `services/catalog-service/src/app.js` (L26) |
| `app.set()` | Method | `services/catalog-service/src/app.js` (L10) |
| `app.use()` | Method | `services/catalog-service/src/app.js` (L17, L26, L32-L34) |
| `app.get()` | Method | `services/catalog-service/src/app.js` (L27) |
| `app.listen()` | Method | `services/catalog-service/src/index.js` (L12) |
| `Router()` | Method | `services/catalog-service/src/routes/catalog.routes.js` (L10) |
| `router.get()` | Method | `services/catalog-service/src/routes/catalog.routes.js` (L19, L23, L42, L69) |
| `router.post()` | Method | `services/catalog-service/src/routes/catalog.routes.js` (L32, L59, L113, L144, L147) |
| `router.put()` | Method | `services/catalog-service/src/routes/catalog.routes.js` (L123, L131) |
| `router.patch()` | Method | `services/catalog-service/src/routes/catalog.routes.js` (L90) |
| `router.delete()` | Method | `services/catalog-service/src/routes/catalog.routes.js` (L102) |
| `req.body` | Attribute | `services/catalog-service/src/routes/catalog.routes.js` (L33, L60, L92, L115, L125, L133, L145, L148) |
| `req.params` | Attribute | `services/catalog-service/src/routes/catalog.routes.js` (L70, L91, L103, L114, L124, L132, L145, L148) |
| `req.query` | Attribute | `services/catalog-service/src/routes/catalog.routes.js` (L24, L47) |
| `req.headers` | Attribute | `services/catalog-service/src/middleware/http.js` (L9) |
| `res.status()` | Method | `services/catalog-service/src/app.js` (L28, L33)<br>`services/catalog-service/src/middleware/http.js` (L23-L24, L27)<br>`services/catalog-service/src/routes/catalog.routes.js` (L40, L67, L120) |
| `res.json()` | Method | `services/catalog-service/src/routes/catalog.routes.js` (L21, L30, L57, L88, L100, L111, L129, L142, L145, L148) |

#### Express Middleware Libraries (cors, express-rate-limit)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `cors()` | Method | `services/catalog-service/src/app.js` (L18) |
| `rateLimit()` | Method | `services/catalog-service/src/app.js` (L31) |

#### Zod Schema Validation (zod)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `z.object()` | Method | `services/catalog-service/src/config/env.js` (L3)<br>`services/catalog-service/src/services/validation.js` (L7, L9, L11, L13-L14, L17, L20, L22-L23, L51) |
| `z.string()` | Method | `services/catalog-service/src/config/env.js` (L5-L9, L12-L14)<br>`services/catalog-service/src/services/validation.js` (L3-L6, L9, L12, L18-L19, L22) |
| `z.number()` | Method | `services/catalog-service/src/services/validation.js` (L6, L22, L24-L25, L51) |
| `z.boolean()` | Method | `services/catalog-service/src/services/validation.js` (L6, L9, L22, L25) |
| `z.array()` | Method | `services/catalog-service/src/services/validation.js` (L9, L13-L14, L20) |
| `z.enum()` | Method | `services/catalog-service/src/config/env.js` (L10)<br>`services/catalog-service/src/services/validation.js` (L9, L15) |
| `z.literal()` | Method | `services/catalog-service/src/config/env.js` (L14) |
| `z.union()` | Method | `services/catalog-service/src/config/env.js` (L14)<br>`services/catalog-service/src/services/validation.js` (L6, L54) |
| `z.record()` | Method | `services/catalog-service/src/services/validation.js` (L54) |
| `z.coerce.number()` | Method | `services/catalog-service/src/config/env.js` (L4, L11) |
| `schema.parse()` | Method | `services/catalog-service/src/config/env.js` (L15)<br>`services/catalog-service/src/services/validation.js` (L50, L54) |
| `schema.strict()` | Method | `services/catalog-service/src/services/validation.js` (L9-L10, L13-L14, L16, L20-L22, L26, L51) |
| `schema.refine()` | Method | `services/catalog-service/src/services/validation.js` (L52-L53) |

#### MongoDB Atlas (mongodb Node.js driver)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `new MongoClient()` | Constructor | `services/catalog-service/src/config/db.js` (L4) |
| `mongoClient.connect()` | Method | `services/catalog-service/src/config/db.js` (L14) |
| `mongoClient.close()` | Method | `services/catalog-service/src/index.js` (L17, L24)<br>`services/catalog-service/src/scripts/seed.js` (L706) |
| `mongoClient.db()` | Method | `services/catalog-service/src/config/db.js` (L18) |
| `db.command()` | Method | `services/catalog-service/src/routes/catalog.routes.js` (L20) |
| `db.collection()` | Method | `services/catalog-service/src/config/db.js` (L20-L30)<br>`services/catalog-service/src/routes/catalog.routes.js` (L15, L30, L39, L55, L66, L72, L98, L106-L108, L118, L126-L127, L138)<br>`services/catalog-service/src/services/media.js` (L20, L28, L34, L44, L48)<br>`services/catalog-service/src/scripts/seed.js` (L689-L690, L694) |
| `collection.createIndex()` | Method | `services/catalog-service/src/config/db.js` (L20-L30) |
| `collection.find()` | Method | `services/catalog-service/src/routes/catalog.routes.js` (L30, L55) |
| `collection.findOne()` | Method | `services/catalog-service/src/routes/catalog.routes.js` (L15)<br>`services/catalog-service/src/services/media.js` (L20, L34) |
| `collection.insertOne()` | Method | `services/catalog-service/src/routes/catalog.routes.js` (L39, L66, L118)<br>`services/catalog-service/src/services/media.js` (L28) |
| `collection.updateOne()` | Method | `services/catalog-service/src/routes/catalog.routes.js` (L98, L126, L138)<br>`services/catalog-service/src/services/media.js` (L48)<br>`services/catalog-service/src/scripts/seed.js` (L694) |
| `collection.deleteOne()` | Method | `services/catalog-service/src/routes/catalog.routes.js` (L108)<br>`services/catalog-service/src/services/media.js` (L44) |
| `collection.deleteMany()` | Method | `services/catalog-service/src/routes/catalog.routes.js` (L106-L107)<br>`services/catalog-service/src/scripts/seed.js` (L689-L690) |
| `collection.distinct()` | Method | `services/catalog-service/src/routes/catalog.routes.js` (L127) |
| `collection.aggregate()` | Method | `services/catalog-service/src/routes/catalog.routes.js` (L72) |
| `cursor.sort()` | Method | `services/catalog-service/src/routes/catalog.routes.js` (L30, L56) |
| `cursor.skip()` | Method | `services/catalog-service/src/routes/catalog.routes.js` (L56) |
| `cursor.limit()` | Method | `services/catalog-service/src/routes/catalog.routes.js` (L30, L56) |
| `cursor.project()` | Method | `services/catalog-service/src/routes/catalog.routes.js` (L55) |
| `cursor.maxTimeMS()` | Method | `services/catalog-service/src/routes/catalog.routes.js` (L30, L56) |
| `cursor.toArray()` | Method | `services/catalog-service/src/routes/catalog.routes.js` (L30, L56, L80) |

#### Upstash Redis (ioredis & Redis Lua)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `new Redis()` | Constructor | `services/catalog-service/src/config/db.js` (L8) |
| `redis.connect()` | Method | `services/catalog-service/src/config/db.js` (L15) |
| `redis.on()` | Method | `services/catalog-service/src/config/db.js` (L12) |
| `redis.ping()` | Method | `services/catalog-service/src/config/db.js` (L16)<br>`services/catalog-service/src/routes/catalog.routes.js` (L20) |
| `redis.quit()` | Method | `services/catalog-service/src/index.js` (L17, L24)<br>`services/catalog-service/src/scripts/seed.js` (L706) |
| `redis.get()` | Method | `services/catalog-service/src/services/cache.js` (L17, L24) |
| `redis.set()` | Method | `services/catalog-service/src/services/cache.js` (L20) |
| `redis.eval()` | Method | `services/catalog-service/src/services/cache.js` (L28, L34, L41) |
| `Lua redis.call()` | Method | `services/catalog-service/src/services/cache.js` (L3-L6) |
| ↳ `redis.call('GET', ...)` | Lua Redis Command | `services/catalog-service/src/services/cache.js` (L3, L5) |
| ↳ `redis.call('SET', ...)` | Lua Redis Command | `services/catalog-service/src/services/cache.js` (L4) |
| ↳ `redis.call('DEL', ...)` | Lua Redis Command | `services/catalog-service/src/services/cache.js` (L4-L6) |

#### Cloudflare R2 (@aws-sdk/client-s3 & @aws-sdk/s3-request-presigner)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `new S3Client()` | Constructor | `services/catalog-service/src/services/media.js` (L10) |
| `new PutObjectCommand()` | Constructor | `services/catalog-service/src/services/media.js` (L23) |
| `new HeadObjectCommand()` | Constructor | `services/catalog-service/src/services/media.js` (L37) |
| `new DeleteObjectCommand()` | Constructor | `services/catalog-service/src/services/media.js` (L43) |
| `s3.send()` | Method | `services/catalog-service/src/services/media.js` (L37, L43) |
| `getSignedUrl()` | Method | `services/catalog-service/src/services/media.js` (L23) |

#### Authentication & Cryptography (jsonwebtoken)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `jwt.verify()` | Method | `services/catalog-service/src/middleware/http.js` (L11) |

#### Node.js & Web Platform Built-ins (crypto, fetch, AbortController, URLSearchParams, window.confirm)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `process.env` | Attribute | `services/catalog-service/src/config/env.js` (L15)<br>`frontend/src/lib/catalog.js` (L3-L4) |
| `process.exit()` | Method | `services/catalog-service/src/index.js` (L17-L18, L25) |
| `crypto.randomUUID()` | Method | `services/catalog-service/src/services/cache.js` (L19) |
| `Promise.allSettled()` | Method | `services/catalog-service/src/index.js` (L17, L24)<br>`services/catalog-service/src/scripts/seed.js` (L706) |
| `fetch()` | Method | `frontend/src/lib/catalog.js` (L7)<br>`frontend/src/app/catalog/manage/page.jsx` (L101) |
| `new URLSearchParams()` | Constructor | `frontend/src/app/products/page.jsx` (L54) |
| `new AbortController()` | Constructor | `frontend/src/app/products/page.jsx` (L27, L37)<br>`frontend/src/app/catalog/[id]/page.jsx` (L304) |
| `window.confirm()` | Method | `frontend/src/app/products/page.jsx` (L66)<br>`frontend/src/app/catalog/[id]/page.jsx` (L59)<br>`frontend/src/app/catalog/manage/page.jsx` (L78) |

#### Next.js 16 (App Router, Navigation)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `Link (next/link)` | Component | `frontend/src/app/products/page.jsx` (L91, L164, L188, L205)<br>`frontend/src/app/catalog/[id]/page.jsx` (L81, L85, L286)<br>`frontend/src/app/catalog/manage/page.jsx` (L117, L134, L137) |
| `useRouter()` | Hook | `frontend/src/app/catalog/[id]/page.jsx` (L13) |
| `useParams()` | Hook | `frontend/src/app/catalog/[id]/page.jsx` (L299) |
| `router.push()` | Method | `frontend/src/app/catalog/[id]/page.jsx` (L66) |

#### React 19

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `useState()` | Hook | `frontend/src/app/products/page.jsx` (L15-L24)<br>`frontend/src/app/catalog/[id]/page.jsx` (L17, L20-L24, L300-L301)<br>`frontend/src/app/catalog/manage/page.jsx` (L57-L64) |
| `useEffect()` | Hook | `frontend/src/app/products/page.jsx` (L26, L36)<br>`frontend/src/app/catalog/[id]/page.jsx` (L303) |

#### Axios HTTP Client

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `api.request()` | Method | `frontend/src/lib/catalog.js` (L14) |

---

<a id="feature-3"></a>
## Feature 3: Phân hệ Tìm kiếm Thông minh (Search), Facets & Gợi ý Sản phẩm

- **Phạm vi mã nguồn:** `search-service` (`:4003`) + Frontend Home Storefront (`frontend/src/app/page.jsx`, `frontend/src/lib/searchApi.js`, `frontend/src/hooks/useDebounce.js`, `frontend/src/components/search/*.jsx`)
- **Chức năng chính:** Tìm kiếm toàn văn chịu lỗi chính tả (MongoDB Atlas Search `$search` fuzzy `maxEdits: 2`), Bộ lọc động đa chiều (`$facet` + `$$SEARCH_META`), Gợi ý tự động Autocomplete debounce 200ms kết hợp Redis Cache 5 phút, Từ khóa Trending cửa sổ trượt 24 giờ theo giờ (Redis Sorted Set `ZINCRBY` + `ZUNIONSTORE` + `ZREVRANGE`), và Gợi ý Mua kèm Thường xuyên (Frequently Bought Together).

### 3.1. Danh sách Tech Stack sử dụng

| # | Tech Stack | Package / Phiên bản | Số lượng Attribute / Method sử dụng |
| :---: | :--- | :--- | :---: |
| 1 | **Express.js** | `express ^4.21.2` | 11 |
| 2 | **Express Middleware Libraries (cors, dotenv)** | `cors ^2.8.5`, `dotenv ^16.4.7` | 2 |
| 3 | **MongoDB Atlas (mongodb Node.js driver & Atlas Search)** | `mongodb ^6.12.0` (MongoDB Atlas Search) | 14 |
| 4 | **Upstash Redis (ioredis)** | `ioredis ^5.4.2` | 14 |
| 5 | **Node.js & Web Platform Built-ins (process, URL, setTimeout)** | Node.js 20+ & Browser Web APIs | 4 |
| 6 | **Next.js 16 (App Router, Navigation)** | `next 16.4.3` | 1 |
| 7 | **React 19** | `react 19.3.0`, `react-dom 19.3.0` | 3 |
| 8 | **Axios HTTP Client** | `axios ^1.20.0` | 3 |

### 3.2 & 3.3. Built-in Attributes, Methods & Tất cả vị trí xuất hiện

#### Express.js

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `express()` | Method | `services/search-service/src/index.js` (L8) |
| `express.json()` | Method | `services/search-service/src/index.js` (L30) |
| `app.use()` | Method | `services/search-service/src/index.js` (L18, L30, L44, L46, L50) |
| `app.get()` | Method | `services/search-service/src/index.js` (L32) |
| `app.listen()` | Method | `services/search-service/src/index.js` (L58) |
| `Router()` | Method | `services/search-service/src/routes/search.routes.js` (L9) |
| `router.get()` | Method | `services/search-service/src/routes/search.routes.js` (L12-L15) |
| `req.params` | Attribute | `services/search-service/src/controllers/search.controller.js` (L55) |
| `req.query` | Attribute | `services/search-service/src/controllers/search.controller.js` (L11-L12, L14-L17, L34) |
| `res.status()` | Method | `services/search-service/src/index.js` (L34, L47, L52) |
| `res.json()` | Method | `services/search-service/src/controllers/search.controller.js` (L26, L36, L45, L49, L56) |

#### Express Middleware Libraries (cors, dotenv)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `cors()` | Method | `services/search-service/src/index.js` (L19) |
| `dotenv.config()` | Method | `services/search-service/src/config/mongo.js` (L4)<br>`services/search-service/src/config/redis.js` (L4) |

#### MongoDB Atlas (mongodb Node.js driver & Atlas Search)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `new MongoClient()` | Constructor | `services/search-service/src/config/mongo.js` (L19) |
| `mongoClient.connect()` | Method | `services/search-service/src/config/mongo.js` (L36) |
| `mongoClient.close()` | Method | `services/search-service/src/config/mongo.js` (L57) |
| `mongoClient.db()` | Method | `services/search-service/src/config/mongo.js` (L37) |
| `db.command()` | Method | `services/search-service/src/config/mongo.js` (L45) |
| `db.collection()` | Method | `services/search-service/src/config/mongo.js` (L40)<br>`services/search-service/src/services/recommendation.service.js` (L10)<br>`services/search-service/src/jobs/build-frequently-bought.js` (L47-L48) |
| `collection.createIndex()` | Method | `services/search-service/src/jobs/build-frequently-bought.js` (L48)<br>`services/search-service/src/scripts/seed-products.js` (L24) |
| `collection.bulkWrite()` | Method | `services/search-service/src/jobs/build-frequently-bought.js` (L47)<br>`services/search-service/src/scripts/seed-products.js` (L23) |
| `collection.find()` | Method | `services/search-service/src/services/facet.service.js` (L60)<br>`services/search-service/src/services/recommendation.service.js` (L22)<br>`services/search-service/src/jobs/build-frequently-bought.js` (L14) |
| `collection.findOne()` | Method | `services/search-service/src/services/recommendation.service.js` (L10) |
| `collection.aggregate()` | Method | `services/search-service/src/services/search.service.js` (L61)<br>`services/search-service/src/services/autocomplete.service.js` (L23) |
| `cursor.project()` | Method | `services/search-service/src/services/recommendation.service.js` (L23) |
| `cursor.toArray()` | Method | `services/search-service/src/services/search.service.js` (L61)<br>`services/search-service/src/services/autocomplete.service.js` (L33)<br>`services/search-service/src/services/recommendation.service.js` (L24)<br>`services/search-service/src/jobs/build-frequently-bought.js` (L14)<br>`services/search-service/src/scripts/create-search-index.js` (L12) |
| `Atlas Search ($search / $facet / $$SEARCH_META)` | Aggregation Stage | `services/search-service/src/services/search.service.js` (L23-L24, L43, L53, L55)<br>`services/search-service/src/services/facet.service.js` (L52)<br>`services/search-service/src/services/autocomplete.service.js` (L8, L25) |

#### Upstash Redis (ioredis)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `new Redis()` | Constructor | `services/search-service/src/config/redis.js` (L8) |
| `redis.connect()` | Method | `services/search-service/src/config/redis.js` (L23) |
| `redis.on()` | Method | `services/search-service/src/config/redis.js` (L18-L19) |
| `redis.ping()` | Method | `services/search-service/src/config/redis.js` (L24) |
| `redis.status` | Attribute | `services/search-service/src/config/redis.js` (L23) |
| `redis.get()` | Method | `services/search-service/src/services/autocomplete.service.js` (L15) |
| `redis.set()` | Method | `services/search-service/src/services/autocomplete.service.js` (L38) |
| `redis.exists()` | Method | `services/search-service/src/services/trending.service.js` (L33) |
| `redis.multi()` | Method | `services/search-service/src/services/trending.service.js` (L19) |
| `redis.zincrby()` | Method | `services/search-service/src/services/trending.service.js` (L20) |
| `redis.expire()` | Method | `services/search-service/src/services/trending.service.js` (L21, L36) |
| `redis.zunionstore()` | Method | `services/search-service/src/services/trending.service.js` (L35) |
| `redis.zrevrange()` | Method | `services/search-service/src/services/trending.service.js` (L39) |
| `pipeline.exec()` | Method | `services/search-service/src/services/trending.service.js` (L22) |

#### Node.js & Web Platform Built-ins (process, URL, setTimeout)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `process.env` | Attribute | `services/search-service/src/index.js` (L9-L10)<br>`services/search-service/src/config/mongo.js` (L6-L8)<br>`services/search-service/src/config/redis.js` (L6)<br>`services/search-service/src/services/search.service.js` (L4)<br>`services/search-service/src/services/autocomplete.service.js` (L4)<br>`services/search-service/src/services/trending.service.js` (L9, L26)<br>`services/search-service/src/scripts/create-search-index.js` (L8)<br>`frontend/src/lib/searchApi.js` (L3-L4) |
| `process.exit()` | Method | `services/search-service/src/jobs/build-frequently-bought.js` (L50, L53)<br>`services/search-service/src/scripts/create-search-index.js` (L21, L24)<br>`services/search-service/src/scripts/seed-products.js` (L28, L31) |
| `new URL()` | Constructor | `services/search-service/src/jobs/build-frequently-bought.js` (L9)<br>`services/search-service/src/scripts/create-search-index.js` (L6)<br>`services/search-service/src/scripts/seed-products.js` (L6) |
| `setTimeout() / clearTimeout()` | Method | `frontend/src/hooks/useDebounce.js` (L10-L11) |

#### Next.js 16 (App Router, Navigation)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `Link (next/link)` | Component | `frontend/src/app/page.jsx` (L231, L235-L240, L248, L270, L275-L276, L513, L564, L596) |

#### React 19

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `useState()` | Hook | `frontend/src/hooks/useDebounce.js` (L7)<br>`frontend/src/app/page.jsx` (L45-L47, L50-L59, L61)<br>`frontend/src/components/search/FrequentlyBoughtTogether.jsx` (L10) |
| `useEffect()` | Hook | `frontend/src/hooks/useDebounce.js` (L9)<br>`frontend/src/app/page.jsx` (L65, L87, L94, L117)<br>`frontend/src/components/search/FrequentlyBoughtTogether.jsx` (L12) |
| `useMemo()` | Hook | `frontend/src/app/page.jsx` (L151, L154) |

#### Axios HTTP Client

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `axios.create()` | Method | `frontend/src/lib/searchApi.js` (L6) |
| `client.get()` | Method | `frontend/src/lib/searchApi.js` (L10, L15, L20, L25) |
| `response.data / response.status / response.headers` | Attribute | `frontend/src/lib/searchApi.js` (L11, L16, L21, L26) |

---

<a id="feature-4"></a>
## Feature 4: Phân hệ Giỏ hàng Thông minh (Cart), Guest Merge & Price Drift

- **Phạm vi mã nguồn:** `cart-service` (`:4004` deploy / `:4008` local) + `proto/catalog.proto` + `proto/inventory.proto` + Frontend CartContext & Checkout (`frontend/src/lib/cartApi.js`, `frontend/src/context/CartContext.jsx`, `frontend/src/app/checkout/page.jsx`)
- **Chức năng chính:** Giỏ hàng lưu trên Redis Hash (`cart:guest:<id>` TTL 7 ngày / `cart:user:<id>` TTL 30 ngày), Nhận diện kép Guest Cookie `guest_cart_id` + JWT Bearer, Gộp giỏ Guest → User nguyên tử qua `redis.multi()` khi đăng nhập, Phát hiện Biến động Giá & Kiểm tra tồn kho (Price Drift Detection) qua gRPC `GetSkuSnapshots` / `CheckStock` kèm `grpc.Metadata`, Lưu để mua sau (Save for Later), và Xóa toàn bộ giỏ sau đặt hàng thành công (`DELETE /api/cart`).

### 4.1. Danh sách Tech Stack sử dụng

| # | Tech Stack | Package / Phiên bản | Số lượng Attribute / Method sử dụng |
| :---: | :--- | :--- | :---: |
| 1 | **Express.js** | `express ^4.21.2` | 19 |
| 2 | **Express Middleware Libraries (cors, cookie-parser, dotenv)** | `cors ^2.8.5`, `cookie-parser ^1.4.7`, `dotenv ^16.4.7` | 3 |
| 3 | **Upstash Redis (ioredis)** | `ioredis ^5.4.2` | 12 |
| 4 | **gRPC & Protocol Buffers (@grpc/grpc-js, @grpc/proto-loader)** | `@grpc/grpc-js ^1.12.5`, `@grpc/proto-loader ^0.7.13`, `proto3` | 6 |
| 5 | **Authentication & Cryptography (jsonwebtoken)** | `jsonwebtoken ^9.0.2` | 1 |
| 6 | **Node.js & Web Platform Built-ins (crypto, fs, path, Promise.allSettled)** | Node.js 20+ & Browser Web APIs | 6 |
| 7 | **Next.js 16 (App Router, Navigation)** | `next 16.4.3` | 3 |
| 8 | **React 19** | `react 19.3.0`, `react-dom 19.3.0` | 7 |
| 9 | **Axios HTTP Client** | `axios ^1.20.0` | 7 |

### 4.2 & 4.3. Built-in Attributes, Methods & Tất cả vị trí xuất hiện

#### Express.js

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `express()` | Method | `services/cart-service/src/index.js` (L8) |
| `express.json()` | Method | `services/cart-service/src/index.js` (L37) |
| `app.set()` | Method | `services/cart-service/src/index.js` (L13) |
| `app.use()` | Method | `services/cart-service/src/index.js` (L22, L36-L37, L48, L50, L54) |
| `app.get()` | Method | `services/cart-service/src/index.js` (L39) |
| `app.listen()` | Method | `services/cart-service/src/index.js` (L62) |
| `Router()` | Method | `services/cart-service/src/routes/cart.routes.js` (L16) |
| `router.get()` | Method | `services/cart-service/src/routes/cart.routes.js` (L20) |
| `router.post()` | Method | `services/cart-service/src/routes/cart.routes.js` (L22, L25-L27, L29) |
| `router.patch()` | Method | `services/cart-service/src/routes/cart.routes.js` (L23) |
| `router.delete()` | Method | `services/cart-service/src/routes/cart.routes.js` (L21, L24, L28) |
| `req.headers` | Attribute | `services/cart-service/src/middleware/identity.middleware.js` (L24) |
| `req.cookies` | Attribute | `services/cart-service/src/middleware/identity.middleware.js` (L38) |
| `req.body` | Attribute | `services/cart-service/src/controllers/cart.controller.js` (L43-L45, L56-L57, L69-L70, L73-L74, L90) |
| `req.params` | Attribute | `services/cart-service/src/controllers/cart.controller.js` (L93, L103, L134, L144, L154) |
| `res.status()` | Method | `services/cart-service/src/index.js` (L41, L51, L56)<br>`services/cart-service/src/middleware/identity.middleware.js` (L59)<br>`services/cart-service/src/controllers/cart.controller.js` (L20, L30, L48, L50, L61, L76, L78, L91, L170) |
| `res.json()` | Method | `services/cart-service/src/index.js` (L41, L51, L56)<br>`services/cart-service/src/middleware/identity.middleware.js` (L59)<br>`services/cart-service/src/controllers/cart.controller.js` (L20, L30, L50, L61, L78, L91, L99, L106, L113, L126, L138, L148, L158, L166, L170) |
| `res.cookie()` | Method | `services/cart-service/src/middleware/identity.middleware.js` (L49) |
| `res.clearCookie()` | Method | `services/cart-service/src/controllers/cart.controller.js` (L124) |

#### Express Middleware Libraries (cors, cookie-parser, dotenv)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `cors()` | Method | `services/cart-service/src/index.js` (L23) |
| `cookieParser()` | Method | `services/cart-service/src/index.js` (L36) |
| `dotenv.config()` | Method | `services/cart-service/src/config/redis.js` (L4) |

#### Upstash Redis (ioredis)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `new Redis()` | Constructor | `services/cart-service/src/config/redis.js` (L8) |
| `redis.connect()` | Method | `services/cart-service/src/config/redis.js` (L23) |
| `redis.on()` | Method | `services/cart-service/src/config/redis.js` (L18-L19) |
| `redis.ping()` | Method | `services/cart-service/src/config/redis.js` (L24) |
| `redis.status` | Attribute | `services/cart-service/src/config/redis.js` (L23) |
| `redis.hset()` | Method | `services/cart-service/src/services/cart.service.js` (L56, L67)<br>`services/cart-service/src/services/saveForLater.service.js` (L15, L35) |
| `redis.hget()` | Method | `services/cart-service/src/services/cart.service.js` (L37) |
| `redis.hgetall()` | Method | `services/cart-service/src/services/cart.service.js` (L22) |
| `redis.hdel()` | Method | `services/cart-service/src/services/cart.service.js` (L73)<br>`services/cart-service/src/services/saveForLater.service.js` (L16, L36, L43) |
| `redis.del()` | Method | `services/cart-service/src/services/cart.service.js` (L77) |
| `redis.multi()` | Method | `services/cart-service/src/services/cart.service.js` (L17, L84)<br>`services/cart-service/src/services/merge.service.js` (L21)<br>`services/cart-service/src/services/saveForLater.service.js` (L14, L34) |
| `pipeline.exec()` | Method | `services/cart-service/src/services/cart.service.js` (L17, L96)<br>`services/cart-service/src/services/merge.service.js` (L38)<br>`services/cart-service/src/services/saveForLater.service.js` (L17, L37) |

#### gRPC & Protocol Buffers (@grpc/grpc-js, @grpc/proto-loader)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `Protobuf service/rpc/message` | IDL Definition | `proto/catalog.proto` (L6, L8, L11, L15, L23)<br>`proto/inventory.proto` (L9, L11-L17, L20, L24, L29, L33, L38, L51, L58, L68, L73, L80, L88, L92, L97, L101, L106, L111, L118) |
| `protoLoader.loadSync()` | Method | `services/cart-service/src/config/grpc.js` (L17) |
| `grpc.loadPackageDefinition()` | Method | `services/cart-service/src/config/grpc.js` (L16) |
| `grpc.credentials.createInsecure()` | Method | `services/cart-service/src/grpc/clients/catalog.client.js` (L10)<br>`services/cart-service/src/grpc/clients/inventory.client.js` (L9) |
| `new grpc.Metadata()` | Constructor | `services/cart-service/src/grpc/clients/inventory.client.js` (L15) |
| `metadata.add()` | Method | `services/cart-service/src/grpc/clients/inventory.client.js` (L17) |

#### Authentication & Cryptography (jsonwebtoken)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `jwt.verify()` | Method | `services/cart-service/src/middleware/identity.middleware.js` (L29) |

#### Node.js & Web Platform Built-ins (crypto, fs, path, Promise.allSettled)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `process.env` | Attribute | `services/cart-service/src/index.js` (L9-L10, L12-L13)<br>`services/cart-service/src/config/redis.js` (L6)<br>`services/cart-service/src/config/grpc.js` (L13, L32)<br>`services/cart-service/src/grpc/clients/catalog.client.js` (L9)<br>`services/cart-service/src/grpc/clients/inventory.client.js` (L8, L16-L17)<br>`services/cart-service/src/middleware/identity.middleware.js` (L6, L10, L48)<br>`services/cart-service/src/controllers/cart.controller.js` (L68)<br>`services/cart-service/src/services/cart.service.js` (L10-L11)<br>`frontend/src/lib/cartApi.js` (L4-L5) |
| `fs.readFileSync() / fs.existsSync()` | Method | `services/cart-service/src/config/grpc.js` (L13) |
| `path.resolve() / path.dirname()` | Method | `services/cart-service/src/config/grpc.js` (L7, L10-L11, L17) |
| `fileURLToPath()` | Method | `services/cart-service/src/config/grpc.js` (L7) |
| `crypto.randomUUID()` | Method | `services/cart-service/src/middleware/identity.middleware.js` (L47)<br>`frontend/src/app/checkout/page.jsx` (L18) |
| `Promise.allSettled()` | Method | `frontend/src/app/checkout/page.jsx` (L123) |

#### Next.js 16 (App Router, Navigation)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `Link (next/link)` | Component | `frontend/src/app/checkout/page.jsx` (L379, L396, L418, L432, L491, L494, L515, L673, L683) |
| `useRouter()` | Hook | `frontend/src/app/checkout/page.jsx` (L33) |
| `router.push()` | Method | `frontend/src/app/checkout/page.jsx` (L305) |

#### React 19

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `createContext()` | Method | `frontend/src/context/CartContext.jsx` (L8) |
| `useContext()` | Hook | `frontend/src/context/CartContext.jsx` (L130) |
| `useState()` | Hook | `frontend/src/context/CartContext.jsx` (L14-L18)<br>`frontend/src/app/checkout/page.jsx` (L50-L55, L57-L58, L61-L63, L65-L66) |
| `useEffect()` | Hook | `frontend/src/context/CartContext.jsx` (L43)<br>`frontend/src/app/checkout/page.jsx` (L98, L192) |
| `useCallback()` | Hook | `frontend/src/app/checkout/page.jsx` (L71, L82) |
| `useMemo()` | Hook | `frontend/src/context/CartContext.jsx` (L92, L97)<br>`frontend/src/app/checkout/page.jsx` (L175, L183, L210, L250) |
| `useRef()` | Hook | `frontend/src/context/CartContext.jsx` (L21)<br>`frontend/src/app/checkout/page.jsx` (L69) |

#### Axios HTTP Client

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `axios.create()` | Method | `frontend/src/lib/cartApi.js` (L8) |
| `client.interceptors.request.use()` | Method | `frontend/src/lib/cartApi.js` (L14) |
| `client.get()` | Method | `frontend/src/lib/cartApi.js` (L23)<br>`frontend/src/app/checkout/page.jsx` (L73, L75, L85, L124-L127) |
| `client.post()` | Method | `frontend/src/lib/cartApi.js` (L28, L49, L54, L59, L69)<br>`frontend/src/app/checkout/page.jsx` (L298) |
| `client.patch()` | Method | `frontend/src/lib/cartApi.js` (L33) |
| `client.delete()` | Method | `frontend/src/lib/cartApi.js` (L38, L43, L64) |
| `response.data / response.status / response.headers` | Attribute | `frontend/src/lib/cartApi.js` (L24, L29, L34, L39, L44, L50, L55, L60, L65, L70) |

---

<a id="feature-5"></a>
## Feature 5: Phân hệ Đặt hàng, Tồn kho & Thanh toán

- **Phạm vi mã nguồn:** `inventory-service` (`:4004`, gRPC `:50054`) + `order-service` (`:4005`, gRPC `:50055`) + `proto/inventory.proto` + Frontend Checkout/Orders
- **Chức năng chính:** Chống bán lố Flash Sale (2 tầng: Redis Lua + NeonDB Optimistic/Pessimistic Lock), Giữ hàng 15 phút & Auto-Release (RabbitMQ DLX + Redis ZSET Sweeper), Idempotency Key, Saga Pattern & Order Splitting, Thanh toán Mock / Stripe / VNPay.

### 5.1. Danh sách Tech Stack sử dụng

| # | Tech Stack | Package / Phiên bản | Số lượng Attribute / Method sử dụng |
| :---: | :--- | :--- | :---: |
| 1 | **gRPC & Protocol Buffers (@grpc/grpc-js, @grpc/proto-loader)** | `@grpc/grpc-js ^1.12.5`, `@grpc/proto-loader ^0.7.13`, `proto3` | 11 |
| 2 | **Express.js** | `express ^4.21.2` | 22 |
| 3 | **Express Middleware Libraries (cors, cookie-parser, dotenv)** | `cors ^2.8.5`, `cookie-parser ^1.4.7`, `dotenv ^16.4.7` | 2 |
| 4 | **Node.js & Web Platform Built-ins (crypto, fetch, EventSource, URL, Intl)** | Node.js 20+ & Browser Web APIs | 14 |
| 5 | **PostgreSQL / NeonDB (pg)** | `pg ^8.13.1` (NeonDB Serverless PostgreSQL) | 9 |
| 6 | **Upstash Redis (ioredis & Redis Lua)** | `ioredis ^5.4.2` (Upstash Redis + Server-side Lua Scripts) | 14 |
| 7 | **RabbitMQ / CloudAMQP (amqplib)** | `amqplib ^0.10.5` | 10 |
| 8 | **Authentication & Cryptography (jsonwebtoken, bcryptjs)** | `jsonwebtoken ^9.0.2`, `bcryptjs ^2.4.3` | 1 |
| 9 | **Next.js 16 (App Router, Middleware, Navigation)** | `next 16.4.3` | 6 |
| 10 | **React 19** | `react 19.3.0`, `react-dom 19.3.0` | 6 |
| 11 | **Axios HTTP Client** | `axios ^1.20.0` | 3 |

### 5.2 & 5.3. Built-in Attributes, Methods & Tất cả vị trí xuất hiện

#### gRPC & Protocol Buffers (@grpc/grpc-js, @grpc/proto-loader)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `Protobuf service/rpc/message` | IDL Definition | `proto/inventory.proto` (L9, L11-L17, L20, L24, L29, L33, L38, L51, L58, L68, L73, L80, L88, L92, L97, L101, L106, L111, L118) |
| `protoLoader.loadSync()` | Method | `services/inventory-service/src/grpc/server.js` (L24)<br>`services/order-service/src/config/inventoryClient.js` (L17) |
| `grpc.loadPackageDefinition()` | Method | `services/inventory-service/src/grpc/server.js` (L31)<br>`services/order-service/src/config/inventoryClient.js` (L24) |
| `new grpc.Server()` | Constructor | `services/inventory-service/src/grpc/server.js` (L48) |
| `server.addService()` | Method | `services/inventory-service/src/grpc/server.js` (L50) |
| `server.bindAsync()` | Method | `services/inventory-service/src/grpc/server.js` (L92) |
| `grpc.ServerCredentials.createInsecure()` | Method | `services/inventory-service/src/grpc/server.js` (L92) |
| `grpc.status` | Attribute | `services/inventory-service/src/grpc/server.js` (L36, L42) |
| `call.request` | Attribute | `services/inventory-service/src/grpc/server.js` (L39) |
| `call.metadata.get()` | Method | `services/inventory-service/src/grpc/server.js` (L35) |
| `grpc.credentials.createInsecure()` | Method | `services/order-service/src/config/inventoryClient.js` (L26) |

#### Express.js

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `express()` | Method | `services/inventory-service/src/index.js` (L14)<br>`services/order-service/src/index.js` (L15) |
| `express.json()` | Method | `services/inventory-service/src/index.js` (L35)<br>`services/order-service/src/index.js` (L44, L47) |
| `app.use()` | Method | `services/inventory-service/src/index.js` (L20, L35, L38, L61, L63, L67)<br>`services/order-service/src/index.js` (L27, L47, L50, L73, L75, L79) |
| `app.get()` | Method | `services/inventory-service/src/index.js` (L44, L48)<br>`services/order-service/src/index.js` (L56, L60) |
| `app.listen()` | Method | `services/inventory-service/src/index.js` (L72)<br>`services/order-service/src/index.js` (L84) |
| `res.status()` | Method | `services/inventory-service/src/index.js` (L45, L50, L64, L69)<br>`services/inventory-service/src/controllers/inventory.controller.js` (L5, L11, L21-L22, L35, L41, L46-L47, L61, L78, L80)<br>`services/inventory-service/src/middleware/auth.middleware.js` (L13, L21, L23)<br>`services/inventory-service/src/middleware/rbac.middleware.js` (L9)<br>`services/order-service/src/index.js` (L57, L62, L76, L81)<br>`services/order-service/src/controllers/order.controller.js` (L29, L41, L121, L145, L154, L161, L168, L176, L197, L207, L216, L220-L221, L233-L234, L238, L243, L245, L249, L258, L262, L271-L272, L276, L280, L282, L299, L303, L312, L321, L361, L364)<br>`services/order-service/src/middleware/auth.middleware.js` (L13, L21, L23)<br>`services/order-service/src/middleware/rateLimit.middleware.js` (L59) |
| `res.json()` | Method | `services/inventory-service/src/index.js` (L45, L50, L64, L69)<br>`services/inventory-service/src/controllers/inventory.controller.js` (L5, L11, L21-L22, L35, L41, L46-L47, L61, L78, L80)<br>`services/inventory-service/src/middleware/auth.middleware.js` (L13, L21, L23)<br>`services/inventory-service/src/middleware/rbac.middleware.js` (L9)<br>`services/order-service/src/index.js` (L57, L62, L76, L81)<br>`services/order-service/src/controllers/order.controller.js` (L29, L41, L121, L145, L154, L161, L168, L176, L197, L207, L216, L220-L221, L233-L234, L238, L243, L245, L249, L258, L262, L271-L272, L276, L280, L282, L299, L303, L312, L321, L361, L364)<br>`services/order-service/src/middleware/auth.middleware.js` (L13, L21, L23)<br>`services/order-service/src/middleware/rateLimit.middleware.js` (L59) |
| `req.body` | Attribute | `services/inventory-service/src/controllers/inventory.controller.js` (L38-L39, L74-L75)<br>`services/order-service/src/controllers/order.controller.js` (L152, L236, L296) |
| `req.params` | Attribute | `services/inventory-service/src/controllers/inventory.controller.js` (L20, L71)<br>`services/order-service/src/controllers/order.controller.js` (L215, L219, L232, L257, L270) |
| `req.query` | Attribute | `services/inventory-service/src/controllers/inventory.controller.js` (L59)<br>`services/order-service/src/controllers/order.controller.js` (L348, L360) |
| `req.headers` | Attribute | `services/inventory-service/src/middleware/auth.middleware.js` (L10)<br>`services/order-service/src/controllers/order.controller.js` (L296)<br>`services/order-service/src/middleware/auth.middleware.js` (L10) |
| `router.get()` | Method | `services/inventory-service/src/middleware/rbac.middleware.js` (L3)<br>`services/inventory-service/src/routes/inventory.routes.js` (L15-L16, L19)<br>`services/order-service/src/routes/order.routes.js` (L55-L58, L64, L67-L68, L76, L82, L85, L88, L91) |
| `Router()` | Method | `services/inventory-service/src/routes/inventory.routes.js` (L12)<br>`services/order-service/src/routes/order.routes.js` (L37) |
| `router.post()` | Method | `services/inventory-service/src/routes/inventory.routes.js` (L20, L23)<br>`services/order-service/src/middleware/rateLimit.middleware.js` (L8)<br>`services/order-service/src/routes/order.routes.js` (L61-L63, L77, L81, L84, L87, L89, L92-L94) |
| `express.raw()` | Method | `services/order-service/src/index.js` (L45) |
| `app.set()` | Method | `services/order-service/src/index.js` (L22) |
| `app.post()` | Method | `services/order-service/src/index.js` (L45) |
| `req.ip` | Attribute | `services/order-service/src/index.js` (L19)<br>`services/order-service/src/controllers/order.controller.js` (L188)<br>`services/order-service/src/middleware/rateLimit.middleware.js` (L16) |
| `req.get()` | Method | `services/order-service/src/controllers/order.controller.js` (L143) |
| `res.redirect()` | Method | `services/order-service/src/controllers/order.controller.js` (L349-L350, L353) |
| `res.set()` | Method | `services/order-service/src/controllers/order.controller.js` (L175)<br>`services/order-service/src/middleware/rateLimit.middleware.js` (L53-L54, L58) |
| `router.patch()` | Method | `services/order-service/src/routes/order.routes.js` (L69, L78, L83, L86) |

#### Express Middleware Libraries (cors, cookie-parser, dotenv)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `cors()` | Method | `services/inventory-service/src/index.js` (L21)<br>`services/order-service/src/index.js` (L28) |
| `dotenv.config()` | Method | `services/inventory-service/src/index.js` (L12)<br>`services/inventory-service/src/config/db.js` (L4)<br>`services/inventory-service/src/config/redis.js` (L4)<br>`services/inventory-service/src/config/rabbitmq.js` (L4)<br>`services/inventory-service/src/middleware/auth.middleware.js` (L4)<br>`services/order-service/src/index.js` (L13)<br>`services/order-service/src/config/db.js` (L4)<br>`services/order-service/src/config/redis.js` (L4)<br>`services/order-service/src/config/rabbitmq.js` (L4)<br>`services/order-service/src/config/inventoryClient.js` (L7)<br>`services/order-service/src/middleware/auth.middleware.js` (L4) |

#### Node.js & Web Platform Built-ins (crypto, fetch, EventSource, URL, Intl)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `process.env` | Attribute | `services/inventory-service/src/index.js` (L15-L16, L37)<br>`services/inventory-service/src/config/db.js` (L8, L10, L19-L23)<br>`services/inventory-service/src/config/redis.js` (L6)<br>`services/inventory-service/src/config/rabbitmq.js` (L15, L73-L74)<br>`services/inventory-service/src/controllers/inventory.controller.js` (L34)<br>`services/inventory-service/src/grpc/server.js` (L18, L78)<br>`services/inventory-service/src/middleware/auth.middleware.js` (L7)<br>`services/inventory-service/src/services/inventory.service.js` (L13)<br>`services/inventory-service/src/workers/expiry.worker.js` (L5-L6)<br>`services/order-service/src/index.js` (L16-L17, L20-L22, L49)<br>`services/order-service/src/config/db.js` (L8, L10, L19-L23)<br>`services/order-service/src/config/redis.js` (L6)<br>`services/order-service/src/config/rabbitmq.js` (L15, L73-L74)<br>`services/order-service/src/config/inventoryClient.js` (L13-L15)<br>`services/order-service/src/controllers/order.controller.js` (L24)<br>`services/order-service/src/middleware/auth.middleware.js` (L7)<br>`services/order-service/src/routes/order.routes.js` (L43)<br>`services/order-service/src/services/idempotency.service.js` (L4)<br>`services/order-service/src/services/order.saga.js` (L19-L20, L22)<br>`services/order-service/src/services/payment/index.js` (L7)<br>`services/order-service/src/services/payment/stripe.js` (L6, L8, L30, L49, L111, L128)<br>`services/order-service/src/services/payment/vnpay.js` (L3, L24, L34, L40, L56)<br>`services/order-service/src/workers/order.sweeper.js` (L3)<br>`frontend/src/lib/servicesApi.js` (L3-L6) |
| `fetch()` | Method | `services/inventory-service/src/config/rabbitmq.js` (L78)<br>`services/order-service/src/config/rabbitmq.js` (L78)<br>`services/order-service/src/services/payment/stripe.js` (L27, L110, L125) |
| `Buffer.from()` | Method | `services/inventory-service/src/config/rabbitmq.js` (L93)<br>`services/order-service/src/config/rabbitmq.js` (L93)<br>`services/order-service/src/services/payment/stripe.js` (L71, L73)<br>`services/order-service/src/services/payment/vnpay.js` (L24, L69-L70) |
| `path.resolve() / path.dirname()` | Method | `services/inventory-service/src/grpc/server.js` (L14, L16)<br>`services/order-service/src/config/inventoryClient.js` (L9, L11) |
| `fileURLToPath()` | Method | `services/inventory-service/src/grpc/server.js` (L14)<br>`services/order-service/src/config/inventoryClient.js` (L9) |
| `crypto.randomUUID()` | Method | `services/inventory-service/src/services/inventory.service.js` (L220)<br>`services/order-service/src/middleware/rateLimit.middleware.js` (L43)<br>`services/order-service/src/services/order.saga.js` (L165, L181)<br>`services/order-service/src/services/payment/index.js` (L51)<br>`frontend/src/app/checkout/page.jsx` (L16) |
| `process.exit()` | Method | `services/inventory-service/src/scripts/init-db.js` (L115, L118)<br>`services/inventory-service/src/scripts/sync-redis.js` (L8)<br>`services/order-service/src/scripts/init-db.js` (L256, L259) |
| `crypto.createHash()` | Method | `services/order-service/src/services/idempotency.service.js` (L19) |
| `crypto.randomBytes()` | Method | `services/order-service/src/services/order.saga.js` (L41) |
| `crypto.createHmac()` | Method | `services/order-service/src/services/payment/stripe.js` (L70)<br>`services/order-service/src/services/payment/vnpay.js` (L24) |
| `crypto.timingSafeEqual()` | Method | `services/order-service/src/services/payment/stripe.js` (L74)<br>`services/order-service/src/services/payment/vnpay.js` (L71) |
| `new URLSearchParams()` | Constructor | `services/order-service/src/services/payment/stripe.js` (L16, L119) |
| `Intl.NumberFormat` | Class | `frontend/src/lib/format.js` (L11) |
| `performance.now()` | Method | `frontend/src/app/checkout/page.jsx` (L265, L269, L310, L314) |

#### PostgreSQL / NeonDB (pg)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `new Pool()` | Constructor | `services/inventory-service/src/config/db.js` (L27)<br>`services/order-service/src/config/db.js` (L27) |
| `pool.query()` | Method | `services/inventory-service/src/config/db.js` (L35, L67)<br>`services/inventory-service/src/scripts/init-db.js` (L25, L28, L55, L84, L104)<br>`services/order-service/src/config/db.js` (L35, L67)<br>`services/order-service/src/scripts/init-db.js` (L7, L10, L53, L87, L110, L130, L147, L153, L208, L220) |
| `pool.connect()` | Method | `services/inventory-service/src/config/db.js` (L47)<br>`services/order-service/src/config/db.js` (L47) |
| `pool.on()` | Method | `services/inventory-service/src/config/db.js` (L29)<br>`services/order-service/src/config/db.js` (L29) |
| `client.query()` | Method | `services/inventory-service/src/config/db.js` (L49, L51, L55)<br>`services/inventory-service/src/services/inventory.service.js` (L113, L127, L141, L147, L254, L277, L285, L343, L356, L373, L417, L433, L462, L620, L624, L687, L695, L703, L710)<br>`services/order-service/src/config/db.js` (L49, L51, L55)<br>`services/order-service/src/services/order.saga.js` (L172, L183, L190, L197, L344, L352, L395, L419, L581) |
| `client.release()` | Method | `services/inventory-service/src/config/db.js` (L61)<br>`services/order-service/src/config/db.js` (L61) |
| `result.rows` | Attribute | `services/inventory-service/src/config/db.js` (L68)<br>`services/inventory-service/src/services/inventory.service.js` (L101, L103, L105, L137, L143, L154, L156, L174, L194, L212, L216, L226, L299, L328, L348, L369, L422, L443, L523, L543, L548, L566, L598, L622, L638, L640, L668, L714, L716)<br>`services/inventory-service/src/workers/expiry.worker.js` (L55)<br>`services/order-service/src/config/db.js` (L68)<br>`services/order-service/src/controllers/order.controller.js` (L244, L310, L335-L336)<br>`services/order-service/src/services/order.repo.js` (L69, L76, L80-L81, L98, L109, L129, L143-L144, L157)<br>`services/order-service/src/services/order.saga.js` (L65, L224, L434, L532, L589, L628, L638) |
| `result.rowCount` | Attribute | `services/inventory-service/src/services/inventory.service.js` (L136, L142, L156, L212, L328, L347, L363, L421, L442, L559, L622, L691, L699)<br>`services/inventory-service/src/workers/expiry.worker.js` (L55)<br>`services/order-service/src/controllers/order.controller.js` (L243, L276, L310, L333)<br>`services/order-service/src/services/order.repo.js` (L127)<br>`services/order-service/src/services/order.saga.js` (L223, L433, L531, L588, L647) |
| `pool.end()` | Method | `services/inventory-service/src/scripts/sync-redis.js` (L16) |

#### Upstash Redis (ioredis & Redis Lua)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `new Redis()` | Constructor | `services/inventory-service/src/config/redis.js` (L8)<br>`services/order-service/src/config/redis.js` (L8) |
| `redis.on()` | Method | `services/inventory-service/src/config/redis.js` (L21, L25)<br>`services/order-service/src/config/redis.js` (L21, L25) |
| `redis.ping()` | Method | `services/inventory-service/src/config/redis.js` (L34)<br>`services/order-service/src/config/redis.js` (L34) |
| `redis.status` | Attribute | `services/inventory-service/src/config/redis.js` (L31)<br>`services/order-service/src/config/redis.js` (L31) |
| `redis.defineCommand()` | Method | `services/inventory-service/src/config/redis.js` (L80, L116, L138)<br>`services/order-service/src/config/redis.js` (L58, L89, L127, L161) |
| `Lua redis.call()` | Method | `services/inventory-service/src/config/redis.js` (L82, L87, L99, L102, L118, L122, L124-L125, L141-L142, L144)<br>`services/order-service/src/config/redis.js` (L61, L63-L64, L68, L77, L96-L97, L100, L106-L107, L133-L134, L145-L147, L166-L168) |
| ↳ `redis.call('EXISTS', ...)` | Lua Redis Command | `services/inventory-service/src/config/redis.js` (L82, L118, L124, L141)<br>`services/order-service/src/config/redis.js` (L133, L145, L167) |
| ↳ `redis.call('GET', ...)` | Lua Redis Command | `services/inventory-service/src/config/redis.js` (L87)<br>`services/order-service/src/config/redis.js` (L134) |
| ↳ `redis.call('DECRBY', ...)` | Lua Redis Command | `services/inventory-service/src/config/redis.js` (L99) |
| ↳ `redis.call('SET', ...)` | Lua Redis Command | `services/inventory-service/src/config/redis.js` (L102, L144)<br>`services/order-service/src/config/redis.js` (L147) |
| ↳ `redis.call('DEL', ...)` | Lua Redis Command | `services/inventory-service/src/config/redis.js` (L122)<br>`services/order-service/src/config/redis.js` (L166) |
| ↳ `redis.call('INCRBY', ...)` | Lua Redis Command | `services/inventory-service/src/config/redis.js` (L125, L142) |
| ↳ `redis.call('HGET', ...)` | Lua Redis Command | `services/order-service/src/config/redis.js` (L61, L68, L77, L77) |
| ↳ `redis.call('HSET', ...)` | Lua Redis Command | `services/order-service/src/config/redis.js` (L63) |
| ↳ `redis.call('EXPIRE', ...)` | Lua Redis Command | `services/order-service/src/config/redis.js` (L64) |
| ↳ `redis.call('ZREMRANGEBYSCORE', ...)` | Lua Redis Command | `services/order-service/src/config/redis.js` (L96) |
| ↳ `redis.call('ZCARD', ...)` | Lua Redis Command | `services/order-service/src/config/redis.js` (L97) |
| ↳ `redis.call('ZRANGE', ...)` | Lua Redis Command | `services/order-service/src/config/redis.js` (L100) |
| ↳ `redis.call('ZADD', ...)` | Lua Redis Command | `services/order-service/src/config/redis.js` (L106) |
| ↳ `redis.call('PEXPIRE', ...)` | Lua Redis Command | `services/order-service/src/config/redis.js` (L107) |
| ↳ `redis.call('DECR', ...)` | Lua Redis Command | `services/order-service/src/config/redis.js` (L146) |
| ↳ `redis.call('INCR', ...)` | Lua Redis Command | `services/order-service/src/config/redis.js` (L168) |
| `redis.mget()` | Method | `services/inventory-service/src/services/inventory.service.js` (L71) |
| `redis.set()` | Method | `services/inventory-service/src/services/inventory.service.js` (L562) |
| `redis.del()` | Method | `services/inventory-service/src/services/inventory.service.js` (L397)<br>`services/order-service/src/services/idempotency.service.js` (L72) |
| `redis.zadd()` | Method | `services/inventory-service/src/services/inventory.service.js` (L303) |
| `redis.zrem()` | Method | `services/inventory-service/src/services/inventory.service.js` (L398, L480)<br>`services/inventory-service/src/workers/expiry.worker.js` (L22) |
| `redis.pipeline()` | Method | `services/inventory-service/src/services/inventory.service.js` (L72, L102) |
| `pipeline.exec()` | Method | `services/inventory-service/src/services/inventory.service.js` (L80, L104)<br>`services/order-service/src/services/idempotency.service.js` (L63) |
| `redis.zrangebyscore()` | Method | `services/inventory-service/src/workers/expiry.worker.js` (L40) |

#### RabbitMQ / CloudAMQP (amqplib)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `amqplib.connect()` | Method | `services/inventory-service/src/config/rabbitmq.js` (L34)<br>`services/order-service/src/config/rabbitmq.js` (L34) |
| `connection.createChannel()` | Method | `services/inventory-service/src/config/rabbitmq.js` (L42)<br>`services/order-service/src/config/rabbitmq.js` (L42) |
| `connection.on() / channel.on()` | Method | `services/inventory-service/src/config/rabbitmq.js` (L35-L36, L43)<br>`services/order-service/src/config/rabbitmq.js` (L35-L36, L43) |
| `channel.publish()` | Method | `services/inventory-service/src/config/rabbitmq.js` (L93)<br>`services/order-service/src/config/rabbitmq.js` (L93) |
| `channel.assertExchange()` | Method | `services/inventory-service/src/messaging/inventory.messaging.js` (L16-L18)<br>`services/order-service/src/messaging/order.messaging.js` (L12) |
| `channel.assertQueue()` | Method | `services/inventory-service/src/messaging/inventory.messaging.js` (L20, L29)<br>`services/order-service/src/messaging/order.messaging.js` (L14) |
| `channel.bindQueue()` | Method | `services/inventory-service/src/messaging/inventory.messaging.js` (L27, L30)<br>`services/order-service/src/messaging/order.messaging.js` (L15) |
| `channel.consume()` | Method | `services/inventory-service/src/messaging/inventory.messaging.js` (L32)<br>`services/order-service/src/messaging/order.messaging.js` (L17) |
| `channel.ack()` | Method | `services/inventory-service/src/messaging/inventory.messaging.js` (L40)<br>`services/order-service/src/messaging/order.messaging.js` (L24) |
| `channel.nack()` | Method | `services/inventory-service/src/messaging/inventory.messaging.js` (L44)<br>`services/order-service/src/messaging/order.messaging.js` (L28) |

#### Authentication & Cryptography (jsonwebtoken, bcryptjs)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `jwt.verify()` | Method | `services/inventory-service/src/middleware/auth.middleware.js` (L17)<br>`services/order-service/src/middleware/auth.middleware.js` (L17) |

#### Next.js 16 (App Router, Middleware, Navigation)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `Link (next/link)` | Component | `frontend/src/app/checkout/page.jsx` (L345, L375, L411, L578, L612, L645)<br>`frontend/src/app/orders/page.jsx` (L42, L48, L55)<br>`frontend/src/app/orders/[id]/page.jsx` (L74, L78)<br>`frontend/src/components/orders/PageShell.jsx` (L21-L22, L24, L26-L27, L38)<br>`frontend/src/components/orders/OrderView.jsx` (L83, L85) |
| `useRouter()` | Hook | `frontend/src/app/checkout/page.jsx` (L31) |
| `router.push()` | Method | `frontend/src/app/checkout/page.jsx` (L212) |
| `useParams()` | Hook | `frontend/src/app/orders/[id]/page.jsx` (L23) |
| `useSearchParams()` | Hook | `frontend/src/app/orders/[id]/page.jsx` (L24) |
| `searchParams.get()` | Method | `frontend/src/app/orders/[id]/page.jsx` (L25) |

#### React 19

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `useState()` | Hook | `frontend/src/app/checkout/page.jsx` (L34-L39, L41-L43, L46-L48, L50-L51, L55, L57-L59)<br>`frontend/src/app/orders/page.jsx` (L14-L16)<br>`frontend/src/app/orders/[id]/page.jsx` (L28-L31)<br>`frontend/src/components/orders/PaymentPanel.jsx` (L18-L19)<br>`frontend/src/components/orders/orderUi.jsx` (L67) |
| `useEffect()` | Hook | `frontend/src/app/checkout/page.jsx` (L70, L111)<br>`frontend/src/app/orders/page.jsx` (L18)<br>`frontend/src/app/orders/[id]/page.jsx` (L47, L57, L64)<br>`frontend/src/components/orders/orderUi.jsx` (L69) |
| `useCallback()` | Hook | `frontend/src/app/checkout/page.jsx` (L61)<br>`frontend/src/app/orders/[id]/page.jsx` (L33) |
| `useMemo()` | Hook | `frontend/src/app/checkout/page.jsx` (L102, L105, L129, L150) |
| `useRef()` | Hook | `frontend/src/app/checkout/page.jsx` (L54) |
| `Suspense` | Component | `frontend/src/app/orders/[id]/page.jsx` (L103) |

#### Axios HTTP Client

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `client.get()` | Method | `frontend/src/app/checkout/page.jsx` (L63-L64, L75-L78)<br>`frontend/src/app/orders/[id]/page.jsx` (L35)<br>`frontend/src/components/orders/PaymentPanel.jsx` (L33) |
| `client.post()` | Method | `frontend/src/app/checkout/page.jsx` (L192, L257, L302)<br>`frontend/src/components/orders/PaymentPanel.jsx` (L43, L46, L48) |
| `response.data / response.status / response.headers` | Attribute | `frontend/src/app/checkout/page.jsx` (L210, L212, L215, L218) |

---

<a id="feature-6"></a>
## Feature 6: Phân hệ Đánh giá, Hỏi đáp (Q&A) & Seller Central Dashboard

- **Phạm vi mã nguồn:** `review-service` (`:4006`) + `order-service` (Seller Central & gRPC `CheckVerifiedPurchase`) + `inventory-service` (Seller Stock) + `proto/order.proto` + Frontend `/products/[spuId]`, `/seller`
- **Chức năng chính:** Đánh giá sản phẩm có xác thực Verified Purchase (gRPC + RabbitMQ sync), Điểm sao trọng số & Biểu đồ phân bổ sao, Vote Helpful (Redis Set) & Lượt xem (HyperLogLog), Upload ảnh R2 Presigned URL, Hỏi đáp Q&A, Seller Central Dashboard & Fulfilment State Machine.

### 6.1. Danh sách Tech Stack sử dụng

| # | Tech Stack | Package / Phiên bản | Số lượng Attribute / Method sử dụng |
| :---: | :--- | :--- | :---: |
| 1 | **gRPC & Protocol Buffers (@grpc/grpc-js, @grpc/proto-loader)** | `@grpc/grpc-js ^1.12.5`, `@grpc/proto-loader ^0.7.13`, `proto3` | 10 |
| 2 | **Express.js** | `express ^4.21.2` | 19 |
| 3 | **Express Middleware Libraries (cors, cookie-parser, dotenv)** | `cors ^2.8.5`, `cookie-parser ^1.4.7`, `dotenv ^16.4.7` | 2 |
| 4 | **Node.js & Web Platform Built-ins (crypto, fetch, EventSource, URL, Intl)** | Node.js 20+ & Browser Web APIs | 11 |
| 5 | **MongoDB Atlas (mongodb Node.js driver)** | `mongodb ^6.12.0` (MongoDB Atlas) | 19 |
| 6 | **Upstash Redis (ioredis & Redis Lua)** | `ioredis ^5.4.2` (Upstash Redis + Server-side Lua Scripts) | 11 |
| 7 | **Cloudflare R2 (@aws-sdk/client-s3 & @aws-sdk/s3-request-presigner)** | `@aws-sdk/client-s3 ^3.700.0`, `@aws-sdk/s3-request-presigner ^3.700.0` | 3 |
| 8 | **RabbitMQ / CloudAMQP (amqplib)** | `amqplib ^0.10.5` | 9 |
| 9 | **Authentication & Cryptography (jsonwebtoken, bcryptjs)** | `jsonwebtoken ^9.0.2`, `bcryptjs ^2.4.3` | 1 |
| 10 | **PostgreSQL / NeonDB (pg)** | `pg ^8.13.1` (NeonDB Serverless PostgreSQL) | 6 |
| 11 | **Next.js 16 (App Router, Middleware, Navigation)** | `next 16.4.3` | 4 |
| 12 | **React 19** | `react 19.3.0`, `react-dom 19.3.0` | 4 |
| 13 | **Axios HTTP Client** | `axios ^1.20.0` | 5 |

### 6.2 & 6.3. Built-in Attributes, Methods & Tất cả vị trí xuất hiện

#### gRPC & Protocol Buffers (@grpc/grpc-js, @grpc/proto-loader)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `Protobuf service/rpc/message` | IDL Definition | `proto/order.proto` (L6, L8, L11, L16) |
| `protoLoader.loadSync()` | Method | `services/review-service/src/config/grpcClients.js` (L18)<br>`services/order-service/src/grpc/server.js` (L14) |
| `grpc.loadPackageDefinition()` | Method | `services/review-service/src/config/grpcClients.js` (L17)<br>`services/order-service/src/grpc/server.js` (L21) |
| `grpc.credentials.createInsecure()` | Method | `services/review-service/src/config/grpcClients.js` (L23, L27) |
| `new grpc.Server()` | Constructor | `services/order-service/src/grpc/server.js` (L52) |
| `server.addService()` | Method | `services/order-service/src/grpc/server.js` (L54) |
| `server.bindAsync()` | Method | `services/order-service/src/grpc/server.js` (L69) |
| `grpc.ServerCredentials.createInsecure()` | Method | `services/order-service/src/grpc/server.js` (L69) |
| `grpc.status` | Attribute | `services/order-service/src/grpc/server.js` (L57, L63) |
| `call.request` | Attribute | `services/order-service/src/grpc/server.js` (L60) |

#### Express.js

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `express()` | Method | `services/review-service/src/index.js` (L12) |
| `express.json()` | Method | `services/review-service/src/index.js` (L40) |
| `app.set()` | Method | `services/review-service/src/index.js` (L19) |
| `app.use()` | Method | `services/review-service/src/index.js` (L24, L40, L43, L66, L68, L72) |
| `app.get()` | Method | `services/review-service/src/index.js` (L49, L53) |
| `app.listen()` | Method | `services/review-service/src/index.js` (L77) |
| `req.ip` | Attribute | `services/review-service/src/index.js` (L16)<br>`services/review-service/src/controllers/review.controller.js` (L117)<br>`services/review-service/src/middleware/rateLimit.middleware.js` (L12) |
| `res.status()` | Method | `services/review-service/src/index.js` (L50, L55, L69, L74)<br>`services/review-service/src/controllers/review.controller.js` (L21, L25, L28, L98, L119, L133, L142, L163, L167, L173, L217, L223, L229, L238, L243, L245, L253, L259, L268, L272, L280, L308, L321, L326, L331, L334, L340)<br>`services/review-service/src/controllers/qa.controller.js` (L70, L84, L97, L101, L107, L132, L137, L139, L147, L153, L162, L166, L172, L190, L211)<br>`services/review-service/src/middleware/auth.middleware.js` (L17, L25, L27, L46)<br>`services/review-service/src/middleware/rateLimit.middleware.js` (L53)<br>`services/order-service/src/controllers/sellerOrder.controller.js` (L22, L29, L91, L161, L197, L203, L370)<br>`services/order-service/src/middleware/rbac.middleware.js` (L8)<br>`services/inventory-service/src/controllers/inventory.controller.js` (L5, L11, L21-L22, L35, L41, L46-L47, L61, L78, L80) |
| `res.json()` | Method | `services/review-service/src/index.js` (L50, L55, L69, L74)<br>`services/review-service/src/controllers/review.controller.js` (L21, L25, L28, L98, L119, L133, L142, L163, L167, L173, L217, L223, L229, L238, L243, L245, L253, L259, L268, L272, L280, L308, L321, L326, L331, L334, L340)<br>`services/review-service/src/controllers/qa.controller.js` (L70, L84, L97, L101, L107, L132, L137, L139, L147, L153, L162, L166, L172, L190, L211)<br>`services/review-service/src/middleware/auth.middleware.js` (L17, L25, L27, L46)<br>`services/review-service/src/middleware/rateLimit.middleware.js` (L53)<br>`services/order-service/src/controllers/sellerOrder.controller.js` (L22, L29, L91, L161, L197, L203, L370)<br>`services/order-service/src/middleware/rbac.middleware.js` (L8)<br>`services/inventory-service/src/controllers/inventory.controller.js` (L5, L11, L21-L22, L35, L41, L46-L47, L61, L78, L80) |
| `req.body` | Attribute | `services/review-service/src/controllers/review.controller.js` (L165, L270, L324)<br>`services/review-service/src/controllers/qa.controller.js` (L99, L164)<br>`services/order-service/src/controllers/sellerOrder.controller.js` (L200-L201, L220-L221, L339-L340)<br>`services/inventory-service/src/controllers/inventory.controller.js` (L38-L39, L74-L75) |
| `req.params` | Attribute | `services/review-service/src/controllers/review.controller.js` (L97, L132, L162, L216, L237, L267)<br>`services/review-service/src/controllers/qa.controller.js` (L69, L96, L131, L161)<br>`services/order-service/src/controllers/sellerOrder.controller.js` (L195)<br>`services/inventory-service/src/controllers/inventory.controller.js` (L20, L71) |
| `req.query` | Attribute | `services/review-service/src/controllers/review.controller.js` (L103, L105, L107-L109)<br>`services/review-service/src/controllers/qa.controller.js` (L74-L75)<br>`services/order-service/src/controllers/sellerOrder.controller.js` (L35, L50, L126-L127)<br>`services/inventory-service/src/controllers/inventory.controller.js` (L59) |
| `req.headers` | Attribute | `services/review-service/src/middleware/auth.middleware.js` (L10) |
| `res.set()` | Method | `services/review-service/src/middleware/rateLimit.middleware.js` (L47-L48, L52) |
| `Router()` | Method | `services/review-service/src/routes/review.routes.js` (L16) |
| `router.get()` | Method | `services/review-service/src/routes/review.routes.js` (L28-L29, L31, L38)<br>`services/inventory-service/src/routes/inventory.routes.js` (L17-L18, L21) |
| `router.post()` | Method | `services/review-service/src/routes/review.routes.js` (L30, L32-L34, L39-L41)<br>`services/inventory-service/src/routes/inventory.routes.js` (L22, L27) |
| `router.patch()` | Method | `services/inventory-service/src/routes/inventory.routes.js` (L23) |
| `router.delete()` | Method | `services/review-service/src/routes/review.routes.js` (L35)<br>`services/inventory-service/src/routes/inventory.routes.js` (L24) |

#### Express Middleware Libraries (cors, cookie-parser, dotenv)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `cors()` | Method | `services/review-service/src/index.js` (L25) |
| `dotenv.config()` | Method | `services/review-service/src/index.js` (L10)<br>`services/review-service/src/config/mongo.js` (L4)<br>`services/review-service/src/config/redis.js` (L4)<br>`services/review-service/src/config/r2.js` (L6)<br>`services/review-service/src/config/rabbitmq.js` (L4)<br>`services/review-service/src/config/grpcClients.js` (L7)<br>`services/review-service/src/middleware/auth.middleware.js` (L4) |

#### Node.js & Web Platform Built-ins (crypto, fetch, EventSource, URL, Intl)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `process.env` | Attribute | `services/review-service/src/index.js` (L13-L14, L17-L19, L42)<br>`services/review-service/src/config/mongo.js` (L6-L7)<br>`services/review-service/src/config/redis.js` (L6)<br>`services/review-service/src/config/r2.js` (L16-L20)<br>`services/review-service/src/config/rabbitmq.js` (L13)<br>`services/review-service/src/config/grpcClients.js` (L13-L14, L22, L26)<br>`services/review-service/src/controllers/review.controller.js` (L11, L291, L294)<br>`services/review-service/src/controllers/qa.controller.js` (L194, L197)<br>`services/review-service/src/middleware/auth.middleware.js` (L7)<br>`services/order-service/src/grpc/server.js` (L11, L68)<br>`services/inventory-service/src/controllers/inventory.controller.js` (L34) |
| `crypto.randomUUID()` | Method | `services/review-service/src/config/r2.js` (L48)<br>`services/review-service/src/controllers/qa.controller.js` (L175)<br>`services/review-service/src/middleware/rateLimit.middleware.js` (L37) |
| `new URL()` | Constructor | `services/review-service/src/config/r2.js` (L63) |
| `path.resolve() / path.dirname()` | Method | `services/review-service/src/config/grpcClients.js` (L9, L11, L18)<br>`services/order-service/src/grpc/server.js` (L7, L9) |
| `fileURLToPath()` | Method | `services/review-service/src/config/grpcClients.js` (L9)<br>`services/order-service/src/grpc/server.js` (L7) |
| `fetch()` | Method | `services/review-service/src/controllers/review.controller.js` (L292)<br>`services/review-service/src/controllers/qa.controller.js` (L195)<br>`frontend/src/components/reviews/ReviewsSection.jsx` (L109) |
| `process.argv` | Attribute | `services/inventory-service/src/scripts/assign-seller.js` (L13-L14) |
| `process.exit()` | Method | `services/inventory-service/src/scripts/assign-seller.js` (L23) |
| `new FileReader()` | Constructor | `frontend/src/components/seller/StockPanel.jsx` (L12) |
| `HTMLCanvasElement (getContext / toDataURL)` | Method | `frontend/src/components/seller/StockPanel.jsx` (L24, L26) |
| `window.confirm()` | Method | `frontend/src/components/seller/StockPanel.jsx` (L129) |

#### MongoDB Atlas (mongodb Node.js driver)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `new MongoClient()` | Constructor | `services/review-service/src/config/mongo.js` (L10) |
| `mongoClient.connect()` | Method | `services/review-service/src/config/mongo.js` (L39) |
| `mongoClient.db()` | Method | `services/review-service/src/config/mongo.js` (L40) |
| `db.command()` | Method | `services/review-service/src/config/mongo.js` (L54) |
| `db.collection()` | Method | `services/review-service/src/config/mongo.js` (L21, L27-L28, L31, L64-L67) |
| `collection.createIndex()` | Method | `services/review-service/src/config/mongo.js` (L23-L28, L32-L33) |
| `ObjectId (new ObjectId / ObjectId.isValid)` | Class / Method | `services/review-service/src/controllers/review.controller.js` (L1, L221, L242, L277)<br>`services/review-service/src/controllers/qa.controller.js` (L1, L136, L171) |
| `collection.find()` | Method | `services/review-service/src/controllers/review.controller.js` (L113)<br>`services/review-service/src/controllers/qa.controller.js` (L79) |
| `collection.findOne()` | Method | `services/review-service/src/controllers/review.controller.js` (L139, L221, L242, L277)<br>`services/review-service/src/controllers/qa.controller.js` (L136, L171)<br>`services/review-service/src/services/ratingStats.service.js` (L83)<br>`services/review-service/src/services/verifiedPurchase.service.js` (L45) |
| `collection.findOneAndUpdate()` | Method | `services/review-service/src/controllers/review.controller.js` (L182)<br>`services/review-service/src/controllers/qa.controller.js` (L184) |
| `collection.updateOne()` | Method | `services/review-service/src/controllers/review.controller.js` (L258, L289)<br>`services/review-service/src/controllers/qa.controller.js` (L152)<br>`services/review-service/src/services/ratingStats.service.js` (L60)<br>`services/review-service/src/services/verifiedPurchase.service.js` (L21) |
| `collection.deleteOne()` | Method | `services/review-service/src/controllers/review.controller.js` (L226) |
| `collection.countDocuments()` | Method | `services/review-service/src/controllers/review.controller.js` (L114)<br>`services/review-service/src/controllers/qa.controller.js` (L80) |
| `cursor.sort()` | Method | `services/review-service/src/controllers/review.controller.js` (L113)<br>`services/review-service/src/controllers/qa.controller.js` (L79) |
| `cursor.skip()` | Method | `services/review-service/src/controllers/review.controller.js` (L113)<br>`services/review-service/src/controllers/qa.controller.js` (L79) |
| `cursor.limit()` | Method | `services/review-service/src/controllers/review.controller.js` (L113)<br>`services/review-service/src/controllers/qa.controller.js` (L79) |
| `cursor.toArray()` | Method | `services/review-service/src/controllers/review.controller.js` (L113)<br>`services/review-service/src/controllers/qa.controller.js` (L79)<br>`services/review-service/src/services/ratingStats.service.js` (L52) |
| `collection.insertOne()` | Method | `services/review-service/src/controllers/qa.controller.js` (L120) |
| `collection.aggregate()` | Method | `services/review-service/src/services/ratingStats.service.js` (L52) |

#### Upstash Redis (ioredis & Redis Lua)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `new Redis()` | Constructor | `services/review-service/src/config/redis.js` (L8) |
| `redis.on()` | Method | `services/review-service/src/config/redis.js` (L21, L25) |
| `redis.ping()` | Method | `services/review-service/src/config/redis.js` (L34) |
| `redis.status` | Attribute | `services/review-service/src/config/redis.js` (L31) |
| `redis.defineCommand()` | Method | `services/review-service/src/config/redis.js` (L60, L77) |
| `Lua redis.call()` | Method | `services/review-service/src/config/redis.js` (L63-L65, L67-L68, L84-L85, L88, L94-L95) |
| ↳ `redis.call('SISMEMBER', ...)` | Lua Redis Command | `services/review-service/src/config/redis.js` (L63) |
| ↳ `redis.call('SREM', ...)` | Lua Redis Command | `services/review-service/src/config/redis.js` (L64) |
| ↳ `redis.call('SCARD', ...)` | Lua Redis Command | `services/review-service/src/config/redis.js` (L65, L68) |
| ↳ `redis.call('SADD', ...)` | Lua Redis Command | `services/review-service/src/config/redis.js` (L67) |
| ↳ `redis.call('ZREMRANGEBYSCORE', ...)` | Lua Redis Command | `services/review-service/src/config/redis.js` (L84) |
| ↳ `redis.call('ZCARD', ...)` | Lua Redis Command | `services/review-service/src/config/redis.js` (L85) |
| ↳ `redis.call('ZRANGE', ...)` | Lua Redis Command | `services/review-service/src/config/redis.js` (L88) |
| ↳ `redis.call('ZADD', ...)` | Lua Redis Command | `services/review-service/src/config/redis.js` (L94) |
| ↳ `redis.call('PEXPIRE', ...)` | Lua Redis Command | `services/review-service/src/config/redis.js` (L95) |
| `redis.del()` | Method | `services/review-service/src/controllers/review.controller.js` (L227)<br>`services/review-service/src/services/ratingStats.service.js` (L66) |
| `redis.pipeline()` | Method | `services/review-service/src/controllers/review.controller.js` (L73, L86)<br>`services/review-service/src/controllers/qa.controller.js` (L37) |
| `pipeline.exec()` | Method | `services/review-service/src/controllers/review.controller.js` (L75, L86)<br>`services/review-service/src/controllers/qa.controller.js` (L39) |
| `redis.get()` | Method | `services/review-service/src/services/ratingStats.service.js` (L76) |
| `redis.set()` | Method | `services/review-service/src/services/ratingStats.service.js` (L97) |

#### Cloudflare R2 (@aws-sdk/client-s3 & @aws-sdk/s3-request-presigner)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `new S3Client()` | Constructor | `services/review-service/src/config/r2.js` (L32) |
| `new PutObjectCommand()` | Constructor | `services/review-service/src/config/r2.js` (L52) |
| `getSignedUrl()` | Method | `services/review-service/src/config/r2.js` (L50) |

#### RabbitMQ / CloudAMQP (amqplib)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `amqplib.connect()` | Method | `services/review-service/src/config/rabbitmq.js` (L32) |
| `connection.createChannel()` | Method | `services/review-service/src/config/rabbitmq.js` (L40) |
| `connection.on() / channel.on()` | Method | `services/review-service/src/config/rabbitmq.js` (L33-L34, L41) |
| `channel.assertExchange()` | Method | `services/review-service/src/messaging/review.messaging.js` (L10)<br>`services/order-service/src/messaging/order.messaging.js` (L12) |
| `channel.assertQueue()` | Method | `services/review-service/src/messaging/review.messaging.js` (L11)<br>`services/order-service/src/messaging/order.messaging.js` (L14) |
| `channel.bindQueue()` | Method | `services/review-service/src/messaging/review.messaging.js` (L12)<br>`services/order-service/src/messaging/order.messaging.js` (L15) |
| `channel.consume()` | Method | `services/review-service/src/messaging/review.messaging.js` (L14)<br>`services/order-service/src/messaging/order.messaging.js` (L17) |
| `channel.ack()` | Method | `services/review-service/src/messaging/review.messaging.js` (L35)<br>`services/order-service/src/messaging/order.messaging.js` (L24) |
| `channel.nack()` | Method | `services/review-service/src/messaging/review.messaging.js` (L40)<br>`services/order-service/src/messaging/order.messaging.js` (L28) |

#### Authentication & Cryptography (jsonwebtoken, bcryptjs)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `jwt.verify()` | Method | `services/review-service/src/middleware/auth.middleware.js` (L21, L36) |

#### PostgreSQL / NeonDB (pg)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `client.query()` | Method | `services/order-service/src/controllers/sellerOrder.controller.js` (L209, L231, L256, L269, L286, L295, L303, L310)<br>`services/inventory-service/src/scripts/assign-seller.js` (L28, L35, L37, L42-L43, L51, L53-L54, L57, L59, L64) |
| `result.rows` | Attribute | `services/order-service/src/controllers/sellerOrder.controller.js` (L89, L96-L98, L105, L110, L143, L148, L163, L214, L235, L259, L307, L325)<br>`services/order-service/src/grpc/server.js` (L39)<br>`services/inventory-service/src/scripts/assign-seller.js` (L30, L38, L40, L52, L56) |
| `result.rowCount` | Attribute | `services/order-service/src/controllers/sellerOrder.controller.js` (L213)<br>`services/order-service/src/grpc/server.js` (L37)<br>`services/inventory-service/src/scripts/assign-seller.js` (L29, L36, L53-L54, L57, L61) |
| `pool.connect()` | Method | `services/inventory-service/src/scripts/assign-seller.js` (L26) |
| `pool.end()` | Method | `services/inventory-service/src/scripts/assign-seller.js` (L69) |
| `client.release()` | Method | `services/inventory-service/src/scripts/assign-seller.js` (L68) |

#### Next.js 16 (App Router, Middleware, Navigation)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `Link (next/link)` | Component | `frontend/src/app/products/[spuId]/page.jsx` (L99)<br>`frontend/src/components/reviews/ReviewsSection.jsx` (L192)<br>`frontend/src/components/reviews/QuestionsSection.jsx` (L128)<br>`frontend/src/app/seller/page.jsx` (L58) |
| `useParams()` | Hook | `frontend/src/app/products/[spuId]/page.jsx` (L16) |
| `useRouter()` | Hook | `frontend/src/app/seller/page.jsx` (L21) |
| `router.replace()` | Method | `frontend/src/app/seller/page.jsx` (L31) |

#### React 19

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `useState()` | Hook | `frontend/src/app/products/[spuId]/page.jsx` (L18-L22)<br>`frontend/src/components/reviews/ReviewsSection.jsx` (L19-L24, L26-L35)<br>`frontend/src/components/reviews/QuestionsSection.jsx` (L21-L29)<br>`frontend/src/app/seller/page.jsx` (L25-L28)<br>`frontend/src/components/seller/PackagesPanel.jsx` (L28-L35)<br>`frontend/src/components/seller/StockPanel.jsx` (L11-L17) |
| `useEffect()` | Hook | `frontend/src/app/products/[spuId]/page.jsx` (L24, L50)<br>`frontend/src/components/reviews/ReviewsSection.jsx` (L61, L75)<br>`frontend/src/components/reviews/QuestionsSection.jsx` (L47)<br>`frontend/src/app/seller/page.jsx` (L30, L44)<br>`frontend/src/components/seller/PackagesPanel.jsx` (L48)<br>`frontend/src/components/seller/StockPanel.jsx` (L32) |
| `useCallback()` | Hook | `frontend/src/app/products/[spuId]/page.jsx` (L39)<br>`frontend/src/components/reviews/ReviewsSection.jsx` (L37, L66)<br>`frontend/src/components/reviews/QuestionsSection.jsx` (L31)<br>`frontend/src/app/seller/page.jsx` (L34)<br>`frontend/src/components/seller/PackagesPanel.jsx` (L37)<br>`frontend/src/components/seller/StockPanel.jsx` (L19) |
| `Suspense` | Component | `frontend/src/app/products/[spuId]/page.jsx` (L139) |

#### Axios HTTP Client

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `client.get()` | Method | `frontend/src/app/products/[spuId]/page.jsx` (L42)<br>`frontend/src/components/reviews/ReviewsSection.jsx` (L40, L68, L86)<br>`frontend/src/components/reviews/QuestionsSection.jsx` (L34)<br>`frontend/src/app/seller/page.jsx` (L36)<br>`frontend/src/components/seller/PackagesPanel.jsx` (L39)<br>`frontend/src/components/seller/StockPanel.jsx` (L21) |
| `client.post()` | Method | `frontend/src/app/products/[spuId]/page.jsx` (L66)<br>`frontend/src/components/reviews/ReviewsSection.jsx` (L108, L125, L150, L163)<br>`frontend/src/components/reviews/QuestionsSection.jsx` (L57, L70, L85)<br>`frontend/src/components/seller/StockPanel.jsx` (L71) |
| `client.delete()` | Method | `frontend/src/app/products/[spuId]/page.jsx` (L59)<br>`frontend/src/components/reviews/ReviewsSection.jsx` (L140)<br>`frontend/src/components/seller/StockPanel.jsx` (L136) |
| `response.data / response.status / response.headers` | Attribute | `frontend/src/components/reviews/ReviewsSection.jsx` (L130) |
| `client.patch()` | Method | `frontend/src/components/seller/PackagesPanel.jsx` (L71)<br>`frontend/src/components/seller/StockPanel.jsx` (L114) |

---

<a id="feature-7"></a>
## Feature 7: Hệ thống Mã giảm giá, Voucher & Flash Coupon

- **Phạm vi mã nguồn:** `order-service` (`:4005` — Voucher Engine + Redis Lua + Saga hooks) + Frontend `/checkout`, `/seller`, `/account`
- **Chức năng chính:** Voucher 2 tầng cộng dồn (Platform + Seller), Live Preview chiết khấu, Chống dùng lố Flash Coupon bằng Redis Lua `claimVouchers` + NeonDB `FOR UPDATE`, Giữ lượt & Hoàn lượt tự động theo Saga, Quản lý Voucher cho Seller & Admin.

### 7.1. Danh sách Tech Stack sử dụng

| # | Tech Stack | Package / Phiên bản | Số lượng Attribute / Method sử dụng |
| :---: | :--- | :--- | :---: |
| 1 | **Express Middleware Libraries (cors, cookie-parser, dotenv)** | `cors ^2.8.5`, `cookie-parser ^1.4.7`, `dotenv ^16.4.7` | 1 |
| 2 | **Upstash Redis (ioredis & Redis Lua)** | `ioredis ^5.4.2` (Upstash Redis + Server-side Lua Scripts) | 11 |
| 3 | **Node.js & Web Platform Built-ins (crypto, fetch, EventSource, URL, Intl)** | Node.js 20+ & Browser Web APIs | 5 |
| 4 | **PostgreSQL / NeonDB (pg)** | `pg ^8.13.1` (NeonDB Serverless PostgreSQL) | 4 |
| 5 | **Express.js** | `express ^4.21.2` | 8 |
| 6 | **Next.js 16 (App Router, Middleware, Navigation)** | `next 16.4.3` | 4 |
| 7 | **React 19** | `react 19.3.0`, `react-dom 19.3.0` | 5 |
| 8 | **Axios HTTP Client** | `axios ^1.20.0` | 4 |

### 7.2 & 7.3. Built-in Attributes, Methods & Tất cả vị trí xuất hiện

#### Express Middleware Libraries (cors, cookie-parser, dotenv)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `dotenv.config()` | Method | `services/order-service/src/config/redis.js` (L4) |

#### Upstash Redis (ioredis & Redis Lua)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `new Redis()` | Constructor | `services/order-service/src/config/redis.js` (L8) |
| `redis.on()` | Method | `services/order-service/src/config/redis.js` (L21, L25) |
| `redis.ping()` | Method | `services/order-service/src/config/redis.js` (L34) |
| `redis.status` | Attribute | `services/order-service/src/config/redis.js` (L31) |
| `redis.defineCommand()` | Method | `services/order-service/src/config/redis.js` (L58, L89, L127, L161) |
| `Lua redis.call()` | Method | `services/order-service/src/config/redis.js` (L61, L63-L64, L68, L77, L96-L97, L100, L106-L107, L133-L134, L145-L147, L166-L168) |
| ↳ `redis.call('HGET', ...)` | Lua Redis Command | `services/order-service/src/config/redis.js` (L61, L68, L77, L77) |
| ↳ `redis.call('HSET', ...)` | Lua Redis Command | `services/order-service/src/config/redis.js` (L63) |
| ↳ `redis.call('EXPIRE', ...)` | Lua Redis Command | `services/order-service/src/config/redis.js` (L64) |
| ↳ `redis.call('ZREMRANGEBYSCORE', ...)` | Lua Redis Command | `services/order-service/src/config/redis.js` (L96) |
| ↳ `redis.call('ZCARD', ...)` | Lua Redis Command | `services/order-service/src/config/redis.js` (L97) |
| ↳ `redis.call('ZRANGE', ...)` | Lua Redis Command | `services/order-service/src/config/redis.js` (L100) |
| ↳ `redis.call('ZADD', ...)` | Lua Redis Command | `services/order-service/src/config/redis.js` (L106) |
| ↳ `redis.call('PEXPIRE', ...)` | Lua Redis Command | `services/order-service/src/config/redis.js` (L107) |
| ↳ `redis.call('EXISTS', ...)` | Lua Redis Command | `services/order-service/src/config/redis.js` (L133, L145, L167) |
| ↳ `redis.call('GET', ...)` | Lua Redis Command | `services/order-service/src/config/redis.js` (L134) |
| ↳ `redis.call('DECR', ...)` | Lua Redis Command | `services/order-service/src/config/redis.js` (L146) |
| ↳ `redis.call('SET', ...)` | Lua Redis Command | `services/order-service/src/config/redis.js` (L147) |
| ↳ `redis.call('DEL', ...)` | Lua Redis Command | `services/order-service/src/config/redis.js` (L166) |
| ↳ `redis.call('INCR', ...)` | Lua Redis Command | `services/order-service/src/config/redis.js` (L168) |
| `redis.mget()` | Method | `services/order-service/src/services/voucher.service.js` (L158) |
| `redis.set()` | Method | `services/order-service/src/services/voucher.service.js` (L523, L558) |
| `redis.del()` | Method | `services/order-service/src/services/voucher.service.js` (L189) |
| `redis.pipeline()` | Method | `services/order-service/src/services/voucher.service.js` (L159) |
| `pipeline.exec()` | Method | `services/order-service/src/services/voucher.service.js` (L168) |

#### Node.js & Web Platform Built-ins (crypto, fetch, EventSource, URL, Intl)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `process.env` | Attribute | `services/order-service/src/config/redis.js` (L6)<br>`services/order-service/src/services/order.saga.js` (L19-L20, L22)<br>`services/order-service/src/routes/order.routes.js` (L43) |
| `crypto.randomUUID()` | Method | `services/order-service/src/services/order.saga.js` (L165, L181)<br>`frontend/src/app/checkout/page.jsx` (L16) |
| `crypto.randomBytes()` | Method | `services/order-service/src/services/order.saga.js` (L41) |
| `process.exit()` | Method | `services/order-service/src/scripts/init-db.js` (L256, L259) |
| `performance.now()` | Method | `frontend/src/app/checkout/page.jsx` (L265, L269, L310, L314) |

#### PostgreSQL / NeonDB (pg)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `client.query()` | Method | `services/order-service/src/services/voucher.service.js` (L325, L327, L354, L358, L380, L387-L388, L393, L402, L409-L410, L414, L548-L549)<br>`services/order-service/src/services/order.saga.js` (L172, L183, L190, L197, L344, L352, L395, L419, L581) |
| `result.rows` | Attribute | `services/order-service/src/services/voucher.service.js` (L223, L240, L288, L292, L333, L335, L348, L386, L408, L453, L463, L522, L538, L545, L555)<br>`services/order-service/src/services/order.saga.js` (L65, L224, L434, L532, L589, L628, L638) |
| `result.rowCount` | Attribute | `services/order-service/src/services/voucher.service.js` (L287, L384, L406, L538, L544)<br>`services/order-service/src/services/order.saga.js` (L223, L433, L531, L588, L647) |
| `pool.query()` | Method | `services/order-service/src/scripts/init-db.js` (L7, L10, L53, L87, L110, L130, L147, L153, L208, L220) |

#### Express.js

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `req.body` | Attribute | `services/order-service/src/controllers/voucher.controller.js` (L37-L38, L81, L109-L110) |
| `req.params` | Attribute | `services/order-service/src/controllers/voucher.controller.js` (L93) |
| `res.status()` | Method | `services/order-service/src/controllers/voucher.controller.js` (L17, L20, L26, L41, L62, L72, L83, L85, L94, L98-L99, L107, L112, L117-L118) |
| `res.json()` | Method | `services/order-service/src/controllers/voucher.controller.js` (L17, L20, L26, L41, L62, L72, L83, L85, L94, L98-L99, L107, L112, L117-L118) |
| `Router()` | Method | `services/order-service/src/routes/order.routes.js` (L37) |
| `router.get()` | Method | `services/order-service/src/routes/order.routes.js` (L55-L58, L64, L67-L68, L76, L82, L85, L88, L91) |
| `router.post()` | Method | `services/order-service/src/routes/order.routes.js` (L61-L63, L77, L81, L84, L87, L89, L92-L94) |
| `router.patch()` | Method | `services/order-service/src/routes/order.routes.js` (L69, L78, L83, L86) |

#### Next.js 16 (App Router, Middleware, Navigation)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `Link (next/link)` | Component | `frontend/src/app/checkout/page.jsx` (L345, L375, L411, L578, L612, L645)<br>`frontend/src/app/seller/page.jsx` (L58)<br>`frontend/src/app/account/page.jsx` (L36-L39, L50) |
| `useRouter()` | Hook | `frontend/src/app/checkout/page.jsx` (L31)<br>`frontend/src/app/seller/page.jsx` (L21)<br>`frontend/src/app/account/page.jsx` (L18) |
| `router.push()` | Method | `frontend/src/app/checkout/page.jsx` (L212) |
| `router.replace()` | Method | `frontend/src/app/seller/page.jsx` (L31)<br>`frontend/src/app/account/page.jsx` (L23) |

#### React 19

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `useState()` | Hook | `frontend/src/app/checkout/page.jsx` (L34-L39, L41-L43, L46-L48, L50-L51, L55, L57-L59)<br>`frontend/src/components/seller/VouchersPanel.jsx` (L37-L45)<br>`frontend/src/app/seller/page.jsx` (L25-L28) |
| `useEffect()` | Hook | `frontend/src/app/checkout/page.jsx` (L70, L111)<br>`frontend/src/components/seller/VouchersPanel.jsx` (L59)<br>`frontend/src/app/seller/page.jsx` (L30, L44)<br>`frontend/src/app/account/page.jsx` (L21) |
| `useCallback()` | Hook | `frontend/src/app/checkout/page.jsx` (L61)<br>`frontend/src/components/seller/VouchersPanel.jsx` (L47)<br>`frontend/src/app/seller/page.jsx` (L34) |
| `useMemo()` | Hook | `frontend/src/app/checkout/page.jsx` (L102, L105, L129, L150) |
| `useRef()` | Hook | `frontend/src/app/checkout/page.jsx` (L54) |

#### Axios HTTP Client

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `client.get()` | Method | `frontend/src/app/checkout/page.jsx` (L63-L64, L75-L78)<br>`frontend/src/components/seller/VouchersPanel.jsx` (L49)<br>`frontend/src/app/seller/page.jsx` (L36) |
| `client.post()` | Method | `frontend/src/app/checkout/page.jsx` (L192, L257, L302)<br>`frontend/src/components/seller/VouchersPanel.jsx` (L75) |
| `response.data / response.status / response.headers` | Attribute | `frontend/src/app/checkout/page.jsx` (L210, L212, L215, L218)<br>`frontend/src/components/seller/VouchersPanel.jsx` (L84) |
| `client.patch()` | Method | `frontend/src/components/seller/VouchersPanel.jsx` (L95) |

---

<a id="feature-8"></a>
## Feature 8: Quy trình Trả hàng, Hoàn tiền & Khiếu nại A-to-Z Guarantee

- **Phạm vi mã nguồn:** `order-service` (`:4005` — Returns State Machine & A-to-Z) + `inventory-service` (gRPC `ReturnStock`) + `proto/inventory.proto` + Frontend `/orders/[id]`, `/seller`, `/account`
- **Chức năng chính:** Returns State Machine (`REQUESTED` → `APPROVED`/`REJECTED` → `SHIPPED_BACK` → `RECEIVED` → `REFUNDED`, nhánh tranh chấp `DISPUTED` → `REFUNDED`/`CLOSED_DENIED`), Hoàn kho qua gRPC `ReturnStock` và Hoàn tiền tự động `refundPayment`.

### 8.1. Danh sách Tech Stack sử dụng

| # | Tech Stack | Package / Phiên bản | Số lượng Attribute / Method sử dụng |
| :---: | :--- | :--- | :---: |
| 1 | **gRPC & Protocol Buffers (@grpc/grpc-js, @grpc/proto-loader)** | `@grpc/grpc-js ^1.12.5`, `@grpc/proto-loader ^0.7.13`, `proto3` | 10 |
| 2 | **Express.js** | `express ^4.21.2` | 9 |
| 3 | **PostgreSQL / NeonDB (pg)** | `pg ^8.13.1` (NeonDB Serverless PostgreSQL) | 4 |
| 4 | **Node.js & Web Platform Built-ins (crypto, fetch, EventSource, URL, Intl)** | Node.js 20+ & Browser Web APIs | 7 |
| 5 | **Express Middleware Libraries (cors, cookie-parser, dotenv)** | `cors ^2.8.5`, `cookie-parser ^1.4.7`, `dotenv ^16.4.7` | 1 |
| 6 | **Upstash Redis (ioredis & Redis Lua)** | `ioredis ^5.4.2` (Upstash Redis + Server-side Lua Scripts) | 7 |
| 7 | **React 19** | `react 19.3.0`, `react-dom 19.3.0` | 3 |
| 8 | **Axios HTTP Client** | `axios ^1.20.0` | 3 |
| 9 | **Next.js 16 (App Router, Middleware, Navigation)** | `next 16.4.3` | 1 |

### 8.2 & 8.3. Built-in Attributes, Methods & Tất cả vị trí xuất hiện

#### gRPC & Protocol Buffers (@grpc/grpc-js, @grpc/proto-loader)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `Protobuf service/rpc/message` | IDL Definition | `proto/inventory.proto` (L9-L15, L18, L23, L36, L43, L53, L58, L65, L73, L77, L82, L86, L91, L96, L103) |
| `protoLoader.loadSync()` | Method | `services/order-service/src/config/inventoryClient.js` (L17)<br>`services/inventory-service/src/grpc/server.js` (L20) |
| `grpc.loadPackageDefinition()` | Method | `services/order-service/src/config/inventoryClient.js` (L24)<br>`services/inventory-service/src/grpc/server.js` (L27) |
| `grpc.credentials.createInsecure()` | Method | `services/order-service/src/config/inventoryClient.js` (L26) |
| `new grpc.Server()` | Constructor | `services/inventory-service/src/grpc/server.js` (L44) |
| `server.addService()` | Method | `services/inventory-service/src/grpc/server.js` (L46) |
| `server.bindAsync()` | Method | `services/inventory-service/src/grpc/server.js` (L79) |
| `grpc.ServerCredentials.createInsecure()` | Method | `services/inventory-service/src/grpc/server.js` (L79) |
| `grpc.status` | Attribute | `services/inventory-service/src/grpc/server.js` (L32, L38) |
| `call.request` | Attribute | `services/inventory-service/src/grpc/server.js` (L35) |

#### Express.js

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `req.body` | Attribute | `services/order-service/src/controllers/return.controller.js` (L81-L85, L174, L210, L276-L277, L330-L331, L432-L433) |
| `req.params` | Attribute | `services/order-service/src/controllers/return.controller.js` (L171, L207, L273, L327, L429) |
| `req.query` | Attribute | `services/order-service/src/controllers/return.controller.js` (L252, L411) |
| `res.status()` | Method | `services/order-service/src/controllers/return.controller.js` (L65, L72, L96, L142, L145, L163, L172, L175, L199, L208, L212, L238, L265, L274, L279, L282, L316, L328, L398, L421, L430, L435, L438, L492) |
| `res.json()` | Method | `services/order-service/src/controllers/return.controller.js` (L65, L72, L96, L142, L145, L163, L172, L175, L199, L208, L212, L238, L265, L274, L279, L282, L316, L328, L398, L421, L430, L435, L438, L492) |
| `Router()` | Method | `services/order-service/src/routes/order.routes.js` (L37) |
| `router.get()` | Method | `services/order-service/src/routes/order.routes.js` (L55-L58, L64, L67-L68, L76, L82, L85, L88, L91) |
| `router.post()` | Method | `services/order-service/src/routes/order.routes.js` (L61-L63, L77, L81, L84, L87, L89, L92-L94) |
| `router.patch()` | Method | `services/order-service/src/routes/order.routes.js` (L69, L78, L83, L86) |

#### PostgreSQL / NeonDB (pg)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `client.query()` | Method | `services/order-service/src/controllers/return.controller.js` (L101, L122, L179, L187, L217, L228, L290, L301, L336, L351, L363, L372, L380, L445, L455, L463, L470)<br>`services/inventory-service/src/services/inventory.service.js` (L113, L127, L141, L147, L254, L277, L285, L343, L356, L373, L417, L433, L462, L620, L624, L687, L695, L703, L710) |
| `result.rows` | Attribute | `services/order-service/src/controllers/return.controller.js` (L106, L130, L163, L181, L193, L219, L232, L265, L295, L305, L341, L355, L364, L386, L421, L447, L456, L479)<br>`services/inventory-service/src/services/inventory.service.js` (L101, L103, L105, L137, L143, L154, L156, L174, L194, L212, L216, L226, L299, L328, L348, L369, L422, L443, L523, L543, L548, L566, L598, L622, L638, L640, L668, L714, L716) |
| `result.rowCount` | Attribute | `services/order-service/src/controllers/return.controller.js` (L105, L180, L218, L294, L340, L446)<br>`services/inventory-service/src/services/inventory.service.js` (L136, L142, L156, L212, L328, L347, L363, L421, L442, L559, L622, L691, L699) |
| `pool.query()` | Method | `services/order-service/src/scripts/init-db.js` (L7, L10, L53, L87, L110, L130, L147, L153, L208, L220) |

#### Node.js & Web Platform Built-ins (crypto, fetch, EventSource, URL, Intl)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `crypto.randomBytes()` | Method | `services/order-service/src/controllers/return.controller.js` (L33) |
| `new URL()` | Constructor | `services/order-service/src/controllers/return.controller.js` (L23) |
| `path.resolve() / path.dirname()` | Method | `services/order-service/src/config/inventoryClient.js` (L9, L11)<br>`services/inventory-service/src/grpc/server.js` (L14, L16) |
| `fileURLToPath()` | Method | `services/order-service/src/config/inventoryClient.js` (L9)<br>`services/inventory-service/src/grpc/server.js` (L14) |
| `process.env` | Attribute | `services/order-service/src/config/inventoryClient.js` (L13-L15)<br>`services/order-service/src/services/payment/index.js` (L7)<br>`services/order-service/src/routes/order.routes.js` (L43)<br>`services/inventory-service/src/grpc/server.js` (L18, L78)<br>`services/inventory-service/src/services/inventory.service.js` (L13) |
| `crypto.randomUUID()` | Method | `services/order-service/src/services/payment/index.js` (L51)<br>`services/inventory-service/src/services/inventory.service.js` (L220) |
| `process.exit()` | Method | `services/order-service/src/scripts/init-db.js` (L256, L259) |

#### Express Middleware Libraries (cors, cookie-parser, dotenv)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `dotenv.config()` | Method | `services/order-service/src/config/inventoryClient.js` (L7) |

#### Upstash Redis (ioredis & Redis Lua)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `redis.mget()` | Method | `services/inventory-service/src/services/inventory.service.js` (L71) |
| `redis.set()` | Method | `services/inventory-service/src/services/inventory.service.js` (L562) |
| `redis.del()` | Method | `services/inventory-service/src/services/inventory.service.js` (L397) |
| `redis.zadd()` | Method | `services/inventory-service/src/services/inventory.service.js` (L303) |
| `redis.zrem()` | Method | `services/inventory-service/src/services/inventory.service.js` (L398, L480) |
| `redis.pipeline()` | Method | `services/inventory-service/src/services/inventory.service.js` (L72, L102) |
| `pipeline.exec()` | Method | `services/inventory-service/src/services/inventory.service.js` (L80, L104) |

#### React 19

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `useState()` | Hook | `frontend/src/components/orders/ReturnSubOrderBox.jsx` (L34-L43)<br>`frontend/src/components/seller/SellerReturnsPanel.jsx` (L21-L27)<br>`frontend/src/components/account/AdminDisputesPanel.jsx` (L10-L15) |
| `useEffect()` | Hook | `frontend/src/components/seller/SellerReturnsPanel.jsx` (L41)<br>`frontend/src/components/account/AdminDisputesPanel.jsx` (L29) |
| `useCallback()` | Hook | `frontend/src/components/seller/SellerReturnsPanel.jsx` (L29)<br>`frontend/src/components/account/AdminDisputesPanel.jsx` (L17) |

#### Axios HTTP Client

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `client.post()` | Method | `frontend/src/components/orders/ReturnSubOrderBox.jsx` (L56, L93)<br>`frontend/src/components/seller/SellerReturnsPanel.jsx` (L71)<br>`frontend/src/components/account/AdminDisputesPanel.jsx` (L41) |
| `client.patch()` | Method | `frontend/src/components/orders/ReturnSubOrderBox.jsx` (L78)<br>`frontend/src/components/seller/SellerReturnsPanel.jsx` (L54) |
| `client.get()` | Method | `frontend/src/components/seller/SellerReturnsPanel.jsx` (L31)<br>`frontend/src/components/account/AdminDisputesPanel.jsx` (L19) |

#### Next.js 16 (App Router, Middleware, Navigation)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `Link (next/link)` | Component | `frontend/src/components/orders/OrderView.jsx` (L83, L85) |

---

<a id="feature-9"></a>
## Feature 9: Trung tâm Thông báo Thời gian thực (SSE) & Back-in-Stock Alert

- **Phạm vi mã nguồn:** `notification-service` (`:4007`) + Event Emitters (`order-service`, `inventory-service`, `review-service`) + Frontend `NotificationBell.jsx`, `/products/[spuId]`
- **Chức năng chính:** SSE Hub giữ kết nối dài hạn (`EventSource`), Nhận sự kiện kép (RabbitMQ Topic Exchange + HTTP Internal Fallback), Khử trùng lặp thông báo (`dedupe_key`), Theo dõi có hàng lại (Back-in-Stock Watchlist).

### 9.1. Danh sách Tech Stack sử dụng

| # | Tech Stack | Package / Phiên bản | Số lượng Attribute / Method sử dụng |
| :---: | :--- | :--- | :---: |
| 1 | **Express.js** | `express ^4.21.2` | 21 |
| 2 | **Express Middleware Libraries (cors, cookie-parser, dotenv)** | `cors ^2.8.5`, `cookie-parser ^1.4.7`, `dotenv ^16.4.7` | 2 |
| 3 | **Node.js & Web Platform Built-ins (crypto, fetch, EventSource, URL, Intl)** | Node.js 20+ & Browser Web APIs | 5 |
| 4 | **PostgreSQL / NeonDB (pg)** | `pg ^8.13.1` (NeonDB Serverless PostgreSQL) | 5 |
| 5 | **RabbitMQ / CloudAMQP (amqplib)** | `amqplib ^0.10.5` | 9 |
| 6 | **Authentication & Cryptography (jsonwebtoken, bcryptjs)** | `jsonwebtoken ^9.0.2`, `bcryptjs ^2.4.3` | 1 |
| 7 | **Next.js 16 (App Router, Middleware, Navigation)** | `next 16.4.3` | 4 |
| 8 | **React 19** | `react 19.3.0`, `react-dom 19.3.0` | 5 |
| 9 | **Axios HTTP Client** | `axios ^1.20.0` | 4 |

### 9.2 & 9.3. Built-in Attributes, Methods & Tất cả vị trí xuất hiện

#### Express.js

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `express()` | Method | `services/notification-service/src/index.js` (L12) |
| `express.json()` | Method | `services/notification-service/src/index.js` (L30) |
| `app.use()` | Method | `services/notification-service/src/index.js` (L18, L30, L33, L57, L59, L63) |
| `app.get()` | Method | `services/notification-service/src/index.js` (L39, L43) |
| `app.post()` | Method | `services/notification-service/src/index.js` (L54) |
| `app.listen()` | Method | `services/notification-service/src/index.js` (L68) |
| `res.status()` | Method | `services/notification-service/src/index.js` (L40, L45, L60, L65)<br>`services/notification-service/src/controllers/notification.controller.js` (L18, L31, L39, L42-L43, L53, L62, L76, L80, L90, L99, L102, L106)<br>`services/notification-service/src/middleware/auth.middleware.js` (L19, L26, L28) |
| `res.json()` | Method | `services/notification-service/src/index.js` (L40, L45, L60, L65)<br>`services/notification-service/src/controllers/notification.controller.js` (L18, L31, L39, L42-L43, L53, L62, L76, L80, L90, L99, L102, L106)<br>`services/notification-service/src/middleware/auth.middleware.js` (L19, L26, L28) |
| `req.body` | Attribute | `services/notification-service/src/controllers/notification.controller.js` (L70-L73, L101, L105) |
| `req.params` | Attribute | `services/notification-service/src/controllers/notification.controller.js` (L39, L41, L89) |
| `req.query` | Attribute | `services/notification-service/src/controllers/notification.controller.js` (L29)<br>`services/notification-service/src/middleware/auth.middleware.js` (L12) |
| `req.get()` | Method | `services/notification-service/src/controllers/notification.controller.js` (L98) |
| `req.headers` | Attribute | `services/notification-service/src/middleware/auth.middleware.js` (L9) |
| `Router()` | Method | `services/notification-service/src/routes/notification.routes.js` (L13) |
| `router.get()` | Method | `services/notification-service/src/routes/notification.routes.js` (L15-L16, L20) |
| `router.post()` | Method | `services/notification-service/src/routes/notification.routes.js` (L17, L21) |
| `router.patch()` | Method | `services/notification-service/src/routes/notification.routes.js` (L18) |
| `router.delete()` | Method | `services/notification-service/src/routes/notification.routes.js` (L22) |
| `req.on()` | Method | `services/notification-service/src/services/sse.hub.js` (L28) |
| `res.setHeader()` | Method | `services/notification-service/src/services/sse.hub.js` (L9-L12) |
| `res.write()` | Method | `services/notification-service/src/services/sse.hub.js` (L18, L22, L46) |

#### Express Middleware Libraries (cors, cookie-parser, dotenv)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `cors()` | Method | `services/notification-service/src/index.js` (L19) |
| `dotenv.config()` | Method | `services/notification-service/src/index.js` (L10)<br>`services/notification-service/src/config/db.js` (L4)<br>`services/notification-service/src/config/rabbitmq.js` (L4)<br>`services/notification-service/src/middleware/auth.middleware.js` (L4) |

#### Node.js & Web Platform Built-ins (crypto, fetch, EventSource, URL, Intl)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `process.env` | Attribute | `services/notification-service/src/index.js` (L13-L14, L32)<br>`services/notification-service/src/config/db.js` (L8, L10, L17-L21)<br>`services/notification-service/src/config/rabbitmq.js` (L6)<br>`services/notification-service/src/controllers/notification.controller.js` (L13)<br>`services/notification-service/src/middleware/auth.middleware.js` (L6)<br>`frontend/src/lib/servicesApi.js` (L3-L6) |
| `process.exit()` | Method | `services/notification-service/src/scripts/init-db.js` (L46, L49) |
| `new EventSource()` | Constructor | `frontend/src/components/notifications/NotificationBell.jsx` (L39) |
| `EventSource.addEventListener()` | Method | `frontend/src/components/notifications/NotificationBell.jsx` (L41) |
| `EventSource.close()` | Method | `frontend/src/components/notifications/NotificationBell.jsx` (L53) |

#### PostgreSQL / NeonDB (pg)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `new Pool()` | Constructor | `services/notification-service/src/config/db.js` (L25) |
| `pool.query()` | Method | `services/notification-service/src/config/db.js` (L33, L42)<br>`services/notification-service/src/scripts/init-db.js` (L7, L9, L28) |
| `pool.on()` | Method | `services/notification-service/src/config/db.js` (L27) |
| `result.rows` | Attribute | `services/notification-service/src/config/db.js` (L43)<br>`services/notification-service/src/services/notification.service.js` (L22, L240, L275, L297, L309) |
| `result.rowCount` | Attribute | `services/notification-service/src/services/notification.service.js` (L21, L283, L288, L314) |

#### RabbitMQ / CloudAMQP (amqplib)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `amqplib.connect()` | Method | `services/notification-service/src/config/rabbitmq.js` (L23) |
| `connection.createChannel()` | Method | `services/notification-service/src/config/rabbitmq.js` (L31) |
| `connection.on() / channel.on()` | Method | `services/notification-service/src/config/rabbitmq.js` (L24-L25, L32) |
| `channel.assertExchange()` | Method | `services/notification-service/src/messaging/notification.messaging.js` (L7)<br>`services/order-service/src/messaging/order.messaging.js` (L12)<br>`services/inventory-service/src/messaging/inventory.messaging.js` (L16-L18)<br>`services/review-service/src/messaging/review.messaging.js` (L10) |
| `channel.assertQueue()` | Method | `services/notification-service/src/messaging/notification.messaging.js` (L8)<br>`services/order-service/src/messaging/order.messaging.js` (L14)<br>`services/inventory-service/src/messaging/inventory.messaging.js` (L20, L29)<br>`services/review-service/src/messaging/review.messaging.js` (L11) |
| `channel.bindQueue()` | Method | `services/notification-service/src/messaging/notification.messaging.js` (L9)<br>`services/order-service/src/messaging/order.messaging.js` (L15)<br>`services/inventory-service/src/messaging/inventory.messaging.js` (L27, L30)<br>`services/review-service/src/messaging/review.messaging.js` (L12) |
| `channel.consume()` | Method | `services/notification-service/src/messaging/notification.messaging.js` (L11)<br>`services/order-service/src/messaging/order.messaging.js` (L17)<br>`services/inventory-service/src/messaging/inventory.messaging.js` (L32)<br>`services/review-service/src/messaging/review.messaging.js` (L14) |
| `channel.ack()` | Method | `services/notification-service/src/messaging/notification.messaging.js` (L17)<br>`services/order-service/src/messaging/order.messaging.js` (L24)<br>`services/inventory-service/src/messaging/inventory.messaging.js` (L40)<br>`services/review-service/src/messaging/review.messaging.js` (L35) |
| `channel.nack()` | Method | `services/notification-service/src/messaging/notification.messaging.js` (L20)<br>`services/order-service/src/messaging/order.messaging.js` (L28)<br>`services/inventory-service/src/messaging/inventory.messaging.js` (L44)<br>`services/review-service/src/messaging/review.messaging.js` (L40) |

#### Authentication & Cryptography (jsonwebtoken, bcryptjs)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `jwt.verify()` | Method | `services/notification-service/src/middleware/auth.middleware.js` (L22) |

#### Next.js 16 (App Router, Middleware, Navigation)

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `useRouter()` | Hook | `frontend/src/components/notifications/NotificationBell.jsx` (L15) |
| `router.push()` | Method | `frontend/src/components/notifications/NotificationBell.jsx` (L74) |
| `Link (next/link)` | Component | `frontend/src/app/products/[spuId]/page.jsx` (L99) |
| `useParams()` | Hook | `frontend/src/app/products/[spuId]/page.jsx` (L16) |

#### React 19

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `useState()` | Hook | `frontend/src/components/notifications/NotificationBell.jsx` (L18-L21)<br>`frontend/src/app/products/[spuId]/page.jsx` (L18-L22) |
| `useEffect()` | Hook | `frontend/src/components/notifications/NotificationBell.jsx` (L34, L56)<br>`frontend/src/app/products/[spuId]/page.jsx` (L24, L50) |
| `useCallback()` | Hook | `frontend/src/components/notifications/NotificationBell.jsx` (L24)<br>`frontend/src/app/products/[spuId]/page.jsx` (L39) |
| `useRef()` | Hook | `frontend/src/components/notifications/NotificationBell.jsx` (L22) |
| `Suspense` | Component | `frontend/src/app/products/[spuId]/page.jsx` (L139) |

#### Axios HTTP Client

| Built-in Attribute / Method | Loại | Vị trí xuất hiện (`file` : dòng) |
| :--- | :---: | :--- |
| `client.get()` | Method | `frontend/src/components/notifications/NotificationBell.jsx` (L26)<br>`frontend/src/app/products/[spuId]/page.jsx` (L42) |
| `client.post()` | Method | `frontend/src/components/notifications/NotificationBell.jsx` (L80)<br>`frontend/src/app/products/[spuId]/page.jsx` (L66) |
| `client.patch()` | Method | `frontend/src/components/notifications/NotificationBell.jsx` (L72) |
| `client.delete()` | Method | `frontend/src/app/products/[spuId]/page.jsx` (L59) |
