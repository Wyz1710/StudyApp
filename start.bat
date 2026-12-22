@echo off
chcp 65001 >nul
cd /d "%~dp0"
title App hoc tap (local)

where node >nul 2>nul
if errorlevel 1 (
  echo [LOI] Chua cai Node.js. Tai Node.js 20+ tai https://nodejs.org roi chay lai file nay.
  pause
  exit /b 1
)

if not exist node_modules (
  echo Dang cai thu vien lan dau, cho it phut...
  call npm install --omit=dev
  if errorlevel 1 (
    echo [LOI] Cai thu vien that bai. Kiem tra mang roi chay lai.
    pause
    exit /b 1
  )
)

echo Mo trinh duyet tai http://127.0.0.1:4173
start "" http://127.0.0.1:4173
node server.mjs
pause
