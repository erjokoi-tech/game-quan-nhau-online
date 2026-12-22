#!/usr/bin/env bash
# Cập nhật an toàn trên Oracle VPS: backup DB -> pull -> install -> build -> restart -> check health.
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/game-quan-nhau}"
cd "$APP_DIR"

echo "[update] 1/5 Backing up SQLite + blobs..."
bash "$APP_DIR/deploy/oracle-vps/backup-sqlite.sh"

echo "[update] 2/5 Pulling latest code..."
git pull --ff-only

echo "[update] 3/5 Installing dependencies & building..."
bun install
bun run build

echo "[update] 4/5 Restarting systemd service..."
sudo systemctl restart game-quan-nhau

echo "[update] 5/5 Checking health..."
for i in $(seq 1 15); do
  if curl -fsS http://127.0.0.1:8080/health >/dev/null; then
    curl -fsS http://127.0.0.1:8080/health
    echo ""
    echo "[update] OK!"
    exit 0
  fi
  sleep 1
done

echo "[update] ERROR: /health did not respond in time. Check logs:"
sudo journalctl -u game-quan-nhau -n 40 --no-pager
exit 1
