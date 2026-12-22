#!/usr/bin/env bash
# Cài đặt 1 lệnh cho Ubuntu 22.04/24.04 (ARM64 Ampere A1 hoặc x86_64) trên Oracle Cloud Always Free.
# Cách dùng:
#   bash install-ubuntu.sh --repo https://github.com/USER/REPO.git --domain quannhau.duckdns.org
# Hoặc chạy không tham số để nhập trực tiếp.
set -euo pipefail

APP_DIR="/opt/game-quan-nhau"
SERVICE_USER="${SUDO_USER:-$USER}"
REPO_URL="${REPO_URL:-}"
DOMAIN="${DOMAIN:-}"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --repo) REPO_URL="${2:-}"; shift 2 ;;
    --domain) DOMAIN="${2:-}"; shift 2 ;;
    --user) SERVICE_USER="${2:-}"; shift 2 ;;
    *) echo "Unknown arg: $1"; exit 1 ;;
  esac
done

if [[ -z "$REPO_URL" ]]; then
  read -r -p "GitHub repo URL (vd https://github.com/ban/game-quan-nhau.git): " REPO_URL
fi
if [[ -z "$DOMAIN" ]]; then
  read -r -p "Domain / DuckDNS subdomain (vd quannhau.duckdns.org): " DOMAIN
fi
if [[ -z "$REPO_URL" || -z "$DOMAIN" ]]; then
  echo "Cần đủ --repo và --domain."
  exit 1
fi

echo "==> [1/7] Cài gói hệ thống (git, curl, unzip, cron, caddy)..."
sudo apt-get update -y
sudo apt-get install -y git curl unzip cron debian-keyring debian-archive-keyring apt-transport-https

if ! command -v caddy >/dev/null 2>&1; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
  sudo apt-get update -y
  sudo apt-get install -y caddy
fi

echo "==> [2/7] Cài Bun (nếu chưa có)..."
if ! command -v bun >/dev/null 2>&1 && [[ ! -x "$HOME/.bun/bin/bun" ]]; then
  curl -fsSL https://bun.sh/install | bash
fi
BUN_SRC="$(command -v bun || echo "$HOME/.bun/bin/bun")"
if [[ ! -x /usr/local/bin/bun ]]; then
  sudo ln -sf "$BUN_SRC" /usr/local/bin/bun
fi
echo "Bun: $(/usr/local/bin/bun --version)"

echo "==> [3/7] Mở firewall OS cổng 80 & 443 (Oracle Ubuntu mặc định chặn iptables)..."
if command -v iptables >/dev/null 2>&1; then
  for port in 80 443; do
    if ! sudo iptables -C INPUT -p tcp --dport "$port" -j ACCEPT 2>/dev/null; then
      REJECT_LINE="$(sudo iptables -L INPUT --line-numbers -n | awk '/REJECT|DROP/ {print $1; exit}')"
      if [[ -n "$REJECT_LINE" ]]; then
        sudo iptables -I INPUT "$REJECT_LINE" -p tcp --dport "$port" -m state --state NEW -j ACCEPT
      else
        sudo iptables -A INPUT -p tcp --dport "$port" -m state --state NEW -j ACCEPT
      fi
    fi
  done
  if command -v netfilter-persistent >/dev/null 2>&1; then
    sudo netfilter-persistent save || true
  elif [[ -d /etc/iptables ]]; then
    sudo sh -c 'iptables-save > /etc/iptables/rules.v4' || true
  fi
fi
if command -v ufw >/dev/null 2>&1 && sudo ufw status | grep -q "Status: active"; then
  sudo ufw allow 80/tcp
  sudo ufw allow 443/tcp
fi

echo "==> [4/7] Tải code & build tại $APP_DIR..."
sudo mkdir -p "$APP_DIR"
sudo chown -R "$SERVICE_USER:$SERVICE_USER" "$APP_DIR"
if [[ -d "$APP_DIR/.git" ]]; then
  git -C "$APP_DIR" pull --ff-only
else
  git clone "$REPO_URL" "$APP_DIR"
fi

cd "$APP_DIR"
/usr/local/bin/bun install
/usr/local/bin/bun run build
mkdir -p "$APP_DIR/data/blobs" "$APP_DIR/backups"

if [[ ! -f "$APP_DIR/.env" ]]; then
  cat > "$APP_DIR/.env" <<EOF
NODE_ENV=production
HOST=127.0.0.1
PORT=8080
DATABASE_PATH=$APP_DIR/data/app.db
BLOB_DIR=$APP_DIR/data/blobs
ADMIN_USERNAME=
MAX_ACCOUNTS=10000
MAX_CONCURRENT=10000
EOF
  chmod 600 "$APP_DIR/.env"
  echo "Đã tạo $APP_DIR/.env"
fi

echo "==> [5/7] Cấu hình systemd service..."
sed "s|SERVICE_USER|$SERVICE_USER|g" "$APP_DIR/deploy/oracle-vps/game-quan-nhau.service" \
  | sudo tee /etc/systemd/system/game-quan-nhau.service >/dev/null
sudo systemctl daemon-reload
sudo systemctl enable --now game-quan-nhau

echo "==> [6/7] Cấu hình Caddy HTTPS cho $DOMAIN..."
sed "s|DOMAIN_PLACEHOLDER|$DOMAIN|g" "$APP_DIR/deploy/oracle-vps/Caddyfile.template" \
  | sudo tee /etc/caddy/Caddyfile >/dev/null
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl enable --now caddy
sudo systemctl reload caddy

echo "==> [7/7] Cài cron backup SQLite hàng ngày (03:30)..."
chmod +x "$APP_DIR/deploy/oracle-vps/backup-sqlite.sh" "$APP_DIR/deploy/oracle-vps/update.sh"
CRON_LINE="30 3 * * * APP_DIR=$APP_DIR /bin/bash $APP_DIR/deploy/oracle-vps/backup-sqlite.sh >> $APP_DIR/backups/cron.log 2>&1"
(crontab -l 2>/dev/null | grep -v "backup-sqlite.sh"; echo "$CRON_LINE") | crontab -

sleep 2
echo "==> Kiểm tra health nội bộ:"
curl -fsS http://127.0.0.1:8080/health || true
echo ""
echo "=============================================================="
echo "HOÀN TẤT! Truy cập: https://$DOMAIN"
echo ""
echo "Tài khoản seed 'admin_quannhau' đã tự động bị KHOÁ (production)."
echo "Để tự cấp quyền Admin an toàn:"
echo "  1. Đăng ký tài khoản của bạn trên https://$DOMAIN"
echo "  2. Sửa ADMIN_USERNAME=<tên_tài_khoản> trong $APP_DIR/.env"
echo "  3. Chạy: sudo systemctl restart game-quan-nhau"
echo "=============================================================="
