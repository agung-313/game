#!/bin/bash
cd "$(dirname "$0")"
# Ganti password admin di baris bawah ini:
export ADMIN_PASSWORD="ganti-password-ini"
node server.js
