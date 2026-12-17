# KRYADHA R&D LABS · Internal portal

Website 02 manages member access, research teams and the path from a project brief to an approved submission. The admin directory is the source of truth. Every role reads the same MySQL records.

## Local demo

Open http://localhost:3101/admin using the hostname localhost. The API expects that exact browser origin. The existing development installation uses 11 sample accounts, three teams and nine tasks. No real employees are included.

| Role | Development usernames | Home |
| --- | --- | --- |
| Admin | admin | /admin |
| Founder | founder | /founder |
| Chief | chief, chief2 | /chief |
| Team leader | leader, leader2, leader3 | /leader |
| Worker | worker, worker2, worker3, worker4 | /workspace |

Set SEED_PASSWORD to a unique local demo password of at least 12 characters before seeding. Store it privately for local sign-in and tests. Never use demo credentials or data for real employee records.

## First run from a fresh checkout

Use Node.js 22.12+ on the 22.x line, npm, MySQL 8+ and a local MySQL administrator account. Run commands from the project root. These examples use a POSIX shell.

1. Install packages and create local configuration.

```sh
npm ci
cp backend/.env.example backend/.env
cp frontend/internal/.env.example frontend/internal/.env.local
chmod 600 backend/.env
node --input-type=module <<'JS'
import fs from 'node:fs'
import {randomBytes} from 'node:crypto'
const file='backend/.env'
fs.writeFileSync(file,fs.readFileSync(file,'utf8').replace(/^JWT_(ACCESS|REFRESH)_SECRET=$/gm,line=>line+randomBytes(48).toString('hex')))
JS
mysql -u root -p
```

2. In MySQL, use a new password in place of REPLACE_ME. Use a dedicated empty schema.

```sql
CREATE DATABASE kryadha_rd_local CHARACTER SET utf8mb4;
CREATE USER 'kryadha'@'localhost' IDENTIFIED BY 'REPLACE_ME';
GRANT ALL PRIVILEGES ON kryadha_rd_local.* TO 'kryadha'@'localhost';
EXIT;
```

3. Edit backend/.env and replace the password segment in DATABASE_URL with the URL-encoded database password. Use 127.0.0.1 for local TCP. Generate Prisma Client, apply the checked-in migration and seed once.

```sh
npm run generate
npm run migrate
(cd backend && npx prisma validate && npx prisma migrate status)
SEED_PASSWORD="${SEED_PASSWORD:?Set a private demo password}" npm run seed
npm run dev
```

On an already configured installation, run only `npm run dev` after stopping any servers on 3101 and 4101. To work in separate terminals use `npm run dev -w backend` and `npm run dev -w web`. Check http://localhost:4101/health for database connectivity. If either port changes, update the frontend scripts, FRONTEND_URL, PORT and NEXT_PUBLIC_API_ORIGIN together. Rebuild after public environment changes.

## First admin workflow

1. Open Members → Add member. Create a chief and a leader, then create a team in Teams with those two people. Create workers and select their team. Create the founder account through the same member form.
2. Give each person their own temporary password through a private channel. New members must change it on first sign-in. Credentials handles reset requests. Disable departed members and reassign outstanding responsibilities.
3. Sign in as founder to create a project with a chief, lead, teams and deadline. Assign work through the project. Use separate browser profiles for simultaneous roles because tabs share cookies.
4. As a worker, open the assigned task, edit the document or code, wait for save confirmation and submit. Review the submitted version as a supervisor. Return it with feedback or approve and check credits. Keep code execution outside the portal.

## Architecture

