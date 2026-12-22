#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "[LỖI] Chưa cài Node.js 20+. Tải tại https://nodejs.org rồi chạy lại."
  exit 1
fi
if [ ! -d node_modules ]; then
  echo "Đang cài thư viện lần đầu…"
  npm install --omit=dev
fi
echo "Mở trình duyệt tại http://127.0.0.1:4173"
node server.mjs
