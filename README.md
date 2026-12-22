# Game Quán Nhậu — BẢN DEMO

Game quản lý quán nhậu vỉa hè Việt Nam (21+): chủ quán đi chợ, lên menu,
phục vụ ca tối 3D, 33 concept quán là 33 thế giới 3D riêng (hẻm cóc, ngã
tư, bè nổi, Hội An, sân vườn, rooftop, ốc biển, biệt thự, chợ đêm, ga
tàu, cảng cá, đảo nhỏ, Đà Lạt, bậc thang, nhà sàn, sân vận động, hầm
rượu, hang đá, thác nước…), đổi nhà ngay không chờ, nâng
cấp/vật liệu, lãi lỗ–hoà vốn,
chủ nhà/tuân thủ; vai khách nhậu gọi món, gọi bạn, karaoke, phòng VIP,
việc làm phải di chuyển gặp NPC; bàn xã hội 8 ghế, nhạc YouTube, vé số
**mô phỏng** bằng tiền trong game.

> ⚠️ Đây là bản DEMO test local. Chưa chứng minh 10.000 người online cùng
> lúc, chưa có thanh toán tiền thật, vé số là mô phỏng, email khôi phục
> mật khẩu chưa gửi thật (dùng mã khôi phục/mã Admin cấp).

## Tài liệu

- Người chơi: [`docs/HUONG_DAN_NGUOI_CHOI.md`](docs/HUONG_DAN_NGUOI_CHOI.md)
- Admin / hosting: [`docs/HUONG_DAN_ADMIN_HOSTING.md`](docs/HUONG_DAN_ADMIN_HOSTING.md)
- Thay đổi & giới hạn demo: [`CHANGELOG.md`](CHANGELOG.md)

## Cấu trúc

```
client/src/   React + Three.js (giao diện, cảnh 3D, các vai chơi)
server/src/   Server actions (auth, lưu game, chợ, vận hành, admin, vé số mô phỏng)
drizzle/      Migration SQLite (schema tài khoản/lưu game/bàn xã hội/nhạc/vé số)
deploy/       Caddyfile, docker-compose mẫu, load-test mẫu
docs/         Hướng dẫn người chơi + admin/hosting
scripts/      Script đóng gói demo
```

## Chạy thử

### 1. Chạy trực tiếp trên localhost (Bun + SQLite độc lập)

Bản này đã kèm lớp tương thích cục bộ `@hatch/space-sdk` tại `packages/space-sdk/`
và HTTP/SQLite server tại `server/local-server.ts` để chạy trực tiếp ngoài Muse:

```bash
bun install
bun run dev
```

Mở trình duyệt tại `http://localhost:8080`.

Lệnh khác:
- `bun run typecheck` — kiểm tra TypeScript (client + server)
- `bun run build` — build bundle client (`client/dist/`) & server (`server/dist/`)
- `bun run start` — chạy server (khi đã build trước)

### 2. Triển khai online 24/7 miễn phí — Render.com Free (không cần thẻ ngân hàng)

Repo đã kèm sẵn `Dockerfile` và `render.yaml` (vùng **Singapore**, gói **Free**).
Trên [dashboard.render.com](https://dashboard.render.com) → **New + → Blueprint** → chọn repo GitHub này → **Apply**.
*(Tuỳ chọn để giữ dữ liệu vĩnh viễn qua các lần free tier ngủ/redeploy: tạo DB miễn phí tại Turso rồi thêm biến môi trường `TURSO_DATABASE_URL` và `TURSO_AUTH_TOKEN` trong Render Dashboard.)*

### 3. Triển khai online 24/7 miễn phí — Oracle Cloud Always Free VPS

Xem hướng dẫn đầy đủ và script cài 1 lệnh (Ubuntu ARM + Bun + SQLite + systemd + Caddy HTTPS + DuckDNS + backup hàng ngày) tại:
[`deploy/oracle-vps/README.md`](deploy/oracle-vps/README.md).

### 3. Chạy trong Muse / đóng gói

Trong môi trường Muse: mở Space `game-quan-nhau`, đăng ký tài khoản 21+,
tạo nhân vật và chơi. Đóng gói lại: `bash scripts/package-demo.sh`.
Xem thêm `docs/HUONG_DAN_ADMIN_HOSTING.md` nếu muốn port lên PostgreSQL/Redis trên VPS.