- frontend/internal/app contains the Next.js App Router shell and responsive styles. React Query, React Hook Form, Tailwind, Lucide and Framer Motion support the UI. frontend/internal/components contains shared forms, role views, Tiptap and Monaco. The build copies Monaco assets locally.
- backend/src contains Express 5, TypeScript, Zod, Prisma and Socket.IO. auth handles cookies and revocable sessions. db derives access from current roles and team membership. admin manages users and teams. work handles projects, assignments, optimistic document revisions, corrections and reviews. portal supplies filtered views and performance records. files serves authorized uploads.
- backend/prisma stores the MySQL schema and migration. Use `cd backend && npx prisma migrate dev --name change_name` on a development database with shadow database permissions when changing the schema. Review generated SQL before deploying.
- Socket.IO broadcasts a refresh signal. Clients fetch their own authorized data. Presence lives in one API process. Schedule reminders run in IST. The UI uses a scoped snapshot and local pagination for a small organization.
- clients.ts handles client access, shared project views, documents and meetings. The staff meeting list uses the authenticated GET /api/meetings route. See the [Jitsi workflow](../README.md#project-meetings) for scheduling, host sign-in and access limits.

## Configuration and deployment

Backend variables are in backend/.env.example. DATABASE_URL selects MySQL. JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be independent random values of at least 40 characters. ACCESS_TOKEN_EXPIRY and REFRESH_TOKEN_EXPIRY default to 15m and 14d. FRONTEND_URL is an exact origin without a trailing slash. Set PORT to 4101 for local use. The server falls back to 4100 if PORT is absent. HOST defaults to 127.0.0.1. FILE_STORAGE points to a private persistent directory. AI_PROVIDER is reserved. NEXT_PUBLIC_API_ORIGIN in frontend/internal/.env.local is public and embedded at build time.

For real use configure a separate empty database, new secrets and same-site HTTPS origins. Use a migration account for DDL and a restricted runtime account. Bootstrap only the first administrator. Supply BOOTSTRAP_EMAIL and a unique BOOTSTRAP_PASSWORD of 12–72 ASCII characters through your secret manager.

```sh
npm ci
npm run build
npm run migrate
NODE_ENV=production npm run seed -w backend -- --bootstrap
NODE_ENV=production npm run start -w backend
# In a second terminal
npm run start -w web
```

Bootstrap runs only on first install. Sign in as admin and replace the temporary password. Remove bootstrap variables. Use a TLS reverse proxy with WebSocket support, restrict direct API access, back up both MySQL and private uploads, verify restoration and review access before onboarding. Passwords are bcrypt hashes. Production cookies require HTTPS. Uploads have type and size checks with a 12 MiB ceiling. Add malware scanning before accepting untrusted documents. Plan a shared presence store and a single reminder worker before running multiple instances.

## Integration tests

Use a separate database and API process. The test creates real records and leaves archived test data. Create kryadha_test and grant the development account access to that schema only as needed. Set TEST_DATABASE_URL to its full MySQL URL. Execute in a separate terminal from the demo.

```sh
export DATABASE_URL="${TEST_DATABASE_URL:?Set an isolated test database URL}"
export PORT=4102
export FRONTEND_URL=http://localhost:3101
export FILE_STORAGE="$(mktemp -d)"
export SEED_PASSWORD="$(openssl rand -hex 18)"
npm run migrate
npm run seed
npm run build -w backend
npm run start -w backend &
server=$!
until curl -fsS http://127.0.0.1:4102/health; do sleep 1; done
npm test
kill "$server"
unset SEED_PASSWORD PORT DATABASE_URL FRONTEND_URL FILE_STORAGE
```

Seed once per empty schema. The suite checks the five login destinations, refresh, authorization, member creation, team and task assignment, revision conflicts, corrections, submission approval, credential revocation and archival. Before rollout test concurrent editors, mobile devices, file handling, reminder timing and recovery under realistic load.

## Company Google Drive

In Google Cloud, enable Google Drive API, configure OAuth consent and create a Web application OAuth client. Register the exact FRONTEND_URL followed by /admin/settings as the redirect URI. The local URI is http://localhost:3101/admin/settings. Use HTTPS for hosted deployments. Limit consent to the company's authorized accounts. Configure GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in backend/.env or the server secret manager. Generate DRIVE_TOKEN_KEY once with openssl rand -hex 32 and keep it private and stable. Restart the API, open Admin → Settings → Connect Google Drive and authorize the company account. The portal uses drive.file access, stores an encrypted refresh token and creates an employee workspaces folder in that account's My Drive. Protect this folder and manage access in Google Drive. OAuth state is session-bound for 10 minutes on one API instance.

Save and autosave keep the current live draft. Save to Drive exports a verified Word snapshot. The website download expires 168 hours after a successful upload. A background cleanup removes expired website copies every 30 seconds and at startup. Drafts, task attachments and Drive files are excluded. Backups have independent retention. Drive access and storage quota are managed by the company.

### Automatic file sync

Run the Prisma migration before starting the updated API. For Render, store the three variables above in the service environment or a private secret file named `kryadha-drive.env` mounted under `/etc/secrets`. Keep the encryption key stable across deployments. The production redirect URI is `https://client-kryadha.vercel.app/admin/settings`. Sign in as Admin, connect the intended company account and verify the folder in Settings. Anyone given direct access to that folder could bypass portal permissions.

New task and project files, profile photos and client documents are queued in MySQL in the same transaction as the portal record. New draft edits queue one DOCX per employee after ten seconds without edits. The API polls every 15 seconds while running. Failed uploads stay pending for retry. Check the pending count under Admin → Settings, database capacity, Drive quota and account authorization if the count does not fall. After Google confirms size and checksum, the attachment bytes are removed from MySQL. Portal downloads require the original permissions and validate the content against the stored SHA-256 digest. Keep the Drive originals unchanged and back them up separately. Live drafts remain in MySQL.

Existing disk uploads are read from the legacy path. Export them before replacing an ephemeral server and upload them again through the portal. Drafts created before deployment sync on the next edit.
