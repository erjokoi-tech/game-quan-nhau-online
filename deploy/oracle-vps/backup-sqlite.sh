#!/usr/bin/env bash
# Sao lưu an toàn SQLite (online VACUUM INTO) + thư mục blobs, giữ 7 ngày.
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/game-quan-nhau}"
DB_PATH="${DATABASE_PATH:-$APP_DIR/data/app.db}"
BLOB_DIR="${BLOB_DIR:-$APP_DIR/data/blobs}"
BACKUP_DIR="${BACKUP_DIR:-$APP_DIR/backups}"
RETENTION_DAYS="${RETENTION_DAYS:-7}"
BUN_BIN="${BUN_BIN:-$(command -v bun || echo /usr/local/bin/bun)}"

mkdir -p "$BACKUP_DIR"

if [[ ! -f "$DB_PATH" ]]; then
  echo "[backup] Database not found at $DB_PATH, skipping."
  exit 0
fi

STAMP="$(date +%Y%m%d-%H%M%S)"
OUT_DB="$BACKUP_DIR/app-${STAMP}.db"
OUT_BLOBS="$BACKUP_DIR/blobs-${STAMP}.tar.gz"

echo "[backup] Creating consistent SQLite snapshot: $OUT_DB"
DB_PATH="$DB_PATH" OUT_DB="$OUT_DB" "$BUN_BIN" -e '
import { Database } from "bun:sqlite";
const dbPath = process.env.DB_PATH!;
const outDb = process.env.OUT_DB!;
const db = new Database(dbPath, { readonly: true });
try {
  const escaped = outDb.replaceAll("\x27", "\x27\x27");
  db.exec(`VACUUM INTO \x27${escaped}\x27;`);
} finally {
  db.close();
}
'

if [[ -d "$BLOB_DIR" ]] && [[ -n "$(ls -A "$BLOB_DIR" 2>/dev/null || true)" ]]; then
  echo "[backup] Archiving blobs: $OUT_BLOBS"
  tar -czf "$OUT_BLOBS" -C "$(dirname "$BLOB_DIR")" "$(basename "$BLOB_DIR")"
fi

find "$BACKUP_DIR" -maxdepth 1 -type f \( -name "app-*.db" -o -name "blobs-*.tar.gz" \) -mtime "+${RETENTION_DAYS}" -delete
echo "[backup] Done. Current backups:"
ls -lh "$BACKUP_DIR" | tail -n 10
