# Orbit — Master Feature Gap Audit

Audit date: 20 October 2026
Scope: the application as committed at `42a4688` plus the uncommitted production-configuration
changes described in `security/SECURITY_AUDIT.md`.
Method: static review of every route, service, Prisma model, page and component; execution of the
server and client test suites; targeted API probes against the running production build.

This document is the baseline for incremental improvement work. It records what exists, what is
missing, what is incorrect, and the smallest safe change for each gap. Items marked **P0/P1** are
correctness or security issues; **P2** are product/reporting gaps; **P3** are polish.

The audit itself performed no production deployment, restart, database migration or data change.
Later deployments are recorded at the end of this document and in
`security/SECURITY_AUDIT.md`.

---

## 1. Current capability map

| Area | Implemented | Notes |
| --- | --- | --- |
| Authentication | Register, login, logout, session cookie, change password, forgot/reset token, account deletion | Reset token is never delivered (no mail provider) |
| Workspaces | Create, rename, archive, members, invitations, roles (OWNER/ADMIN/MEMBER/GUEST), ownership transfer, activity feed | Invitation revoke is not tenant-scoped |
| Projects | Create, list (incl. archived), read, partial update, archive, restore, task list, stats | No project edit UI; PATCH permission gap |
| Tasks | CRUD, subtasks (one level), labels, assignee, dates, estimate, duplicate, archive/restore, bulk update, reorder, dependencies (BLOCKS/RELATES_TO, cycle check) | No dependency creation UI; bulk assignee validation missing |
| Views | Kanban board with drag/drop + client filters, list, calendar, project overview, My Tasks, global search | Filters are ephemeral; no saved views UI |
| Collaboration | Comments (create/edit/delete), @mentions with a member picker, watcher controls, comment/mention notifications, workspace activity, task activity | Mention/watcher implementation is source-only; no email or push delivery |
| Notifications | In-app bell, read/read-all, per-category preferences, assignment/comment/mention/watcher/role/invitation events, Socket.IO user-room delivery | Source-only; no email/push delivery and no scheduled due-date jobs |
| Reporting | Dashboard and Reports page: filters (project/status/priority), completion trend window (7/30/90 days), project progress, overdue/upcoming/recently completed lists, CSV export | `/reports/completion` and `/reports/workload` still unused; saved report views not implemented |
| Real time | Session-authenticated Socket.IO client; validated task events invalidate React Query caches; workspace subscriptions are membership-checked; comment/notification events and session expiry are handled | Source-only, not deployed; production still serves the 11:44 bundle |
| Search | Task/project/comment search, command palette, status/priority filters | Search page ignores comment results; no date/assignee filters |
| Marketing/legal | Landing, FAQ, Privacy, Terms, Cookies, AUP, DPA, Security | Placeholders for legal entity; no Accessibility Statement |
| Operations | Dockerfile, compose (Postgres only), env validation, structured logs, health endpoints | No CI; no ESLint config; docs empty |

---

## 2. P0 / P1 — correctness and security

### P1-1 Invitation revocation is not scoped to the workspace
Evidence: `server/src/modules/workspaces/workspace.routes.js:200-207`.
`DELETE /workspaces/:workspaceId/invitations/:invitationId` checks ADMIN on `:workspaceId`, then
updates the invitation by id alone. An admin of workspace A who learns an invitation id from
workspace B can revoke it. Impact: cross-tenant denial of invitation; no data disclosure.
Fix: `updateMany({ where: { id, workspaceId, revokedAt: null } })`, 404 when count is 0, and record
`member.invitation_revoked` activity. Status: **fixed in this batch**.

### P1-2 Project PATCH lets any member change status and lead
Evidence: `server/src/modules/projects/project.routes.js:47-58` accepts the full `projectSchema`
at `MEMBER` rank, while archive/restore require `ADMIN` (`:60`, `:66`). A member can mark a project
COMPLETED/ARCHIVED (bypassing the admin-only archive) or set an arbitrary `leadId`.
`leadId` is never checked against workspace membership, so a foreign user id would expose that
user's name and avatar through project includes.
Fix: split the schema — descriptive fields for MEMBER, lifecycle fields (`status`, `leadId`) for
ADMIN — and validate `leadId` is a member of the project workspace on both create and update.
Status: **fixed in this batch**.

