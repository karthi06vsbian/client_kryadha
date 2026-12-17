# Portal feature checks · 16 December 2026

Chrome exercised 58 role and page combinations in an isolated local test environment. The backend suite passed 10 of 10 tests. A page check confirms navigation and rendering. Additional actions are listed below.

| Role | Pages checked | Actions verified |
| --- | ---: | --- |
| Admin | 10 | Search, member creation and editing, temporary password reset, deactivation, read-only workspace, team totals, task summary, permission changes, certificate status and organization settings |
| Founder | 13 | Project creation, task assignment, team and project tabs, supervision view, recognition, certificates and activity logs |
| Chief | 13 | Team and project views, assignment, workspace, supervision, performance credits and certificates |
| Team Leader | 12 | Task assignment, viewing a submitted version, requesting revision and approving the resubmission |
| Worker | 10 | Profile photo, code save, document save, comments, progress, attachment upload and download, submission, revision and completed status |

All five roles exercised search, inbox and preferences. The four non-admin roles saved schedules. Chief, Team Leader and Worker exercised personal workspace saves and Word downloads. The backend suite also covered correction acknowledgement, revision conflicts, access isolation, registration verification, credential revocation, photo processing and certificate lookup.

## Repairs and follow-up checks

- The admin team task link requested a private task endpoint and received HTTP 404. It now renders the permitted summary using the existing dashboard response. The private endpoint remains restricted.
- Admin performance previously counted tasks by assignee even though the admin response omits assignee IDs. The view now shows the team's completed and open totals.
- A user without work permission could follow workspace shortcuts to a restricted page. With work disabled in QA, the dashboard hides the shortcut and the task button opens the permitted details. Work permission was restored after testing.

## Limits

The checks used local demo data. Live Google Drive upload and OAuth were not tested because the local configuration has no Google credentials. The checks do not cover every input, device, concurrent editing scenario or scheduled reminder. See the [QA instructions](../README.md#post-login-qa) for reruns.
