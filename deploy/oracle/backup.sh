#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")/../.."
dir=${KRYADHA_BACKUPS:-/var/backups/kryadha}
mkdir -p "$dir"
file="$dir"/mysql-$(date -u +%Y%m%dT%H%M%SZ).sql.gz
docker compose --env-file "${KRYADHA_ENV:-/etc/kryadha/production.env}" -f compose.oracle.yaml exec -T db \
  sh -ec 'MYSQL_PWD="$MYSQL_PASSWORD" exec mysqldump -ukryadha --single-transaction --quick --no-tablespaces --set-gtid-purged=OFF --hex-blob kryadha' | gzip > "$file.tmp"
gzip -t "$file.tmp"
mv "$file.tmp" "$file"
find "$dir" -name 'mysql-*.sql.gz' -type f -mtime +7 -delete