### P1-3 Bulk update accepts an assignee from another workspace
Evidence: `server/src/modules/tasks/task.routes.js:281-310`. Tasks are filtered by the caller's
membership, but `assigneeId` is written to every task without verifying that the assignee belongs
to each task's workspace. It also emits no notifications or realtime events.
Fix: resolve each distinct workspace, reject assignees who are not members of all of them (400),
then update. Status: **fixed in this batch** (validation only; notifications remain a P2).

### P1-4 Password reset cannot complete
Evidence: `server/src/modules/auth/auth.routes.js` creates a single-use token; no transport exists
(`server/src/lib/` has no mailer). The UI does disclose "Email delivery requires a configured
provider", but the FAQ still promises an email (`client/src/pages/legal/FAQPage.jsx`, "How do I
reset my password?"). The workflow is therefore misleading and unusable by real users.
Fix: no safe in-app workaround should expose reset tokens. Correct the FAQ copy now; treat email
delivery as an external dependency (SMTP/API provider) requiring a product decision. Status:
**copy fixed; integration blocked on provider**.

### P1-5 Comment box promised mentions that did not exist
Evidence at audit time: `client/src/components/tasks/TaskComments.jsx` placeholder "Use @name to
mention"; no parser or notification producer existed on the server, while preferences already listed
`comment.mention`. The feature was unreachable.
Fix: implement mentions + `comment.mention` notifications as a P2 feature.
Status: **implemented in source** (mention picker, server-side membership validation, preferences and tests); not deployed.

### P1-6 Open redirect/UX bug: invite links lose their destination after login
Evidence: `client/src/routes/ProtectedRoute.jsx` stores `state.from`, but
`client/src/pages/LoginPage.jsx` always navigates to `/`. A signed-out invitee who opens
`/invite/:token` signs in and lands on the dashboard; the invitation is never accepted and the
token is dropped.
Fix: after login/register, navigate to `location.state?.from?.pathname + search` when present.
Status: **fixed in this batch**.

---

## 3. P2 — product gaps

### P2-1 No project editing UI
`ProjectPage` renders "Project settings" as a link to `/settings/workspace`
(`client/src/pages/ProjectPage.jsx:44`), which edits the workspace, not the project. The API
already supports rename, description, colour, status, lead, start/target dates. Fix: project
settings dialog on the project page (permission-aware). Status: **implemented in this batch**.

### P2-2 Saved views are write-only
`SavedView` is created and listed (`workspace.routes.js:221-238`) but has no `createdBy`, no
update/delete routes and no client usage. Every user sees every view; `isShared` has no effect.
Fix: schema migration adding `createdById`, owner-scoped listing, PATCH/DELETE, then a UI control
in the board filter bar. Status: **deferred** (requires a migration; not run against production).

### P2-3 Reports are dashboard-only
`/reports/completion` and `/reports/workload` exist but are unused. There was no date range, no
project/status/priority filter, and no cycle-time/throughput metrics. Fix: add a reports page and a
CSV export. Status: **deployed** on 2026-10-20 at 11:44 UTC — `GET /reports/overview` plus the
`/reports` page. Both the API and the release frontend are live. `/reports/completion` and
`/reports/workload` remain unused because the overview endpoint supersedes them.

Follow-up (source-only, 2026-10-20 12:02 UTC): `/reports/export` now validates the workspace and
project identifiers and the status/priority enums, scopes any project filter to the requested
workspace, and returns a safe `400 VALIDATION_ERROR` for unsupported values. The full server suite
passes (77/77). **Implemented but not deployed**; production still runs the 11:44 build.

### P2-4 Task dependencies cannot be created in the UI
The drawer lists existing blockers and can remove them, but there is no control to add one, even
though `POST /tasks/:taskId/dependencies` validates cycles and project scope.
Status: **implemented in this batch**.

### P2-5 Dead "subtask of" control
`TaskDrawer` renders the parent identifier as a button whose handler is empty
(`client/src/components/tasks/TaskDrawer.jsx`, `/* open parent */`). Status: **fixed**.

