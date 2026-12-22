#!/usr/bin/env bash
# Đóng gói demo GitHub: source + docs, KHÔNG kèm DB/tài khoản test/bí mật.
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="game-quan-nhau-demo.zip"
rm -f "$OUT"
zip -r "$OUT" \
  README.md CHANGELOG.md DATA-PLAN.md HOSTING.md .env.example .gitignore \
  package.json bun.lock bunfig.toml tsconfig.base.json space.json \
  client/index.html client/build.mjs client/tsconfig.json client/src \
  server/src server/tsconfig.json drizzle deploy docs scripts \
  -x "*/dist/*" "*/dist-cvm/*" "*.db" "*.db-shm" "*.db-wal" ".env"
echo "Đã tạo $OUT"
unzip -l "$OUT" | tail -5
