# KRYADHA R&D Labs

KRYADHA combines a public research website, a staff workspace and a client portal. Staff plan projects, assign work and review submissions. Clients follow the projects shared with them, exchange documents and join meetings.

[Local setup](#local-setup) · [Roles](#roles-and-access) · [Project workflow](#project-workflow) · [Client portal](#client-portal) · [Meetings](#project-meetings) · [Testing](#post-login-qa) · [Deployment](#deployment)

## Where to start

| Entry point | Who uses it | What happens here |
| --- | --- | --- |
| [Main website](http://localhost:3101/) | Visitors | Browse research, services, technologies, IP records, team profiles and project inquiries |
| [Team access](http://localhost:3101/admin) | Staff and clients | Choose **Internal Portal** or **Client Portal** when signed out |
| [Client sign-in](http://localhost:3101/client/login) | Clients | Enter the client ID and password issued by Admin |
| [API health](http://localhost:4101/health) | Operators | Check that the API can query MySQL |

These links point to a running local installation. Use separate browser profiles to try different staff roles at the same time. Tabs in one profile share the staff session.

## Project workflow

```mermaid
flowchart TD
    A[Admin creates staff accounts and teams] --> B[Founder creates a project and assigns teams]
    B --> C[Founder, Chief or Team Leader assigns a task]
    C --> D[Assignee saves work and submits a version]
    D --> E{Reviewer decision}
    E -->|Revision required| F[Assignee reads feedback and revises]
    F --> D
    E -->|Approved| G[Task completed and credits awarded]
    B --> H[Admin grants client access to the project]
    H --> I[Client sees progress and team details]
    I --> J[Messages, documents and meeting requests]
    J --> K[Admin confirms a meeting]
    K --> L[Client, Admin and project team join]
```

### 1. Receive an inquiry

The public inquiry form stores a record in the visitor's browser using local storage. The email action opens their email app. The visitor must send the email for the team to receive it. This form does not create an internal project, staff account or client login. After accepting a brief, create the project in the Internal Portal.

### 2. Set up staff and teams

1. **Admin → Members → Add member** creates staff accounts. Start with the Founder, Chiefs and Team Leaders.
2. **Admin → Teams** creates a team with a Chief and Team Leader. Add Workers and assign them to their teams.
3. Deliver temporary passwords privately. Members prompted to change a password must do so before continuing. Use **Credentials** for reset requests and **Roles** to review permissions.
4. When someone leaves, reassign outstanding work, update team responsibilities and disable their account.

### 3. Create a project and assign work

1. **Founder → Projects** creates the project with its code, brief, requirements, priority, dates and active teams. Choose a Chief and lead from the assigned teams.
2. A permitted Founder, Chief or Team Leader creates a task for an eligible assignee within the project team. Set the deadline within the project dates. Tasks can also be broken into subtasks.
3. The assignee receives a notification and opens **My tasks** (Worker) or **Tasks** (other assignees). Use the task details for progress, comments and attachments. Open its workspace to edit the deliverable.
4. Use **Schedule** to manage availability. Schedule reminders use Indian Standard Time. Project and task views reflect each user's scope.

### 4. Save work and monitor drafts

| Workspace | How saving works | Who can see it |
| --- | --- | --- |
| Personal **Workspace** | The rich-text editor queues a save about 600 ms after typing pauses and also attempts to flush during continuous typing. Wait for **Saved**. | The author and an Admin using the read-only employee view |
| Task workspace | Edit the document or code, use **Save**, or allow the 20-second autosave check to run. **Submit work** sends a version for review. | The assignee and authorized staff within the task's scope |

**Admin → Members → Workspace** opens the selected Chief, Team Leader or Worker's latest saved personal draft. The read-only view refreshes on draft events and checks for updates every five seconds. Opening it is audited. A personal document does not become a task submission automatically.

**Download Word** exports the saved personal document as a DOCX file. Once connected, Google Drive keeps one updated Word copy per employee. **Save to Drive** creates an additional snapshot. If another session has changed a revision, preserve unsaved text before reloading the latest version. The code editor does not execute code.

### 5. Review and close work

1. **Submit work** moves the task to **Under Review** at 100% progress. Editing is locked while review is pending. A 100% progress value alone does not mean approval.
2. An authorized reviewer opens **Reviews**, checks the submitted version and records feedback. Assignees cannot approve their own work.
3. **Revision Required** returns the task to the assignee at 85% progress and increments the rework count. The assignee revises and submits again.
4. Approval marks the task **Completed**, records the review and awards performance credits. The assignee receives a notification.
5. Founder and Chief can use **Supervision** to send corrections within their scope. The recipient can acknowledge and apply a correction. Review **Performance**, recognition and certificates separately from the task status.

Public certificate verification uses `GET /api/certificates/verify/:code` on the API. Check the returned validity and revocation flags as well as the recipient and award.

## Roles and access

Choose **Internal Portal**, select the role and use the matching employee ID or username and password. These are the default demo roles. Permissions and team or project assignments determine the actual available actions.

| Role | Demo username | Home | Main responsibilities |
| --- | --- | --- | --- |
| Admin | `admin` | `/admin` | Members, teams, credentials, permissions, client access, meetings, settings, read-only employee workspaces and activity records |
| Founder | `founder` | `/founder` | Organization-wide project planning, assignments, supervision, reviews and awards |
| Chief | `chief` | `/chief` | Assigned teams, task allocation, corrections, reviews, work and recognition |
| Team Leader | `leader` | `/leader` | Team assignments, own work and eligible submission reviews |
| Worker | `worker` | `/workspace` | Assigned tasks, personal draft, progress, attachments, submission and revisions |
| Client | Created by Admin | `/client/login` | Shared projects, status, teams, meetings, messages, clarifications and documents |

[All seeded staff usernames](docs/internal.md#local-demo) use the password chosen during local seeding. The seed creates no client accounts. Never commit passwords or send them through a public issue.

## Client portal

1. Open **Admin → Clients → Add client**. Enter the contact, company, unique client ID and a password of at least 12 characters and at most 72 bytes. Select one or more projects and share the credentials privately.
2. Review the shared information before granting access. **Work status** exposes the project description, dates, task titles, progress and statuses. **Team** lists the assigned active teams and members. Personal drafts, internal task discussions and internal attachments stay private.
3. The client signs in, opens **Projects** and selects a project. Progress is the rounded average of task progress, or zero with no tasks. A completed project displays 100%.
4. Admin selects the same client and project to publish updates, exchange **Messages**, respond to **Clarifications** or share **Documents**. Each client–project pair has its own history. The view loads the latest 250 posts across categories. The file size limit is 12 MiB per upload.
5. **Edit access & password** changes project access, resets credentials or disables the account. Clients can change their password or sign out across devices under **Settings**.

## Project meetings

| Action | Steps |
| --- | --- |
| Schedule directly | Admin opens **Clients → client → shared project → Meetings**, enters a title, agenda and start/end times, then selects **Schedule meeting**. |
| Request a time | Client opens [Meetings](http://localhost:3101/client/meetings), selects the project and chooses **Request meeting**. The request stays pending until Admin confirms it. |
| Choose the room | Leave the external link blank when scheduling or confirming to generate a unique Jitsi room. An HTTPS link opens the selected external provider instead. |
| Start and join | Admin opens **Meetings → Join meeting** and signs in to Jitsi as moderator. Client and authorized project staff open **Meetings → Join meeting** in their portals. |
| Finish | End the conference in Jitsi. Admin marks the portal entry completed or cancels it. Clients can cancel an open request or meeting. |

Times display in the viewer's local timezone. Staff see confirmed meetings for accessible projects until the scheduled end. The embedded call starts with audio and video muted. Allow microphone, camera or screen-sharing permissions as needed. If embedding fails, use **Open in Jitsi**.

The public Jitsi service controls admission. Keep room links private. Replacing a room requires participants to rejoin. Changing a portal record does not terminate an active external conference.

## Local setup

Use Node.js 22.12 or later on the 22.x line, npm and MySQL 8+. Run commands from the repository root. The examples use a POSIX shell.

```sh
git clone https://github.com/karthi06vsbian/client_kryadha.git
cd client_kryadha
npm ci
```

The root installation also installs the two Vite applications. Follow [the database and secret setup](docs/internal.md#first-run-from-a-fresh-checkout) to create a dedicated empty MySQL database, configure the environment files and generate independent JWT secrets. Skip the repeated install if already complete.

| Configuration | Local value or purpose |
| --- | --- |
| [backend/.env.example](backend/.env.example) → `backend/.env` | Set `DATABASE_URL`, two independent JWT secrets, `FRONTEND_URL=http://localhost:3101`, `PORT=4101` and private `FILE_STORAGE` |
| [frontend/internal/.env.example](frontend/internal/.env.example) → `frontend/internal/.env.local` | `NEXT_PUBLIC_API_ORIGIN=http://localhost:4101` |
| [frontend/client-portal/.env.example](frontend/client-portal/.env.example) → `frontend/client-portal/.env.local` | `VITE_API_BASE_URL=http://localhost:4101/api/client` |

Use `localhost` consistently in browser URLs. The API checks the exact frontend origin, including the port. Public frontend variables are embedded during the build. Keep secrets in the backend only.

For a **fresh demo database** set a private `SEED_PASSWORD` in your shell, then run the following once. If you already seeded via the setup guide, skip straight to `npm run dev`.

```sh
npm run generate
npm run migrate
SEED_PASSWORD="${SEED_PASSWORD:?Set a private demo password}" npm run seed
npm run dev
```

For an existing database, back up the data, generate Prisma Client and run pending migrations without reseeding. For a compiled preview, stop the development servers and run `npm run build` followed by `npm start`. Verify [API health](http://localhost:4101/health) returns `{"ok":true}` and open [Team access](http://localhost:3101/admin).

### Try one complete demo

Sign in as Admin and grant a new test client access to **Vision benchmark**. In another profile, sign in as `worker` and edit the personal workspace. Admin can open **Members → KR-1008 → Workspace** to watch the saved draft. Next, submit an assigned task and have its eligible reviewer approve it. Check the resulting task status from the client account, request a meeting and confirm it as Admin.

## Architecture

| Location | Responsibility |
| --- | --- |
| [frontend/main](frontend/main) | React and Vite public website |
| [frontend/internal](frontend/internal) | Next.js shell, staff portal, editor and public routes |
| [frontend/client-portal](frontend/client-portal) | React, Vite and React Router client application |
| [frontend/shared](frontend/shared) | Shared project views, meeting dialog, styles and network handling |
| [backend/src](backend/src) | Express API, authentication, authorization, workflows, uploads, Socket.IO and reminders |
| [backend/prisma](backend/prisma) | MySQL schema and versioned migrations |
| [ai-service](ai-service) | Python FastAPI AI intelligence engine (hybrid RAG, read-only tracker tools, RBAC, logs & CLI tester) |
| [tests](tests) and [backend/tests](backend/tests) | Chrome workflows and backend integration tests |

Next.js serves the main and client builds from its public directory. The API stores application data in MySQL through Prisma. New uploads queue in MySQL and sync to [company Google Drive](docs/internal.md#company-google-drive). Only older uploads use `FILE_STORAGE`. Staff receive Socket.IO refresh signals and fetch authorized data. The client project view also refreshes on focus and polls while visible.

## Offline recovery

Open the site online once over HTTPS or localhost to cache the [offline page](frontend/internal/public/offline.html). The service worker stores only that fallback. Network loss, server outages and application failures can display it. Reconnect or use **Try again**. Check the last saved state before retrying a write. Offline editing and queued submissions are not supported. Bump the cache version in [sw.js](frontend/internal/public/sw.js) after changing the fallback.

## Post-login QA

Use Chrome and disposable data. The role and workflow suites create users, change permissions and modify records. Keep the QA database, secrets and uploads separate from production.

| Command | Environment and coverage |
| --- | --- |
| `npm run test:portal` | Local demo on 3101/4101 with `SEED_PASSWORD` exported. Five staff logins, wrong role and password, navigation and logout |
| `node tests/offline.mjs` | Compiled preview on 3101/4101. Disconnect, retry, reconnect, API failure and application errors |
| `npm test` | Running isolated API with matching shell variables. See [backend integration tests](docs/internal.md#integration-tests) |
| `node tests/features.mjs` then `node tests/workflow.mjs` | QA on 3103/4103. Run in this order for menus, assignments, revisions, approvals and files |
| `node tests/autosave.mjs` | QA on 3103/4103 with fresh demo IDs. Worker autosave, Admin preview, reload and DOCX contents |
| `node tests/client-portal.mjs` | QA on 3103/4103. Client isolation, updates, documents, meeting links and access revocation |
| `node tests/meetings.mjs` | Special setup below. Room generation, access checks, Jitsi prejoin, host prompt and lifecycle |

### Browser QA setup

1. Use a disposable checkout with a database name ending in `_qa`. Export `DATABASE_URL`, independent JWT secrets, `SEED_PASSWORD`, a separate absolute `FILE_STORAGE`, `FRONTEND_URL=http://localhost:3103`, `PORT=4103`, `NEXT_PUBLIC_API_ORIGIN=http://localhost:4103` and `VITE_API_BASE_URL=http://localhost:4103/api/client` in the QA terminals.
2. Run `npm ci`, `npm run generate`, `npm run migrate` and `npm run seed` once on the fresh schema. Run `npm run site` and `npm run prebuild -w web` to prepare both Vite builds and Monaco.
3. Start `npm run dev -w api` and `npx next dev frontend/internal --webpack -H 127.0.0.1 -p 3103` in separate terminals. Run the relevant browser tests from a third terminal with the same QA environment. Restore normal frontend settings and rebuild before returning to the regular preview.

**Jitsi test exception.** Run the regular compiled preview on 3101/4101. Start the separate seeded QA API on 4103 with `FRONTEND_URL=http://localhost:3101`. The meeting test redirects browser API calls to the QA server. It stops at the moderator login prompt. Verifying live audio, video and screen sharing requires an authenticated host and a second participant.

## Deployment

**[Deploy the full test environment on Vercel, Railway and Aiven](docs/cloud-testing.md)**. The guide covers dashboard settings, database TLS, the first Admin login, persistent uploads and verification.

- Use a separate empty production database and [bootstrap only the first administrator](docs/internal.md#configuration-and-deployment). Never seed demo accounts in production.
- Set the public API origins before building. Use same-site HTTPS, an exact frontend origin and a reverse proxy with WebSocket support. Back up MySQL and private uploads together.
- For [company Google Drive](docs/internal.md#company-google-drive), configure the OAuth client, redirect URI and stable encryption key, then connect the company account under **Admin → Settings**. After a successful upload, the website copy expires after 168 hours. Drafts, task attachments and Drive files are excluded from that cleanup.
- A compact local preview can run with `npm start`. Its first root development or build command restores omitted development packages. Run `npm run presite` before individual workspace commands in a compact copy. A fresh checkout always needs `npm ci`.

[Oracle ARM deployment, migration and GitHub Actions](docs/oracle.md)

## AI Intelligence Service (`ai-service`)

The standalone Python FastAPI engine in [ai-service](ai-service) powers patent/R&D documentation guidance, live tracker queries, and on-demand editor draft checks. The Express route [backend/src/ai.ts](backend/src/ai.ts) bridges authenticated staff requests from [AiAssistant.tsx](frontend/internal/components/AiAssistant.tsx) (including the live `draftExcerpt` from Tiptap/Monaco) to `AI_SERVICE_URL` (`http://127.0.0.1:8100`), with automatic fallback to direct Groq if the Python service is stopped.

See [ai-service/README.md](ai-service/README.md) for the full module breakdown, endpoints, and CLI options.

### Quick Commands (Python 3.12+)

```powershell
# 1. Install AI service packages (once)
pip install -r ai-service/requirements.txt

# 2. Run the FastAPI AI server (terminal 1)
Push-Location ai-service; uvicorn app.main:app --port 8100; Pop-Location

# 3. Test via interactive CLI or automated smoke suite
python ai-service/cli_test.py
python ai-service/cli_test.py --smoke
python ai-service/cli_test.py --query "What is the ongoing HYDRA patent status?" --role TEAM_LEADER --project HYDRA

# 4. Run Python unit tests and Node/GitHub checks
python -m unittest discover -s ai-service/tests -t ai-service -v
Push-Location backend; node --import tsx --test tests/ai.ts tests/github.ts tests/rbac.ts tests/photo.ts; Pop-Location
```