### P2-6 No due-date reminders or overdue jobs
Preferences expose `task.dueSoon` and `task.overdue`; nothing schedules or sends them. No job
runner exists. Fix requires a scheduler process and a delivery channel (email/push). Status:
**blocked by infrastructure**.

### P2-7 Watchers/subscriptions were not usable
`TaskWatcher` rows are created for creator and assignee, and preferences mention "watched tasks",
but there was no way to watch/unwatch and comment creation did not notify watchers.
Status: **implemented in source** — watch/unwatch endpoints, watcher state in the task drawer,
auto-watch on assignment/comment, and `comment.created` notifications for watchers. Not deployed.

### P2-8 Client is not real-time
`socket.io-client` was a dependency but never imported. Status: **implemented in source** —
`RealtimeProvider` opens one cookie-authenticated connection, subscribes only to the current
workspace, validates task payloads with Zod, invalidates React Query caches, syncs/closes an open
task drawer, and handles session expiry. The server validates origin, session, workspace membership
and archived state before joining a room, and refreshes authorization periodically.
**Not deployed**; the live 11:44 frontend still requires refreshes.

### P2-9 Search page hides comment results
`/search` returns `comments`, and the command palette renders them, but `SearchPage` only renders
tasks and projects despite the subtitle "Search across tasks, projects and comments".
Status: **deferred** (small UI addition).

### P2-10 Activity feed wording
`DashboardPage` prints raw event types (`task.updated`) instead of human sentences, and `task.moved`
is not a defined event type. Status: **deferred**.

### P2-11 Response for registration reveals existing accounts
Register returns a conflict for an existing email, enabling account enumeration. This is documented
as accepted risk L-04 in the security audit. Fix: neutral response plus verification email, which
again depends on a mail provider. Status: **accepted risk, unchanged**.

---

## 4. P3 — legal, accessibility, polish

- Legal pages contain unresolved placeholders: `[Company legal name]`, `[Registered address]`,
  `[DPO or privacy contact]`, `[Jurisdiction]`, `[Venue/City]`. These must be completed by the
  operator; inventing them would be false. Privacy also mentions attachments and login event logs
  that the product does not implement. Its realtime sync statement now matches the source client,
  although the realtime client is not yet deployed.
- No Accessibility Statement page although the UI aims at WCAG 2.1 AA. Status: **page added**,
  linked from the footer.
- Landing page claims "Roles & permissions ... scoped per workspace and project"; only workspace
  roles are enforced. Status: **copy corrected**.
- `client/src/pages/legal/FAQPage.jsx` promises email reset delivery. Status: **copy corrected**.
- No ESLint configuration, so `npm run lint` fails in both packages. Deferred.
- `docs/ARCHITECTURE.md`, `DEPLOYMENT.md` and `RECOVERY.md` are missing. This document is the first
  of those follow-ups.
- The API is a host process, not the compose `server` service. Any compose-based deployment would
  change topology; document before changing.

---

## 5. Implemented in this batch

Server:

1. Tenant-scoped invitation revocation with 404 on mismatch.
2. Project create/update: lead must be a workspace member; `status`/`leadId` updates require ADMIN,
   while members retain descriptive edits.
3. Bulk update rejects assignees who are not members of every affected workspace.
4. `GET /reports/export` returns a workspace task CSV (member-scoped, RFC 4180 quoting, formula
   injection neutralised).
5. Tests covering 1–4 in `server/tests/feature-gaps.test.js`.

Client:

6. Login and registration honour the protected-route return path, so invite links survive sign-in.
7. Project settings dialog (name, description, status, lead, dates) on the project page.
8. Task drawer: parent task opens; blockers can be added from sibling tasks.
9. CSV export button on the dashboard.
10. Accurate comment, FAQ and landing copy.
11. Accessibility Statement page routed at `/accessibility` and linked in the footer.

Verification for this batch: server suite 68/68, client suite 8/8, client production build
succeeds.

Deployment status: the **server fixes were deployed on 2026-10-20 at 10:40 UTC** by a guarded
API-only restart (pid 2474550 → 2810985). Health, authentication, invitation scoping, project
permissions, bulk assignment and CSV export were verified against the live process; see
`security/SECURITY_AUDIT.md` for the deployment record and rollback. At that point the client
changes remained source-only; they were subsequently published with the Reports batch on
2026-10-20 at 11:44 UTC.

