# Kryadha on an Oracle ARM VM

The Oracle stack hosts the public site, staff and client portals, API, Socket.IO and MySQL on one Ubuntu VM. The existing Vercel and Render deployments are independent. Keep them available until the data copy, access checks and cutover are complete.

## Prepare the VM

Choose an Always Free eligible A1 instance in the account home region within the [available quota](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm). Use Ubuntu ARM64, a stable public IPv4 address and persistent boot storage. Keep the boot volume on VM deletion. Permit HTTP and HTTPS through OCI and the host firewall. Restrict administrative SSH to trusted sources. The GitHub runner also needs an authorized SSH route when automatic deployments are enabled. Leave ports 3306, 3101 and 4100 private.

Install Git, OpenSSL, curl, [Docker Engine and Compose](https://docs.docker.com/engine/install/ubuntu/) and [Certbot 5.4 or newer](https://letsencrypt.org/2026/03/11/shorter-certs-certbot). Run setup as the trusted deployment user with Docker access. Docker access is equivalent to root. Reserve a dedicated checkout. Replace PUBLIC_IPV4 below.

```bash
sudo install -d -o ubuntu -g ubuntu -m 700 /opt/kryadha /etc/kryadha /var/backups/kryadha
git clone https://github.com/karthi06vsbian/client_kryadha.git /opt/kryadha
cd /opt/kryadha
./deploy/oracle/init.sh PUBLIC_IPV4
sudo ./deploy/oracle/certificate.sh
dc() { docker compose --env-file /etc/kryadha/production.env -f compose.oracle.yaml "$@"; }
dc build api web
dc up -d --wait db
```

Initialization generates independent random credentials and refuses to overwrite the file. Back up that file in a private secret store. Certbot uses HTTP validation and a short-lived IP certificate. Confirm automatic renewal is scheduled and run `sudo certbot renew --dry-run` after Nginx starts. A change of IP requires a new certificate and FRONTEND_URL.

## Data cutover

Use a verified TLS connection to the correct Aiven service. Keep credentials outside Git. Freeze writes before the final dump. Preserve password hashes, IDs, roles and Prisma migration history. Export legacy Render attachments separately while available. Check the original service and database name before exporting. Example with a protected MySQL client config that sets ssl-mode=VERIFY_IDENTITY and ssl-ca.

```bash
umask 077
set -eo pipefail
mysqldump --defaults-extra-file=/etc/kryadha/source.cnf --single-transaction --quick --hex-blob --no-tablespaces --set-gtid-purged=OFF defaultdb | gzip > /etc/kryadha/source.sql.gz
gzip -t /etc/kryadha/source.sql.gz
gzip -dc /etc/kryadha/source.sql.gz | ./deploy/oracle/import.sh
dc up -d --wait --wait-timeout 240
```

Stop on any error. Import requires a fresh target with the API stopped. Keep the source untouched. Compare row counts for all application tables and test logins, client grants, Word edits, file downloads and Socket.IO before inviting users. New JWT keys require staff to sign in again. Existing account lockouts and passwords carry over. The API applies outstanding migrations on startup. It never seeds demo users. If the target is intentionally empty, run the existing first-admin bootstrap once with session-only BOOTSTRAP_EMAIL and BOOTSTRAP_PASSWORD variables.

New uploads wait in MySQL until company Drive is linked. Reconfigure Google OAuth for a supported domain before enabling Drive. Keep any existing DRIVE_TOKEN_KEY stable. See [Drive setup](internal.md#company-google-drive).

## Deployments and backup

Run `sudo install -m 0644 deploy/oracle/kryadha-backup.cron /etc/cron.d/kryadha-backup` to schedule daily backups. This writes compressed MySQL backups locally and retains about a week. Arrange encrypted off-VM backups and restore tests separately. Include the uploads volume and configuration secrets. Never run `docker compose down -v` on production.

Generate a separate SSH key for deployments. Restrict its public key in the ubuntu user's authorized_keys to this entry, replacing PUBLIC_KEY with the full public key.

```text
restrict,command="/opt/kryadha/deploy/oracle/release.sh" PUBLIC_KEY
```

In GitHub environment `oracle`, set ORACLE_HOST to the IP, ORACLE_KNOWN_HOSTS to the VM's independently verified OpenSSH host entry, and ORACLE_DEPLOY_KEY to the private deploy key. Protect main and workflow edits. Set repository variable ORACLE_DEPLOY_ENABLED to true only after initial setup. Run the Oracle deployment workflow manually on main for a smoke test. Subsequent pushes to main trigger it automatically.

The release script checks the requested commit against GitHub main, builds both images, validates Nginx, backs up MySQL and checks public routes. A single VM can have brief downtime during updates. If checks fail, inspect Compose logs. Revert the failed commit on main after assessing schema compatibility. Restore backups to an isolated instance first.
