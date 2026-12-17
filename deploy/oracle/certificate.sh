#!/usr/bin/env bash
# First issuance only. Run on the VM before starting the production proxy.
set -euo pipefail
ip=$(sed -n 's|^FRONTEND_URL=https://||p' /etc/kryadha/production.env)
[[ $ip =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]] || exit 2
mkdir -p /var/www/acme /etc/letsencrypt/renewal-hooks/deploy
docker run -d --name kryadha-acme -p 80:80 -v /var/www/acme:/usr/share/nginx/html:ro nginx:stable-alpine
trap 'docker rm -f kryadha-acme >/dev/null' EXIT
certbot certonly --preferred-profile shortlived --webroot -w /var/www/acme --ip-address "$ip" --cert-name kryadha
cat > /etc/letsencrypt/renewal-hooks/deploy/kryadha <<'HOOK'
#!/bin/sh
set -eu
cd /opt/kryadha
docker compose --env-file /etc/kryadha/production.env -f compose.oracle.yaml exec -T nginx nginx -s reload
HOOK
chmod 755 /etc/letsencrypt/renewal-hooks/deploy/kryadha