### Reports page batch — deployed 2026-10-20

Server:

1. `GET /reports/overview` with validated `workspaceId`, optional `projectId`, `status`, `priority`
   and `days` (7–90, default 30). Authorization is workspace membership; a project from another
   workspace returns 404.
2. One consistent query scope feeds summary metrics, status/priority distributions, project
   progress, completion trend and the overdue/upcoming/recently-completed lists. A zero-task scope
   returns `completionRate: null` instead of a misleading 0%.
3. Project comparison includes per-project completion and overdue counts; the attention list flags
   projects with overdue work or under 50% completion.
4. Tests in `server/tests/reports.test.js`: metrics and lists, status/priority/project filters,
   empty project, archived-task exclusion, invalid `days`/`status`, cross-workspace project and
   non-member access.

Client:

5. `/reports` page with project, status, priority and completion-window filters; six summary
   cards; completion line chart; status bar chart; priority donut; project progress; attention,
   overdue, upcoming and recently-completed panels.
6. Charts carry text summaries and accessible labels, progress bars expose values, and all six
   status/priority categories are listed numerically so colour is never the only signal.
7. CSV export reuses the deployed export endpoint with the same project/status/priority filters,
   detects an empty result before downloading, and uses the current completion rates only from the
   overview response.
8. Sidebar entry and protected route for `/reports`.
9. Component tests in `client/src/test/ReportsPage.test.jsx` cover populated and empty states.

Verification: server suite **71/71**, client suite **10/10**, production build succeeded to an
isolated output directory. Deployment on 2026-10-20: API pid 2810985 → 2895301 (guarded restart,
`127.0.0.1:5000`, production env unchanged); frontend published by atomically replacing
`client/dist/index.html` with the release index (preview pid 1469698 was not restarted). Public
index is now `9235a659…` referencing `assets/index-DXAHQOPd.js` (`76dc6f75…`) and
`assets/index-CTqpK9Ly.css` (`226f9f49…`); `.well-known/security.txt` is unchanged (`eebbe4a7…`).
Live API checks: 21/21 passed (metrics matched direct database counts for five filter scopes;
invalid filters 400; cross-workspace project/workspace 404; unauthenticated 401; CSV full/filtered/
empty and authorization). Browser checks: login, Reports render with charts and tables, all four
filters, empty state, CSV download (26 rows), task drawer, dashboard, project page, logout and
390/768/1440 responsive layouts. Database row counts after deployment were unchanged (5 users,
2 workspaces, 4 projects, 27 tasks, 3 comments, 10 activity events, 0 invitations); no schema,
migration, PostgreSQL, credential or unrelated configuration change was made.

Remaining browser-console noise is limited to the intentional anonymous `/auth/me` 401 while the
login page probes for a session and a pre-existing `/favicon.ico` 404; there were no JavaScript
exceptions or failed application asset/API requests during Reports use.

### Realtime collaboration batch — source only, not deployed

Server:

1. `server/src/lib/socket.js` replaces auto-joining every user workspace with explicit
   `workspace:subscribe` / `workspace:unsubscribe`. It reuses the HTTP session middleware, rejects
   untrusted origins, requires a live user or session, verifies membership plus non-archived
   workspace state before joining, and periodically reloads the session and rechecks joined rooms.
   Logout, password change/reset and account deletion disconnect affected sockets; revocation emits
   `session:expired` first.
2. `server/src/lib/realtimeEvents.js` defines strict Zod schemas for `task:created`, `task:updated`,
   `task:deleted` and `tasks:bulk_updated`, and publishes sanitized task summaries (no user emails
   or nested user objects). Task create/update, reorder/status/position, archive/restore, duplicate,
   dependency and bulk-update routes emit only after the mutation succeeds; failed mutations do not
   broadcast.
3. `server/tests/realtime.test.js` covers unauthenticated and bad-origin connections, cross-workspace
   and impersonation attempts, arbitrary client broadcasts, room-scoped create/update/status/assign/
   delete/bulk events, silence after failed or unauthorized mutations, and session revocation.
4. `server/tests/auth-security.test.js` remains green, including its membership-only subscription
   expectations.

Client:

