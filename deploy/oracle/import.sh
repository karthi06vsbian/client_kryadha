#!/usr/bin/env bash
# Pipe a trusted, single-database mysqldump into a fresh, isolated target.
set -euo pipefail
cd "$(dirname "$0")/../.."
dc() { docker compose --env-file "${KRYADHA_ENV:-/etc/kryadha/production.env}" -f compose.oracle.yaml "$@"; }
[[ ! -t 0 ]] || { echo 'Pass a SQL dump on stdin'; exit 1; }
[[ -z $(dc ps --status running -q api < /dev/null) ]] || { echo 'Stop the destination API first'; exit 1; }
sql() {
  dc exec -T db sh -ec 'MYSQL_PWD="$MYSQL_PASSWORD" exec mysql -ukryadha -N -B kryadha "$@"' mysql "$@"
}
count=$(sql -e "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()" < /dev/null)
[[ $count == 0 ]] || { echo 'Destination is not empty'; exit 1; }
sql --binary-mode
sql -e 'SELECT COUNT(*) AS accounts FROM users; SELECT COUNT(*) FROM _prisma_migrations;'
