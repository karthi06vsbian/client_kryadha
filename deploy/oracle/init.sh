#!/usr/bin/env bash
set -euo pipefail
umask 077
[[ ${1:-} =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo 'Pass the VM public IPv4 address'; exit 1; }
target=${2:-/etc/kryadha/production.env}
mkdir -p "$(dirname "$target")"
set -C
{
  echo "FRONTEND_URL=https://$1"
  echo TLS_DIR=/etc/letsencrypt
  echo ACME_DIR=/var/www/acme
  for key in MYSQL_PASSWORD MYSQL_ROOT_PASSWORD JWT_ACCESS_SECRET JWT_REFRESH_SECRET; do
    echo "$key=$(openssl rand -hex 32)"
  done
} > "$target"