5. `client/src/features/realtime/RealtimeProvider.jsx` owns one connection per signed-in user,
   subscribes to the current workspace, validates server events with `client/src/features/realtime/events.js`, invalidates task/project/dashboard/report/search caches, removes deleted task queries,
   refreshes comments and notifications, and handles unauthorized reconnects and session expiry.
6. `TaskDrawer` closes and reports a remotely deleted task, and refreshes title/description when the
   remote version changes unless the user is actively editing that field.
7. Logout clears the React Query cache before clearing the user, so one account's cached data does
   not remain visible to the next.
8. `client/src/test/RealtimeProvider.test.jsx` covers single-handler registration, rerender
   stability, workspace unsubscribe/subscribe, malformed-event rejection, unmount cleanup and
   session expiry.

Verification: server suite **85/85**, client suite **13/13**, isolated production build succeeded to
`/tmp/orbit-client-build` (789 modules; existing chunk-size warning only). No production process,
database row, `client/dist` file or deployment configuration was changed. `npm run lint` remains
blocked repo-wide by the pre-existing missing ESLint 9 flat config; it is not a regression from this
batch.

Deployment status: **source-only**. The live API process (pid 2895301, 11:44 source state) and the
live frontend bundle do not include the realtime server/client changes. The live app still requires
a refresh to see teammate changes; the deployed Reports export fix from 12:02 also remains
source-only.

---

## 6. Recommended order for the next batch

1. Saved views ownership (migration required; plan a dry run and backup).
2. Deploy the realtime server/client and Reports export batches behind the existing guarded
   process, then verify two-browser propagation, revocation, rollback and the public bundle.
3. ~~Watchers and mention notifications, reusing `createNotification` and existing preferences.~~ Implemented in source; include in the next joint server/client deployment.
4. Notification delivery (email) and scheduled due-date reminders — requires provider and scheduler.
5. CI workflow (server tests, client tests, client build) and ESLint flat configs.
6. Report cycle time/throughput and saved report presets once task stage history exists.
7. Complete legal placeholders and align privacy copy with actual processing.

---

## Final source audit — 2026-10-20 (no deployment)

Scope: focused release review of the source-only Reports/CSV hardening and authenticated Socket.IO
realtime batches. No production process was restarted, no database migration or data change was
made, and `client/dist` was not overwritten.

### Defects found and fixed in source

1. **Origin-check bypass:** `server/src/middleware/originCheck.js` previously trusted any
   non-cross-site `Sec-Fetch-Site` value and also trusted `X-Forwarded-Host`. An unapproved Origin
   marked `same-site`, or one paired with a spoofed forwarded host, could pass the allowlist.
   The middleware now requires an allowlisted Origin or a match against the actual `Host`.
2. **Delayed revocation:** removing a member or archiving a workspace left sockets in the room until
   the periodic check. `evictWorkspaceMember()` and `evictWorkspace()` now remove them immediately;
   the periodic revalidation remains as a backstop.
3. **Archived-workspace access:** project and task shortcuts (`getProjectForUser`,
   `getTaskForUser`) did not reject archived workspaces. Direct project/task/export requests now
   return 404 after archiving.
4. **Bulk no-op and version drift:** bulk update accepted an `ids`-only body, emitted a misleading
   no-op event, and did not increment task versions. It now requires at least one mutable field,
   increments `version`, validates the assignee against every affected workspace, and emits exactly
   one event per affected workspace.
5. **Version conflict was a 500:** `updateTask` threw a plain error for optimistic-concurrency
   conflicts. It now returns `409 VERSION_CONFLICT`, and the version check is enforced atomically in
   the update transaction so a race after the initial read cannot overwrite newer data.
6. **CSV formula edge case:** formula neutralisation now also catches leading whitespace before a
   formula sigil. ReportsPage had a duplicated task link in each table row; the duplicate is removed.
7. **Drawer edit safety:** remote title/description refreshes no longer overwrite a focused field,
   and an unfocused field that was not edited now resynchronises to the latest remote value instead
   of writing stale text on blur. A server-initiated disconnect (for example after a password
   change) revalidates `/auth/me` and reconnects once; an invalid session expires normally.

### Verification

