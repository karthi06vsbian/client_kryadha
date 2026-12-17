# Moving an existing Aiven database to TiDB Cloud Starter

Use the MySQL-compatible Starter plan. Keep the spending limit at zero for testing. Choose a region near the API. Create a new empty application database, separate from the system schemas. Permit the migration host and the backend to connect through TLS.

## Copy and verify

Install the backend dependencies. Keep connection strings in a protected environment outside the repository. Use a MySQL URL with percent-encoded credentials and an explicit database path for each connection. Set AIVEN_URL to the existing service, AIVEN_CA_FILE to the trusted Aiven PEM file and TIDB_URL to the new database. The copy utility limits cloud connections to Aiven and TiDB Cloud hosts and checks server certificates. The --local-test option accepts only IPv4 loopback endpoints.

1. Preserve a backup. Export any disk-only attachments before redeploying Render. Those files are outside MySQL.
2. Freeze writes to the source, including scheduled jobs. Keep source access read-only during migration.
3. Run `node scripts/copy-tidb.mjs`. This copies the current MySQL table definitions, primary keys, data and Prisma history. It adds foreign keys after loading the rows. An empty target is required. If a copy fails, investigate before retrying with a fresh database.
4. Run `node scripts/copy-tidb.mjs --verify` against the same source and target while writes are frozen. Check the reported table, row and foreign-key totals. Both runs compare normalized per-table SHA-256 hashes. Avoid running schema updates until verification succeeds.
5. Set the API's DATABASE_URL to the verified TiDB URL, deploy the TiDB-compatible backend and check /health. The startup script applies only outstanding migrations. Existing migration history is required because older MySQL multi-action ALTER statements cannot be replayed unchanged on an empty TiDB database.
6. Confirm the Admin login, session, dashboard and a client account. Retain the source for rollback. Reconcile any new destination writes before switching back. Remove temporary transfer credentials after verification.

The transfer preserves existing passwords as hashes, approval flags and lock times. It does not reset passwords. TiDB connections use the system trust store. Account changes serialize through an explicit row lock on the administrator role, and client login locks the selected client account before checking its current access.
