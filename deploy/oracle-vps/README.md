# Triển khai Game Quán Nhậu trên Oracle Cloud Always Free VPS (24/7, 0đ)

Stack chạy trên 1 VM Ubuntu duy nhất: **Bun + SQLite (`data/app.db`) + Blob trên đĩa (`data/blobs/`) + systemd + Caddy (tự cấp HTTPS)**.

## Bước 1 — Push code lên GitHub

Từ máy tính của bạn (trong thư mục dự án):

```bash
git remote add origin https://github.com/<tai-khoan>/<repo>.git
git push -u origin main
```

## Bước 2 — Tạo VM Oracle Cloud Always Free

1. Đăng ký/đăng nhập [Oracle Cloud](https://cloud.oracle.com) (xác minh thẻ Visa/Mastercard, gói Always Free không trừ tiền).
2. Vào **Compute → Instances → Create instance**:
   - **Image**: Ubuntu 22.04 hoặc 24.04 (Minimal hoặc Standard).
   - **Shape**: `VM.Standard.A1.Flex` (Ampere ARM — miễn phí trọn đời tối đa **4 OCPU / 24 GB RAM / 200 GB**; nếu hết slot 4 OCPU có thể chọn 2 OCPU / 12 GB RAM).
   - **Networking**: bật **Assign a public IPv4 address**.
   - **SSH key**: tải private key (`.key`) về máy.
3. Mở port **80** và **443** trên Cloud Firewall:
   - Vào **Instance → Subnet → Default Security List → Add Ingress Rules**:
     - Source CIDR: `0.0.0.0/0`, IP Protocol: `TCP`, Destination Port Range: `80`
     - Source CIDR: `0.0.0.0/0`, IP Protocol: `TCP`, Destination Port Range: `443`
   *(Lưu ý: Ubuntu trên Oracle còn chặn sẵn ở `iptables` trong máy — script `install-ubuntu.sh` đã tự mở giúp.)*

## Bước 3 — Lấy tên miền miễn phí (DuckDNS)

1. Vào [duckdns.org](https://www.duckdns.org), đăng nhập và tạo subdomain miễn phí (vd: `quannhau.duckdns.org`).
2. Dán **Public IPv4** của VM Oracle vào ô IP → bấm **Update IP**.
*(Nếu có tên miền riêng, tạo bản ghi `A` trỏ về Public IPv4 của VM.)*

## Bước 4 — SSH vào VM và cài đặt 1 lệnh

```bash
chmod 600 ~/Downloads/ssh-key-*.key
ssh -i ~/Downloads/ssh-key-*.key ubuntu@<PUBLIC_IP_CUA_VM>
```

Trên VM, tải & chạy script cài đặt:

```bash
curl -fsSL https://raw.githubusercontent.com/<tai-khoan>/<repo>/main/deploy/oracle-vps/install-ubuntu.sh -o install-ubuntu.sh
bash install-ubuntu.sh --repo https://github.com/<tai-khoan>/<repo>.git --domain <quannhau.duckdns.org>
```

*(Hoặc `git clone` repo trước rồi chạy `bash deploy/oracle-vps/install-ubuntu.sh`.)*

Script sẽ tự động:
- Cài `git`, `curl`, `unzip`, `cron`, `caddy` và `bun` (`/usr/local/bin/bun`).
- Mở port `80` & `443` trong `iptables` (và `ufw` nếu đang bật).
- Build app tại `/opt/game-quan-nhau` và tạo `.env` production.
- Cài & khởi chạy `systemd` service `game-quan-nhau` (tự restart khi crash/reboot).
- Cấu hình Caddy HTTPS tự động (giữ `Referrer-Policy: strict-origin-when-cross-origin` để YouTube nhúng phát bình thường).
- Đặt cron backup SQLite + ảnh VIP mỗi ngày lúc **03:30** (giữ 7 ngày tại `/opt/game-quan-nhau/backups/`).

## Bước 5 — Cấp quyền Admin an toàn

Trong chế độ `NODE_ENV=production`, tài khoản seed mặc định `admin_quannhau` đã **tự động bị khoá và hạ quyền**.

1. Mở `https://<domain>` và đăng ký tài khoản của chính bạn.
2. Trên VM, điền username vào `/opt/game-quan-nhau/.env`:
   ```bash
   nano /opt/game-quan-nhau/.env
   # Đặt: ADMIN_USERNAME=ten_tai_khoan_cua_ban
   ```
3. Khởi động lại service:
   ```bash
   sudo systemctl restart game-quan-nhau
   ```

## Bước 6 — Lệnh vận hành hàng ngày

```bash
# Xem trạng thái & log game
sudo systemctl status game-quan-nhau
sudo journalctl -u game-quan-nhau -f

# Xem trạng thái & log HTTPS (Caddy)
sudo systemctl status caddy
sudo journalctl -u caddy -n 50 --no-pager

# Sao lưu thủ công ngay
bash /opt/game-quan-nhau/deploy/oracle-vps/backup-sqlite.sh

# Cập nhật phiên bản mới từ GitHub (tự backup trước khi pull/build/restart)
bash /opt/game-quan-nhau/deploy/oracle-vps/update.sh
```
