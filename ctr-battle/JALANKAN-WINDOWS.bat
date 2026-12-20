@echo off
chcp 65001 >nul
title ATV Battle Arena
rem Ganti password admin di baris bawah ini:
set ADMIN_PASSWORD=ganti-password-ini
echo Menjalankan game... (biarkan jendela ini terbuka)
node server.js
pause