| Check | Result |
| --- | --- |
| Server suite | **92 passed / 10 files** |
| Client suite | **15 passed / 6 files** |
| Isolated client production build | 789 modules; success; only chunk-size warning |
| Build output | `/tmp/orbit-client-build-audit`, index `baf27eba…`, JS `754e1455…`, CSS `a5adfaea…` |
| Lint | Blocked by the pre-existing missing ESLint 9 flat config in both packages; unchanged |

Expanded tests cover same-site/X-Forwarded-Host/opaque-Origin spoofing, immediate member eviction, periodic
membership/session revalidation, archived-workspace 404s, atomic version conflicts, dependency
events, multi-workspace bulk event uniqueness and version increments, no events on failed mutations,
CSV validation/empty/filter/formula cases, the Reports export flow, provider reconnect behaviour and
dependency event delivery. Drawer focus/resynchronisation was source-reviewed and included in the
client build.

### Source versus running production

- API process `2895301` started at **11:42:05 UTC** and serves `127.0.0.1:5000`. Current realtime
  and audit source files were created or last written after that time (12:07–12:40), so the running
  process predates these source changes.
- `client/dist/index.html` is still the 11:44 bundle, sha256 `9235a659…`. Its JS bundle contains the
  Reports page/export strings but not `workspace:subscribe`, `session:expired` or
  `tasks:bulk_updated`; the deployed frontend therefore does **not** contain the realtime client.
- Read-only public checks through the tunnel `https://rounds-belong-columbus-problems.trycloudflare.com`:
  index `200`, unauthenticated API routes `401`, and an anonymous Engine.IO WebSocket handshake
  returned `101 Switching Protocols` followed by a valid open packet. This proves the public
  proxy/upgrade path works, but not authenticated realtime authorization or event delivery, because
  no production session or data was used.
- No production user, task, workspace, environment or database row was created or changed during
  these probes. The preview process and tunnel were not restarted.

### Release recommendation

**NOT READY as currently deployed at the time of this source audit — superseded by the production
deployment record below.** The source candidate was ready for a controlled deployment, but the
then-running API and frontend did not contain the audited realtime and report-hardening changes, and
no authenticated production-path verification had been performed. Deployment required publishing
the API and client together, retaining fresh rollback copies, and passing a two-account production
smoke test (create/update/delete propagation, member removal, archive, session expiry and CSV
export) before the release could be called complete. The pre-existing lint-config gap remains a
release-process blocker, not a runtime regression.

Deployment components:

- Server (guarded restart of `node src/server.js`): `lib/socket.js`, `lib/realtimeEvents.js`,
  `middleware/originCheck.js`, `lib/access.js`, `modules/tasks/task.routes.js`,
  `modules/tasks/task.service.js`, `modules/workspaces/workspace.routes.js`,
  `modules/reports/report.routes.js` and the already-source auth/report changes. No database
  migration is required.
- Client: build from `client/` and atomically replace `client/dist`; do not edit the served bundle by
  hand. The current preview process can keep running if the dist replacement is atomic.
- Rollback: retain the currently deployed `client/dist` and copies of every replaced server file
  before the restart. Do not restore old database data; the audited changes add no migration.

---

## Production deployment — 2026-10-20 13:13–13:14 UTC

**Status: SUCCESS.** The audited API and frontend were deployed together. No database migration,
seed, schema change, environment change or credential change was made. PostgreSQL, the preview
process (pid 1469698) and the cloudflared tunnel (pid 1469866) were not restarted.

### Release identity

| Component | Deployed result |
| --- | --- |
| Git baseline | `42a4688d38a6ef5614f97ed05770ea077230f710`; preserved uncommitted working tree; no commit/reset/discard |
| API process | pid **3044146**, `node src/server.js`, cwd `server/`, bound `127.0.0.1:5000`, started `2026-10-20T13:13:35Z` |
| Previous API | pid 2895301, stopped with `SIGTERM`; port release confirmed before restart |
| Frontend index | `baf27ebad93ec0713d50a0dc8a5fe223d30512e3ec78b07acc40a5e1defe4258` |
| JS asset | `assets/index-Blgk-d8m.js`, sha256 `754e1455d61d3814aa4d3b309c095c3f7d1fc34321a747c000745b99811fb6bd`, 980,984 bytes |
| CSS asset | `assets/index-gIwi4Z78.css`, sha256 `a5adfaea23fb5f838776b3a13c81ca8f1e85fce5569fcb85f54f37f77a511bb1`, 51,225 bytes |
| Security contact | `.well-known/security.txt` unchanged, sha256 `eebbe4a74b3b9af59e6603273c0a5ed8ddcc9656425d6dbb62541906e9968a82` |

