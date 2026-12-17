#!/usr/bin/env bash
set -euo pipefail
[[ ${SSH_ORIGINAL_COMMAND:-} =~ ^deploy\ ([0-9a-f]{40})$ ]] || exit 2
sha=${BASH_REMATCH[1]}
cd /opt/kryadha
exec 9>/var/lock/kryadha-release.lock
flock -n 9 || exit 3
git fetch --no-tags origin refs/heads/main
[[ "$(git rev-parse FETCH_HEAD)" == "$sha" ]] || { echo 'Superseded by newer main'; exit 1; }
git diff --quiet && git diff --cached --quiet || exit 4
git checkout --detach "$sha"
dc() { docker compose --env-file /etc/kryadha/production.env -f compose.oracle.yaml "$@"; }
dc config --quiet
dc build api web
dc run --rm --no-deps nginx nginx -t
./deploy/oracle/backup.sh
dc up -d --wait --wait-timeout 240 --no-build api web
dc up -d --no-deps --force-recreate nginx
origin=$(sed -n 's/^FRONTEND_URL=//p' /etc/kryadha/production.env)
host=${origin#https://}
for path in /health / /admin /client/login; do
  curl --retry 6 --retry-all-errors --max-time 15 --resolve "$host:443:127.0.0.1" -fsS "$origin$path" -o /dev/null
done
