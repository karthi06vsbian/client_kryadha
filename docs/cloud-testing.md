# Vercel, Railway and Aiven test deployment

Deploy the `main` branch of [client_kryadha](https://github.com/karthi06vsbian/client_kryadha). Use a new database and test accounts. Local MySQL data, accounts, uploaded files and secrets do not move to the cloud when you push code.

| Service | Root | Responsibility |
| --- | --- | --- |
| Vercel | `frontend/internal` | One Next.js deployment serving the public site, staff portal and client portal |
| Railway | Repository root | One persistent Express API process, Socket.IO, reminders, migrations and private uploads |
| Aiven | Dedicated MySQL database | Accounts, projects, sessions, drafts, file metadata and meeting records |

The browser uses the Vercel origin for API calls, downloads and Socket.IO polling. Next.js forwards these requests to Railway. This keeps the login cookies first-party. A single Railway replica maintains the presence map and runs scheduled jobs. Jitsi hosts the video calls.

## 1. Create a test database

In [Aiven](https://console.aiven.io/) create MySQL and wait for it to become available. Copy the **MySQL** service URI including the database name. Download the project [CA certificate](https://aiven.io/docs/platform/concepts/tls-ssl-certificates). Use a database user with migration permissions on that test database. Keep the URI private. Use the Aiven hostname and port, with special characters in credentials URL-encoded.

## 2. Configure Railway

In [Railway](https://railway.com/new) create a service from the GitHub repository. Leave the root at the repository root. Use the checked-in [Dockerfile](../Dockerfile) and [railway.json](../railway.json). Keep one replica. Attach a [volume](https://docs.railway.com/volumes/reference) at `/data` before uploading documents. Generate a public HTTPS domain under Networking. Railway supplies the listening port. Do not set it to the local development port.

Set the following **Railway service variables**. If the Vercel domain is not assigned yet, finish step 3 and return to set FRONTEND_URL. A deployment without the required variables may fail until configuration is complete.

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | MySQL URI in the form `mysql://USER:PASSWORD@HOST:PORT/DATABASE` |
| `MYSQL_CA_PEM` | Entire Aiven CA certificate including BEGIN and END lines. Paste as multiline text or use literal `\n` separators. |
| `FRONTEND_URL` | Stable Vercel production origin, e.g. `https://your-project.vercel.app`, without a path or trailing slash |
| `JWT_ACCESS_SECRET` | Generate a new value with `openssl rand -hex 48` |
| `JWT_REFRESH_SECRET` | Run the command again for a different value |
| `BOOTSTRAP_EMAIL` | First administrator's email, first deployment only |
| `BOOTSTRAP_PASSWORD` | Unique temporary password, 12–72 ASCII characters, first deployment only |

The container sets `NODE_ENV=production`, `HOST=0.0.0.0` and `FILE_STORAGE=/data/uploads`. The [pre-deploy command](https://docs.railway.com/deployments/pre-deploy-command) applies migrations over verified TLS and bootstraps one Admin only when the users table is empty. Do not run the development seed. Remove the two bootstrap variables after changing the initial password. Subsequent deployments skip account creation.

## 3. Import the frontend

Open [Vercel Import](https://vercel.com/new), choose the same repository and select **Next.js**. Set **Root Directory** to `frontend/internal`. Enable inclusion of source files outside the root directory so the build can read the sibling frontends, shared components, root lockfile and scripts. Use Node.js 22.x. Leave the output directory at its Next.js default. The [Vercel configuration](../frontend/internal/vercel.json) sets the install and build commands.

Set **RAILWAY_API_ORIGIN** to the public Railway HTTPS domain, for example `https://your-service.up.railway.app`. Do not append a slash or `/api`. Deploy and copy the stable Vercel production origin to Railway's FRONTEND_URL. Redeploy Railway after changing that value. Redeploy Vercel after changing RAILWAY_API_ORIGIN. Avoid preview-specific aliases for sign-in because the API validates the exact origin.

Keep MySQL credentials, JWT keys and bootstrap values on Railway only. The frontend build sets the client API path to `/api/client` automatically.

## 4. Verify the deployment

1. Visit `/health` on Railway, then on Vercel. Both should return `{"ok":true}`. A Railway failure points to startup or database configuration. A Vercel-only failure points to the upstream URL or build.
2. Open the Vercel domain at `/` and `/admin`. Choose Internal Portal → Admin and sign in with username `admin` and the bootstrap password. Change it, remove bootstrap variables and sign in again. A 403 on sign-in usually means FRONTEND_URL differs from the browser origin.
3. Create staff, a team and a project using the [project workflow](../README.md#project-workflow). Check the Connected indicator and a worker's autosave in the Admin read-only view.
4. Create a client, assign that project and test `/client/login` in a separate browser profile. Verify messages, a small document download, meeting confirmation and access removal. Check the upload still downloads after a Railway redeploy.
5. Verify audio and video with an authenticated Jitsi host and another participant. Google Drive is optional and needs [separate OAuth setup](internal.md#company-google-drive) using the hosted Vercel callback.

## Local proxy regression test

Use an isolated checkout and a seeded database ending in `_qa`. Follow the [browser QA setup](../README.md#browser-qa-setup) for database variables, separate file storage and secrets. Run the API on 4103 with FRONTEND_URL set to `http://localhost:3103`. Leave VERCEL unset. Replace the normal QA frontend command with these commands from the repository root.

```sh
export RAILWAY_API_ORIGIN=http://localhost:4103
npm run build:vercel
npx next start frontend/internal -H 127.0.0.1 -p 3103
```

In a separate QA terminal with the same DATABASE_URL and SEED_PASSWORD exported, run these checks.

```sh
export QA_SAME_ORIGIN=1
node tests/portal.mjs
node tests/autosave.mjs
node tests/client-portal.mjs
```
