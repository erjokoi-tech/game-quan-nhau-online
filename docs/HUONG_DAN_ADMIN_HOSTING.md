# Hướng dẫn Admin & Hosting — Game Quán Nhậu (DEMO)

## Trạng thái thật của bản demo
- Chạy nguyên trạng trên **Muse web-artifact runtime**: server actions
  (`server/src/actions.ts`), SQLite qua Drizzle (`server/src/schema.ts`,
  `drizzle/*.sql`), blob storage cho ảnh VIP/thumbnail nhạc.
- `@hatch/space-sdk` không có trên npm; `package.json` còn dependency
  `file:/opt/hatch/...` và `file:/home/hatch/...`. Vì vậy bản ZIP là
  **source demo đầy đủ để đọc/port**, không phải gói `bun install && run`
  độc lập ngay. Không kèm `app.db`, tài khoản test, mật khẩu hay token.
- Chưa chứng minh 10.000 concurrent; giới hạn tài khoản/online cấu hình
  được trong Admin (mặc định 10.000) chỉ là trần cấu hình, không phải
  kết quả load test. `deploy/load-test.js` là mẫu để tự đo.
- Không thanh toán tiền thật; vé số mô phỏng; email khôi phục chưa gửi thật.

## Chạy trong Muse (cách demo hiện tại)
1. Mở Space `game-quan-nhau`. Người chơi đăng ký 21+, tạo nhân vật.
2. Admin đầu tiên: tài khoản được thăng quyền trong dữ liệu của Space
   (role `admin` phía server; client không tự khai được). Trong Admin có:
   tổng quan, người dùng (khóa/VIP/thăng-hạ admin/xóa), thông báo đăng ký,
   nạp tiền trong game, vé số mô phỏng + quay trực tiếp, nhạc toàn game,
   cài đặt đăng ký/bảo trì/giới hạn, nhật ký thao tác.
3. Quên mật khẩu: người chơi dùng mã khôi phục; Admin cấp mã đặt lại
   dùng một lần (24 giờ) trong bảng Admin và chuyển tay cho người dùng.

## Port ra host độc lập (VPS/Docker)
Lớp cần thay thế, giữ nguyên logic game/catalog/UI:
1. **Runtime actions** → HTTP API (vd Bun/Hono/Express): mỗi action trong
   `server/src/actions.ts` thành một endpoint POST JSON, giữ nguyên
   kiểm tra session/role và tính giá phía server.
2. **DB** → SQLite file (demo nhỏ) hoặc PostgreSQL (nhiều người): schema
   đã dùng kiểu chuẩn; chạy migration trong `drizzle/` theo thứ tự.
3. **Blob** → thư mục đĩa hoặc S3-compatible cho ảnh VIP/thumbnail.
4. **Client** → build tĩnh (`client/build.mjs`) phục vụ sau reverse proxy;
   đổi client RPC (`client/src/api.ts`) trỏ tới API của bạn.
5. Dependency công khai: react, react-dom, three, lucide-react,
   @tanstack/react-query, drizzle-orm, zod, tailwindcss (xem package.json;
   thay các `file:` bằng bản npm tương ứng).

### Biến môi trường (xem `.env.example`)
`PORT`, `DATABASE_URL`, `SESSION_SECRET` (chuỗi ngẫu nhiên dài, không
commit), `ADMIN_USERNAME/ADMIN_EMAIL` (tạo admin đầu tiên khi seed),
`MAX_ACCOUNTS`, `MAX_CONCURRENT`.

### Tạo Admin đầu tiên an toàn
Đăng ký tài khoản thường bằng email của bạn, rồi thăng role trực tiếp
trong DB (`UPDATE accounts SET role='admin' WHERE username='...';`),
đăng nhập lại và đổi mật khẩu. Không hard-code mật khẩu admin trong code.

### Domain / HTTPS / reverse proxy
`deploy/Caddyfile` + `deploy/docker-compose.yml` là mẫu: Caddy tự cấp
HTTPS Let's Encrypt, proxy về app container. Trỏ DNS A/AAAA về VPS,
mở cổng 80/443, đặt `SESSION_SECRET` qua biến môi trường của host.

### Host miễn phí/rẻ — lưu ý
Free tier thường ngủ khi idle, đĩa tạm (mất SQLite), giới hạn CPU/RAM và
kết nối đồng thời thấp: chỉ hợp demo vài chục người. Muốn cộng đồng thật:
VPS 2–4 GB RAM + PostgreSQL + Redis cho session/rate-limit + object
storage/CDN cho ảnh, tách worker quay vé số mô phỏng theo lịch.

## Vận hành
- **Backup**: sao lưu DB + blob hằng ngày (SQLite: `.backup` hoặc snapshot
  khi dừng ghi), giữ ít nhất 7 bản, thử khôi phục định kỳ.
- **Cập nhật**: backup → deploy bản mới → chạy migration mới → kiểm tra
  đăng nhập/vào quán/Admin → theo dõi log lỗi 30 phút đầu.
- **Log/monitoring**: log API (không log mật khẩu/token/mã khôi phục),
  health endpoint, cảnh báo đĩa đầy/DB lock/5xx tăng.
- **Bảo mật**: HTTPS bắt buộc, mật khẩu hash + salt (đã có), rate-limit
  auth (đã có), không commit `.env`/DB, Admin 2 lớp bảo vệ tài khoản,
  kiểm tra quyền phía server cho mọi action admin/tiền/VIP.
- **Scale**: polling bàn xã hội/nhạc hiện tại hợp demo; đông người cần
  WebSocket, cache, hàng đợi ghi và load test thật trước khi hứa số lượng.