The frontend was published by copying the new hashed assets first and atomically replacing
`client/dist/index.html`. The previous hashed assets remain in `client/dist` so already-open tabs and
the rollback index keep working; the deployed index references only the new assets.

### Gate and production checks

| Check | Result |
| --- | --- |
| Server suite before restart | **92 passed / 10 files** |
| Client suite before build | **15 passed / 6 files** |
| Fresh isolated production build | 789 modules; success; only the existing chunk-size warning |
| Required client markers | `workspace:subscribe`, `session:expired`, `tasks:bulk_updated`, `/socket.io` present |
| API health after restart | `/health/live` 200; `/health/ready` 200 |
| Public index and assets | index 200; JS 200 `text/javascript`; CSS 200 `text/css`; security.txt 200 |
| Unauthenticated API | 401 |
| Invalid Reports filter (`status=CANCELLED`) | 400 `VALIDATION_ERROR` (previously a 500) |
| Reports overview and CSV | 200, workspace-scoped, valid CSV content type/header |

### Two-account production smoke test

The test used the existing `alice@example.com` account and a temporary invited member in a temporary
workspace. A temporary project/tasks and all test accounts/memberships/invitations were removed
afterwards. **31/31 checks passed:**

- Both authenticated sessions connected and subscribed to the same workspace.
- A non-member could not subscribe to a foreign workspace.
- Task create, update and delete propagated to both accounts.
- Bulk update emitted one `tasks:bulk_updated` event and incremented the task version.
- Reports overview, valid CSV export, invalid-status rejection and CSV formula neutralisation passed.
- Cross-site HTTP mutation and an unapproved socket Origin were rejected.
- Logout emitted `session:expired`, disconnected the socket, and a fresh login/resubscribe succeeded.
- Removing the second member immediately blocked resubscription and prevented further workspace
  events, including a task created after removal.

A separate temporary-workspace archive test passed **12/12 checks**: both accounts were subscribed,
the workspace was archived, resubscription was rejected, and archived project, task and CSV-export
routes returned 404. All temporary rows were then deleted.

### Browser verification

Chrome on the public origin loaded the new bundle, logged in through the UI, rendered the dashboard
and Reports page, retained the cookie session across navigation, opened the realtime WebSocket and
subscribed to the workspace, and logged out with 204. No JavaScript exceptions or unexpected failed
asset/API requests occurred. The expected anonymous `/auth/me` 401 from the login-page session probe
was ignored; `/favicon.ico` was not requested in this run.

Database counts after cleanup returned to the pre-deployment baseline: **5 users, 2 workspaces,
27 tasks, 0 invitations**. No production task/workspace/user content was left behind by the tests.

### Rollback

Verified artifacts are under `/tmp/orbit-deploy-20261020T1313Z/`:

- `rollback/server-src/` and `rollback/api-env.nul` — exact pre-deploy backend source snapshot and
  protected (mode 600) environment snapshot; do not print or copy the environment values.
- `rollback/frontend-dist/` — exact pre-deploy frontend (index `3ebd6cbf…`, JS
  `index-C479joUw.js`, CSS `index-DZ_GyJfc.css`, security.txt).
- `release/` — deployed frontend manifest, candidate server archive and checksums.
- `preflight.txt`, `api-restart.txt`, `frontend-publish.txt`, `smoke.txt`, `archive-smoke.txt` and
  `ui-smoke.txt` — deployment and verification evidence.

Rollback was not required. The old backend snapshot can be restored to `server/src` (the candidate
is retained in `release/server-src.tar.gz`) and restarted with the protected env; the old index and
assets can be copied back over `client/dist` without restarting preview. Do not reset the database.

Lint remains blocked by the pre-existing missing ESLint 9 flat config in both packages; this is a
release-process issue and was not changed by the deployment.
