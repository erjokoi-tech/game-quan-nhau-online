# Game Quán Nhậu — Kế hoạch hosting (sau test local)

> Trạng thái hiện tại: **test local/private**. Chưa deploy công khai, chưa tạo
> tài khoản hosting. Tài liệu này là nền tảng để dành; chỉ triển khai khi
> người dùng duyệt sau khi test local xong.

## Kiến trúc mục tiêu: 10.000 người online đồng thời

- **Gameplay chạy phía client** (3D, ca phục vụ, chế độ khách): mỗi người
  chơi tự mô phỏng trên máy của họ. Server không chạy vòng lặp game.
- **Server chỉ lo**: auth, phiên đăng nhập, save tiến trình, ảnh VIP,
  số liệu cộng đồng/bảng xếp hạng sau này. API stateless, scale ngang được.
- **Giới hạn đồng thời**: tối đa 10.000 phiên active (heartbeat 60 giây,
  cửa sổ active 90 giây). Vượt giới hạn: người mới nhận thông báo hàng chờ
  lịch sự thay vì lỗi. Đăng ký tối đa 10.000 tài khoản, đầy thì vào
  danh sách chờ. Cả hai giới hạn cấu hình được.
- **Autosave gom theo đợt**: client chờ 4 giây yên tĩnh mới ghi, lưu ngay
  khi ẩn tab/rời trang. Không ghi mỗi cú bấm.
- **Save có phiên bản** (`version` + envelope `{v, savedAt, state}`),
  server kiểm tra hình dạng dữ liệu và chống nhảy XP/tiền/ngày bất thường.
- **Tài sản tĩnh/3D qua CDN**: ảnh WebP đã nén (~650KB tổng), bundle JS
  cache dài hạn theo hash.

## Đường test miễn phí (ưu tiên trước khi trả phí)

### Phương án A — Oracle Cloud Always Free VM + Cloudflare (khuyến nghị)

1. Tạo VM Always Free (Ampere A1, Ubuntu) — cần tài khoản Oracle của
   người dùng, bước này **chưa làm** và cần người dùng tự đăng ký/duyệt.
2. Cài Docker + Docker Compose, dùng `deploy/docker-compose.yml`
   (API + PostgreSQL + Redis + Caddy reverse proxy/TLS tự động).
3. Cloudflare quản lý DNS + CDN cho tài sản tĩnh, bật proxy cho tên miền,
   cache rule cho `/assets/*`.
4. Biến môi trường theo `deploy/.env.example` (không commit `.env` thật).

### Phương án B — Cloudflare Pages/Workers + Supabase (Postgres)

1. Client tĩnh lên Cloudflare Pages.
2. API actions chuyển thành Workers (stateless), Postgres của Supabase,
   Redis dùng Upstash (phiên + rate limit), ảnh VIP lên R2/object storage.
3. Phù hợp test nhỏ; quota free của Workers/Supabase sẽ chạm trần sớm hơn
   VM khi tải tăng.

## Cấu hình môi trường

| Biến | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `MAX_ACCOUNTS` | `10000` | Số tài khoản đăng ký tối đa |
| `MAX_CONCURRENT` | `10000` | Số phiên online đồng thời tối đa |
| `SESSION_TTL_DAYS` | `30` | Thời hạn phiên đăng nhập |
| `DATABASE_URL` | — | PostgreSQL connection string (qua PgBouncer/pool) |
| `REDIS_URL` | — | Redis cho phiên + rate limit |
| `OBJECT_STORAGE_*` | — | Bucket ảnh VIP + CDN URL |
| `PORT` | `8080` | Cổng API sau reverse proxy |

Trong bản artifact hiện tại, `max_accounts`/`max_concurrent` ghi đè được
qua bảng `app_config`; khi tách API độc lập, đọc từ biến môi trường trên.

## Dữ liệu: SQLite (local) → PostgreSQL (hosting)

- Schema hiện tại chỉ dùng kiểu chuẩn (integer/text/timestamp), khóa và
  index rõ ràng: `accounts(username unique, email index)`,
  `sessions(account_id, last_seen_at)`, `saves(account_id PK, version)`,
  `vip_photos(account_id, slot unique)`, `waitlist(email unique)`,
  `auth_attempts`, `app_config`.
- Migration bằng Drizzle SQL trong `drizzle/`; khi lên Postgres giữ nguyên
  cấu trúc bảng, đổi dialect và chạy migration trên database trống, sau đó
  import dữ liệu nếu cần mang theo tài khoản test.
- **Connection pooling**: PgBouncer transaction mode, pool API nhỏ
  (10–20 kết nối/instance), tránh mở kết nối theo request.
- **Backup**: `pg_dump` hằng ngày + giữ 7 bản, kiểm tra restore định kỳ
  trên database tạm. Ảnh VIP backup theo bucket versioning/lifecycle.
- **Redis**: phiên đăng nhập (TTL), rate limit auth, đếm active sessions
  (sorted set theo heartbeat), hàng chờ admission.

## Reverse proxy / TLS

- Caddy (trong compose) tự cấp chứng chỉ Let's Encrypt, ép HTTPS,
  nén gzip/zstd, header bảo mật cơ bản, giới hạn body size cho upload ảnh.
- Cloudflare phía trước: DNS + CDN tĩnh; API không cache, chỉ proxy.

## Load test theo giai đoạn

Kịch bản k6 ở `deploy/load-test.js` (login burst, heartbeat, autosave):

| Giai đoạn | Phiên đồng thời | Mục tiêu |
| --- | --- | --- |
| 1 | 100 | p95 API < 300ms, lỗi 0% |
| 2 | 500 | p95 < 400ms, autosave ổn định |
| 3 | 1.000 | p95 < 500ms, DB write < 50% CPU |
| 4 | 5.000 | p95 < 800ms, hàng chờ hoạt động đúng |
| 5 | 10.000 | admission cap đúng 10.000, người thứ 10.001 vào hàng chờ |

Ước lượng tải autosave: 10.000 người, mỗi người ghi tối đa ~1 lần/30 giây
khi chơi tích cực → ~330 write/giây đỉnh, Postgres một node xử lý được nếu
save gọn (< 50KB) và có index. Heartbeat 10.000/60 giây ≈ 167 req/giây,
đi qua Redis là nhẹ.

## Giới hạn free tier & điểm nâng cấp

- Free tier **chỉ để test theo giai đoạn**, không cam kết giữ 10.000
  người đồng thời bền vững: VM free có thể bị thu hồi khi idle, băng
  thông/CPU chia sẻ, quota Workers/Supabase chạm trần theo request/DB size.
- Nâng cấp khi: active đồng thời thường xuyên > 1.000, p95 API > 800ms,
  DB CPU > 70% kéo dài, hoặc ảnh VIP vượt quota storage.
- Thứ tự nâng cấp: tăng VM → tách Postgres managed → thêm API instance
  sau load balancer → Redis managed → CDN trả phí nếu cần.

## Việc còn lại trước khi deploy thật

1. Người dùng test local và duyệt gameplay.
2. Người dùng tự tạo tài khoản hosting (Oracle/Cloudflare/Supabase) —
   không tạo hộ, không dùng thông tin đăng nhập của người dùng.
3. Tách API actions thành dịch vụ độc lập (cùng contract), nối
   Postgres/Redis/object storage theo tài liệu này.
4. Chạy load test giai đoạn 100 → 1.000 trên free tier trước khi mời
   cộng đồng đông.
