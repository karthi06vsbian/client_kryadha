# KRYADHA R&D Labs

Run `npm run dev` from this folder with MySQL running. Use the hostname localhost for API cookies and origin checks.

- [Main website](http://localhost:3101/) uses the original React site in `frontend/main`.
- [Member access](http://localhost:3101/admin) opens Internal Portal. Choose Admin, Founder, Chief, Team Leader or Worker and enter your employee ID or username and password. Signed-in users resume their dashboard.
- `frontend/internal` contains Next.js, which serves both sites. Vite outputs the public site to the generated `frontend/internal/public/site` directory.
- `backend` contains Express, Prisma migrations and API tests. [API health](http://localhost:4101/health) checks MySQL.
- `docs` contains [initial setup and demo accounts](docs/internal.md) and role mappings.

For a fresh checkout, use Node 22.12+ and MySQL, run `npm ci`, configure backend/.env using the setup guide, then generate Prisma Client, migrate and seed an empty local database once. Keep .env private. Use unique credentials for any real deployment.

For a compiled local preview run `npm run build` followed by `npm start`. Stop the development servers first. To verify the demo in Chrome, set SEED_PASSWORD to the local demo password and run `npm run test:portal` with the servers running. The test signs in and out of all five accounts and checks a mismatched role.

## Post-login QA

Use an isolated MySQL database ending in `_qa` and a separate upload directory. These tests create accounts, projects, files and reviews and change role permissions. Never point the test servers at the main database.

Export the QA database URL, separate JWT secrets and SEED_PASSWORD. Set FRONTEND_URL to http://localhost:3103, PORT to 4103 and NEXT_PUBLIC_API_ORIGIN to http://localhost:4103 in the test terminals. Run migrations and seed once on an empty schema. Start `npm run dev -w api` and `npx next dev frontend/internal --webpack -H 127.0.0.1 -p 3103` from the project root after generating the public site and Monaco assets. Keep this configuration separate from the normal preview.

Run the following in order using Chrome and a fresh QA dataset.

1. `npm test` checks the backend workflows. Run this once per fresh schema.
2. `node tests/features.mjs` checks the role menus and creates the tasks used by the next test.
3. `node tests/workflow.mjs` checks admin summaries, member lifecycle, permission changes, files, editors and the two-session revision and approval flow.

Google Drive requires separate OAuth setup. The tests use local file storage and Word downloads.

## Client Portal

At [Team access](http://localhost:3101/admin), choose **Client Portal** or visit [client sign-in](http://localhost:3101/client). For existing installations run `npm run migrate` before starting the updated API. The client UI is in `frontend/client-portal`, its original demo is preserved in `archive/client-portal-original.tar.gz`, and both portals use `frontend/shared` for the project view.

1. Use Internal Portal → Admin → Clients → Add client. Enter the contact name, company, client ID, a unique password of at least 12 characters and one or more projects. Share credentials privately. Use Edit access & password to reset credentials, change assignments or disable access.
2. Client access includes the selected project's description, team names and roles, task titles, progress, dates and statuses. Review those fields before granting access. The project team comes from the internal Teams and Projects assignments. Private worker drafts, task discussions and internal attachments stay internal.
3. Select a client and project to publish an update, reply to a clarification, send a message or exchange files. Each client and project pair has its own history. The view shows the newest 250 posts across all categories. Files are limited to 12 MB.
4. Clients can request meetings. Admin can schedule, confirm, cancel or mark meetings complete. Leave the external link blank to generate a unique Jitsi room, or enter an HTTPS link to use another provider. The portal displays times in the viewer's timezone.
5. Client login is separate from staff login. Clients can change their password or sign out from all devices under Settings. No client accounts are created by the standard seed.

For browser QA use only the isolated servers above. Build the client assets with `VITE_API_BASE_URL=http://localhost:4103/api/client npm --prefix frontend/client-portal run build` before starting the QA web server. Run `node tests/client-portal.mjs` with the QA environment. Run `npm run build` without the QA variables to restore the normal preview.

## Offline recovery

Open the site online once over HTTPS or localhost to let the service worker cache `/offline.html`. The main website and both portals share this fallback. The worker stores only the fallback page. Editing and saving still require a working connection. After a failed submission, check the saved state before submitting again.

With the compiled preview running on localhost ports 3101 and 4101, run `node tests/offline.mjs` in Chrome to verify offline navigation, reconnect, API outages, JavaScript failures and HTTP 503 recovery. Bump the cache version in `frontend/internal/public/sw.js` whenever the fallback HTML changes.


## Project meetings

In Admin → Clients, select the client and shared project, then open Meetings. Schedule a call or confirm a client request. The first host should join and sign in to Jitsi. Participants can then open Meetings in the client or internal portal and select Join meeting. The call opens inside the portal. Camera and microphone start muted. Use HTTPS or localhost and allow the relevant browser permissions.

The staff Meetings page lists confirmed calls for accessible projects until the scheduled end. The portal checks project and client access, but the public meet.jit.si service controls admission. Treat the room URL as private and use Jitsi lobby controls for sensitive calls. Replacing a room, cancelling it or marking it complete changes portal availability. End an active conference separately inside Jitsi.

To test, run the compiled preview on localhost ports 3101 and 4101, then launch a separate API on port 4103 with a seeded database ending in `_qa`, separate session secrets, and FRONTEND_URL=http://localhost:3101. With the same QA environment run `node tests/meetings.mjs`. This test loads the real Jitsi prejoin page in Chrome and stops at host authentication. A full media call requires an authenticated host.

## Compact local preview

For an already built compact copy, use `npm start` from the project root. The first root-level `npm run dev`, `npm run build`, `npm run site`, `npm test`, or Prisma command restores the development dependencies when the local compact marker is present. This increases disk usage again and needs npm registry access if packages are missing from the npm cache. Before running individual workspace commands or editing with local TypeScript tooling, run `npm run presite` to restore the tools. For a fresh source archive follow the initial setup instructions above.
