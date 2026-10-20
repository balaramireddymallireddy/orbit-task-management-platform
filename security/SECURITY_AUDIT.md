# Orbit — Security Audit

- **Target:** Orbit full-stack task-management platform (`task-management-platform/`)
- **Date:** 2026-10-19
- **Tester:** OpenMausBot (Ballu's projects), automated + manual source review
- **Authorization:** Owner-authorized internal audit of a private, non-production project. Inspect-only. No destructive tests were performed.
- **Method:** white-box source review + black-box runtime probing on `localhost:5000` and the public Cloudflare tunnel, plus an isolated production-mode instance.
- **Overall rating:** **CRITICAL — not safe to expose.** Authentication fails open (fail-open), and the database is bound to all interfaces with default credentials.

> This report is evidence-based. Line numbers are from the reviewed revision. Every "Confirmed" finding was reproduced; anything inferred is marked **Needs verification**.

---

## A. Scope & Authorization

In scope:
- `server/` — Express API, Prisma schema, seed, Dockerfile, env handling.
- `client/` — React SPA, API client, marketing/legal pages.
- `docker-compose.yml`, `*.env.example`, `.gitignore`.
- Runtime: localhost:5000, localhost:4173/5173 (vite), public trycloudflare tunnel, a second isolated instance on :5099.

Out of scope / not tested:
- The unrelated app tunnelled on :3000.
- Coolify / Traefik host infrastructure.
- Third-party services (no production data, no payments, no email delivery).

Rules followed: no data destruction, no brute force, no exploitation beyond read-only anonymous probes, no touching the bypass toggle.

---

## B. Environment & Methodology

| Item | Value |
|---|---|
| OS | Linux |
| App port | 5000 (`node src/server.js`) |
| DB | PostgreSQL 16, `task_manager`, `postgres/postgres` |
| Served app | vite preview :4173 (proxy `/api` → :5000), vite dev :5173 |
| Public | `https://rounds-belong-columbus-problems.trycloudflare.com` |
| Env (`server/.env`) | `NODE_ENV=development`, `PORT=5000`, `COOKIE_SECURE=false`, `CORS_ORIGIN=http://localhost:5173`, `SESSION_SECRET=dev-local-secret-change-me`, `AUTH_BYPASS_EMAIL=alex@meridian.io` |

Commands used (all read-only): `curl`, `ss -ltnp`, `docker ps`, `npm audit`, `grep`, source reads, and one isolated production-mode boot (`NODE_ENV=production PORT=5099 node src/server.js`) to confirm the bypass is not gated by environment.

---

## C. Architecture & Data Flow

- SPA (React 18, Vite, React Router 6, TanStack Query, axios, socket.io-client) talks to Express `/api/v1`.
- Session auth: `express-session` + `connect-pg-simple` (Postgres), cookie `sid`, httpOnly, SameSite=Lax, 7-day TTL, secure only when `COOKIE_SECURE=true`.
- Passwords: Argon2id. Reset tokens: 32-byte random, stored SHA-256 hashed, 1h expiry, single-use.
- Data access: Prisma ORM exclusively (no raw SQL except `SELECT 1`), Zod validation on inputs.
- Realtime: Socket.IO server plus a session-authenticated SPA client. Connections are origin-checked, workspace rooms require membership and a non-archived workspace, and session/room authorization is revalidated periodically. Implemented in source after this audit date; not yet deployed (see the realtime batch at the end).

---

## D. Authentication

Login/register/reset logic in `server/src/modules/auth/auth.routes.js`.

**Confirmed fail-open bypass (F-01, Critical).** `requireAuth` (`server/src/middleware/auth.js:5-22`) falls back to `getBypassUser()` whenever no valid session exists; `getBypassUser` (`server/src/lib/devAuth.js:12-20`) returns a user purely because `AUTH_BYPASS_EMAIL` is set, with **no `NODE_ENV` guard**, and if the email is not found it returns **the first user by `createdAt`** (`devAuth.js:17`). The successful bypass is then persisted: `req.session.userId = bypass.id` (`auth.js:14`).

Evidence — anonymous request, no cookie:
```
$ curl -s http://localhost:5000/api/v1/auth/me
{"user":{"id":"8609146a-...","name":"Alex Chen","email":"alex@meridian.io",...}}
```
```
$ curl -s http://localhost:5000/api/v1/workspaces
{"workspaces":[{"name":"Meridian", ...}]}
```
An isolated instance started with `NODE_ENV=production` **also** returned `alex@meridian.io` — the bypass is environment-independent.

Repro:
1. `AUTH_BYPASS_EMAIL=alex@meridian.io` in `server/.env` (current state).
2. `curl -s localhost:5000/api/v1/auth/me` with no cookie → authenticated as Alex.
3. Repeat with `NODE_ENV=production` → still authenticated.

Impact: total authentication bypass and full account takeover of the named user (or the earliest user if the email is wrong) for anyone who can reach the port/tunnel. Every mutating endpoint becomes anonymous.

Remediation:
- Gate the bypass on `process.env.NODE_ENV === 'development'` **and** require an explicit opt-in flag; hard-refuse to start if set in production (`throw` at boot).
- Remove the first-user fallback entirely — if the email does not resolve, disable the bypass.
- Do not write `req.session.userId` from the bypass path (it launders an anonymous request into a durable session).
- Add a startup assertion that fails closed when `AUTH_BYPASS_EMAIL` is present and `NODE_ENV !== 'development'`.

Regression test: with `NODE_ENV=production`, an unauthenticated `GET /api/v1/auth/me` must return `401` even when `AUTH_BYPASS_EMAIL` is set.

---

## E. Session Management

**F-01 (continued).** Because the bypass persists a session, it also creates session-fixation exposure — see M-02.

**M-02 Session fixation (Confirmed, Medium).** `register` (`auth.routes.js:34`) and `login` (`auth.routes.js:44`) set `req.session.userId` on the existing session **without** `req.session.regenerate()`. An attacker who can fix a `sid` before login can ride the authenticated session. The bypass path (`auth.js:14`) is a second instance.

Remediation: call `req.session.regenerate()` on login/register/logout before writing identity; use a fresh session ID per privilege change.

**M-03 No session invalidation on credential change (Confirmed, Medium).** `change-password` (`auth.routes.js:73-83`) and `reset-password` (`auth.routes.js:101-117`) update the password but do not destroy other sessions. A stolen session survives a password reset — the primary purpose of a reset.

Remediation: on password change/reset, delete all sessions for that user (e.g., `DELETE FROM session WHERE sess->>'userId' = $1`) and re-establish only the current one.

**I-03 Cookie flags (Informational).** `secure` is `false` and `sameSite` is `lax` in the current env (`app.js:43-45`). Fine for localhost; must be `secure=true`/`sameSite=strict` behind TLS in production. Note the socket session (`socket.js:17`) hard-codes `sameSite:'lax'` regardless of `COOKIE_SECURE`, diverging from the HTTP session.

---

## F. Authorization / IDOR / Tenant Isolation

Generally strong. Centralized helpers in `server/src/lib/access.js` (`getWorkspaceForUser`, `getProjectForUser`, `getTaskForUser`) enforce membership + minimum role, and every task/project/label/comment/report/notification route reviewed calls them with a sensible role. Bulk update re-checks membership per task and excludes GUEST (`task.routes.js:294-300`). Role hierarchy checks prevent privilege escalation on member edits (`workspace.routes.js:94-127`).

**M-01 Broken object-level authorization on user search (Confirmed, Medium).** `GET /api/v1/users/search` (`server/src/modules/users/user.routes.js:9-22`) takes an arbitrary `workspaceId` and returns member names/emails **without verifying the caller is a member of that workspace**. It is guarded only by `requireAuth`. Combined with F-01 (anonymous auth), anyone can enumerate members of any workspace whose UUID they know.

Evidence:
```
# any authenticated (or, currently, anonymous) caller
GET /api/v1/users/search?workspaceId=<any-known-ws>&q=a
# returns name/email of members — no membership check on <workspaceId>
```

Remediation: `await getWorkspaceForUser(workspaceId, req.user.id)` before the query (or filter memberships by the caller's own memberships).

**Notable non-issues (verified safe):**
- Object IDs are UUIDs; task/project/comment/label/notification lookups all re-check ownership.
- `POST /:workspaceId/projects` spreads only Zod-whitelisted fields then sets `workspaceId` explicitly — no mass assignment (`workspace.routes.js:246-256`).
- `by-identifier` resolves then re-checks via `getTaskForUser` (`task.routes.js:59-69`).
- Dependencies are constrained to the same project (`task.routes.js:263`); cycle detection present.

---

## G. Input Validation & Injection

- Zod schemas on all mutating endpoints; unknown keys stripped (no mass assignment).
- **No SQL injection surface:** Prisma parameterizes everything; the only `$queryRaw` is the constant `SELECT 1` (`app.js:57`).
- No `eval`, `new Function`, or `child_process` in `server/src`.
- No file-upload middleware (no `multer`/`busboy`), so no path traversal via uploads; `avatarUrl` is URL-validated (`auth.routes.js:66`).
- Body size capped at 256kb (`app.js:31`).

**L-03 Saved views accept arbitrary JSON (Confirmed, Low).** `filters: z.record(z.any())` (`workspace.routes.js:226`) persists uncontrolled JSON, returned to all workspace members (`workspace.routes.js:216-220`). No stored-XSS today (React escapes), but any future consumer that stringifies/`dangerouslySetInnerHTML`s a filter value inherits a stored-XSS primitive.

Remediation: schema the filter shape explicitly; drop unknown keys; cap depth/size.

---

## H. XSS / Client-side

- No `dangerouslySetInnerHTML`, `innerHTML`, `eval`, or `new Function` anywhere in `client/src` (grep: none).
- Comments/descriptions are rendered as React text (auto-escaped).
- Helmet sets standard security headers on the API (`app.js:26`).

No client-side XSS found.

---

## I. CSRF

**L-02 No CSRF tokens or Origin checks (Confirmed, Low).** State-changing requests rely solely on cookies (`credentials:'include'`, `client/src/lib/api.js`). SameSite=Lax blocks the cookie on cross-site POST/PATCH/DELETE subrequests, which mitigates classic CSRF, but there is no token and no server-side `Origin`/`Referer` validation as defense-in-depth. If `sameSite` is ever weakened or a client is served same-site, CSRF opens.

Remediation: add SameSite=Strict in production; add an `Origin` allowlist check on mutating methods; optionally double-submit CSRF token.

---

## J. SSRF

No server-side URL fetching / webhook outbound calls exist. Not applicable.

---

## K. Secrets & Configuration

**H-02 Weak / default session secret (Confirmed, High).** Current `server/.env` sets `SESSION_SECRET=dev-local-secret-change-me`, and `app.js:39` / `socket.js:14` each fall back to the literal `'dev-only-secret'` if unset — the **same** secret in both places. With a guessable/known secret, session cookies are forgeable (full account takeover without the bypass). Examples ship placeholder secrets (`server/.env.example:5`, `.env.example:5`).

Remediation: require a strong random `SESSION_SECRET` (≥32 bytes) at boot, fail closed if missing/placeholder; never fall back to a literal; rotate the current value.

- `.env` is gitignored (`/.gitignore`) and excluded from the delivered zip. Good.
- No secrets committed to a repo (no git repo present). Good.
- Docker compose hard-codes `POSTGRES_PASSWORD: postgres` and `NODE_ENV: development`.

---

## L. Dependency & Supply Chain

**Server:** `npm audit --omit=dev` → **0 vulnerabilities**.

**M-04 Client moderate advisories (Confirmed, Medium).** `npm audit` (client) → 2 moderate, both `react-router`/`react-router-dom` 6.x:
- GHSA-wrjc-x8rr-h8h6 — open redirect via backslash in `<Link>`/`useNavigate`.
- GHSA-337j-9hxr-rhxg — arbitrary constructor injection via `deserializeErrors()` (SSR hydration; not used by this SPA, so lower practical risk).
Fix is `react-router-dom@7.18.4` (breaking). No production exploit path identified for the SSR advisory; the open-redirect is relevant if untrusted input reaches navigation.

Remediation: plan the v7 upgrade; until then avoid navigation to unvalidated user input.

No lockfile tampering or typosquats observed.

---

## M. Infrastructure & Network Exposure

**H-01 Database exposed on all interfaces with default credentials (Confirmed, High).** `docker-compose.yml` publishes `5432:5432` (`ports: - "5432:5432"`) and hard-codes `postgres/postgres`. `ss -ltnp` shows PostgreSQL listening on `0.0.0.0:5432` and `[::]:5432`. Anyone who can reach the host can connect to the DB with known credentials and read/modify all data, bypassing the app entirely.

Evidence:
```
$ ss -ltnp | grep 5432
LISTEN 0 4096 0.0.0.0:5432 0.0.0.0:*
LISTEN 0 4096 [::]:5432    [::]:*
```

Remediation: bind to `127.0.0.1:5432:5432` (or remove the published port entirely; the app reaches the DB over the compose network); use a strong, secret-managed password; no default creds.

**I-01 Vite host relaxation (Informational).** `client/vite.config.js` sets `host:true` and `allowedHosts:true` for both dev and preview. That is what lets the tunnel reach :4173, but it disables host-header checking (DNS-rebinding surface). Dev/preview only — do not treat as production hosting.

**I-02 Container hardening (Informational).** `server/Dockerfile` runs as root (no `USER`), `NODE_ENV` is `development` in compose. Add a non-root user and set `NODE_ENV=production` for real deploys.

**Port exposure snapshot:** :5000 (API, all interfaces), :4173 (preview), :5173 (dev), :5432 (DB, all interfaces). Only :5000 should be public, and only behind TLS with the auth bypass removed.

---

## N. Logging, Monitoring, Error Handling

- Pino with redaction of `req.headers.cookie`, `authorization`, `*.password` (`logger.js:5`). Good.
- Error handler returns generic 500 with no stack to clients (`errorHandler.js:25-26`); Zod errors are sanitized (`errorHandler.js:11-18`). Good.
- `/health/live` and `/health/ready` are unauthenticated (`app.js:54-62`); `/health/ready` reveals DB reachability. **L-06 (Low)** — acceptable, but restrict `/health/ready` to the orchestrator if the host is public.
- Rate limiting: general 1000/15min; auth 30/15min (`app.js:50-52`). `trust proxy` is set (`app.js:25`), so client IPs are honored behind the tunnel. No per-account lockout.
- No audit log of authentication events (login success/failure) separate from app activity.

---

## O. Data Protection / Privacy / GDPR

- Passwords Argon2id; reset tokens hashed. Good.
- **L-05 Account deletion is broken (Confirmed, Low→Medium for GDPR).** `DELETE /api/v1/auth/account` (`auth.routes.js:119-124`) calls `prisma.user.delete`, but `Task.creatorId` and `Workspace.ownerId` are required relations with **no `onDelete`** default (Prisma defaults to `Restrict`). Deleting a user who created tasks or owns a workspace will raise a foreign-key error → `500`, so a right-to-erasure request cannot complete. (Membership/task-assignee/comment/notification relations do cascade.)

Remediation: define an explicit deletion strategy (reassign or `onDelete: SetNull` for `creatorId`; block/transfer workspace ownership first), then implement a deletion routine that handles owned workspaces.

- Legal pages (`/privacy`, `/terms`, `/cookies`, `/dpa`, etc.) exist with disclaimers and bracketed placeholders; they are templates, not reviewed legal text.

---

## P. Legal & Marketing Accuracy / Product Claims

**P-05 Realtime claim overstated (Confirmed, Informational/Functional — superseded in source).** At audit time `socket.io-client` was a dependency but no `io()`/`.on()` existed in `client/src`; the Socket.IO server was live but the client never connected. The source client is now wired with authenticated, workspace-scoped subscriptions (2026-10-20 realtime batch at the end). The deployed frontend still predates that change.

Other known functional gaps (not vulnerabilities):
- "Saved Views" has an API but no UI.
- `docs/` and top-level `tests/` are empty; `README` is a stub.
- Legal pages still contain bracketed placeholders.

---

## Q. Business Logic & Abuse

- Task identifiers via transactional counter — no collision.
- Optimistic concurrency via `version` (`task.service.js:139-145`).
- Invitations: strong 24-byte token, email-bound acceptance, expiry, revoke (`invitation.routes.js`). Good.
- **L-01 Unauthenticated invitation disclosure (Confirmed, Low).** `GET /api/v1/invitations/:token` (`invitation.routes.js:9-25`) needs no auth and returns invitee **email**, role, and workspace id/name to anyone holding the token. Token entropy is high, so practical risk is low, but it is an unauthenticated PII read.
- **L-04 User enumeration (Confirmed, Low).** Registration returns a distinct conflict for existing emails (`auth.routes.js:31`); login and forgot-password are correctly generic.
- No CAPTCHA/bot protection on register/login (rate limit only).

---

## R. Findings Summary

| ID | Severity | Confidence | Finding | Location |
|---|---|---|---|---|
| F-01 | **Critical** | Confirmed | Auth bypass fails open in all environments; persists a session; first-user fallback | `middleware/auth.js:5-22`, `lib/devAuth.js:12-20`, `lib/socket.js:30-40` |
| H-01 | **High** | Confirmed | Postgres published on 0.0.0.0:5432 with default creds | `docker-compose.yml` |
| H-02 | **High** | Confirmed | Weak/placeholder session secret + literal fallback (shared by API & sockets) | `app.js:39`, `socket.js:14`, `server/.env` |
| M-01 | Medium | Confirmed | `GET /users/search` missing workspace membership check (cross-tenant PII) | `modules/users/user.routes.js:9-22` |
| M-02 | Medium | Confirmed | No session regeneration on login/register (fixation); bypass also writes session | `modules/auth/auth.routes.js:34,44`; `middleware/auth.js:14` |
| M-03 | Medium | Confirmed | Password change/reset does not invalidate other sessions | `modules/auth/auth.routes.js:73-117` |
| M-04 | Medium | Confirmed | react-router 6.x moderate advisories (open redirect; SSR constructor injection) | `client` (npm audit) |
| L-01 | Low | Confirmed | Unauth invitation endpoint discloses invitee email/role/workspace | `modules/workspaces/invitation.routes.js:9-25` |
| L-02 | Low | Confirmed | No CSRF token / Origin check (relies on SameSite=Lax) | `app.js`, `client/src/lib/api.js` |
| L-03 | Low | Confirmed | Saved-view `filters` arbitrary JSON persisted & returned | `modules/workspaces/workspace.routes.js:226` |
| L-04 | Low | Confirmed | User enumeration via registration conflict | `modules/auth/auth.routes.js:31` |
| L-05 | Low→Med | Confirmed | Account deletion fails on FK Restrict (GDPR erasure blocked) | `modules/auth/auth.routes.js:119`, `prisma/schema.prisma` |
| L-06 | Low | Confirmed | Unauthenticated `/health/ready` reveals DB status | `app.js:55-62` |
| I-01 | Info | Confirmed | Vite `allowedHosts:true` (dev/preview DNS-rebinding surface) | `client/vite.config.js` |
| I-02 | Info | Confirmed | Container runs as root; `NODE_ENV=development` in compose | `server/Dockerfile`, `docker-compose.yml` |
| I-03 | Info | Confirmed | Cookie `Secure=false`; socket session hard-codes SameSite=Lax | `app.js:43-45`, `socket.js:17` |
| I-04 | Info | Confirmed | Marketing/FAQ realtime claims overstated; socket client not wired (fixed in source 2026-10-20, not deployed) | `client/src` |
| P-05 | Info | Confirmed | Saved Views API without UI; empty `docs/`, `tests/`; README stub | project-wide |

**Verified safe (defense-in-depth positives):**
- Prisma-only data access, no SQL injection; no `eval`/`child_process`.
- Zod validation on all mutating endpoints; no mass assignment.
- Consistent role-based authorization on tasks/projects/labels/comments/reports/notifications; no IDOR found beyond M-01.
- Argon2id, hashed single-use reset tokens, strong invitation tokens.
- Helmet headers, 256kb body cap, rate limiting with `trust proxy`.
- Pino redaction; generic client-facing errors.
- No client-side XSS sinks.
- Server dependencies: 0 known vulnerabilities.

---

## S. Remediation Plan

**Stop-the-bleed (do before any exposure):**
1. **F-01** — remove `AUTH_BYPASS_EMAIL` from `server/.env` and restart; add a boot-time hard fail if it is set with `NODE_ENV!=='development'`; delete the first-user fallback and the session write.
2. **H-02** — replace `SESSION_SECRET` with a 32+ byte random value; remove the literal fallback in both `app.js` and `socket.js`.
3. **H-01** — bind Postgres to `127.0.0.1:5432` (or drop the published port); replace `postgres/postgres`.

**Short term:**
4. **M-01** — enforce `getWorkspaceForUser` in `/users/search`.
5. **M-02/M-03** — `req.session.regenerate()` on login/register; destroy other sessions on password change/reset.
6. **M-04** — schedule react-router v7 upgrade.

**Hardening / cleanup:**
7. **L-01** require auth on invitation lookup (or strip email); **L-02** Origin check; **L-03** schema saved-view filters; **L-04** generic register conflict optional; **L-05** fix account-deletion FK strategy; **L-06** restrict `/health/ready`.
8. **I-01/I-02/I-03** — non-root container, production `NODE_ENV`, `Secure`+`Strict` cookies, tighten Vite hosts for any non-local serving.
9. **I-04/P-05** — wire the socket client or correct realtime copy; fill `docs/`, `tests/`, README; replace legal placeholders.

**Suggested next command (safe, read-only) to re-confirm the headline issue after any change:**
```
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:5000/api/v1/auth/me
# expected after fix: 401 (currently 200)
```

---

## Verdict

The application logic, authorization model, validation, and password storage are competently built, and the server dependency tree is clean. However, the deployment is **fail-open**: an environment-only auth bypass grants anonymous full access to a real account in every mode (including production), the database is published on all interfaces with default credentials, and the session secret is a public placeholder. **Do not expose this instance publicly until F-01, H-01, and H-02 are fixed.**

---

# Remediation Log — 2026-10-19

All changes below are applied and verified. Test totals: **server 49/49 passing** (6 files), **client 8/8 passing**. Data was preserved exactly: baseline and post-fix counts both `users 5, workspaces 2, projects 4, tasks 27, comments 3, activity 8`.

## Status by finding

| ID | Severity | Status |
|---|---|---|
| F-01 | Critical | **Fixed** — bypass removed entirely; fails closed |
| H-01 | High | **Fixed** — DB bound to `127.0.0.1`; default credentials rotated |
| H-02 | High | **Fixed** — literal fallback removed; startup fails closed on weak/missing secret |
| M-01 | Medium | **Fixed** — `/users/search` enforces membership |
| M-02 | Medium | **Fixed** — session regenerated on register/login |
| M-03 | Medium | **Fixed** — sessions invalidated on password change/reset |
| M-04 | Medium | **Fixed** — `react-router-dom` upgraded 6.27.0 → 7.18.4 (`npm audit`: 0) |
| L-01..L-06, I-01..I-04, P-05 | Low/Info | Not in this change set — see "Remaining" |

## Changes made

**Stage 1 — F-01 authentication bypass**
- Deleted `server/src/lib/devAuth.js`.
- `server/src/middleware/auth.js`: `requireAuth` no longer imports/uses any bypass; missing session → `401`; a session whose user no longer exists is destroyed and returns `401`.
- `server/src/lib/socket.js`: removed the bypass; sockets require a valid session user that still exists; **also fixed a race** where `workspace:subscribe` was registered only after an `await` (early subscriptions were dropped).
- `server/src/server.js`: refuses to boot if `AUTH_BYPASS_EMAIL` is set.
- Removed `AUTH_BYPASS_EMAIL` from `server/.env`.

**Stage 2 — H-02 session secrets**
- Added `server/src/lib/config.js`: validates `DATABASE_URL` and `SESSION_SECRET` (required; ≥32 chars; rejects known placeholders); in production requires `COOKIE_SECURE=true` and forbids `AUTH_BYPASS_EMAIL`. Throws at startup (secret value never logged).
- Added `server/src/lib/session.js`: single shared session middleware used by both HTTP and Socket.IO.
- `server/src/app.js` and `server/src/lib/socket.js`: removed `|| 'dev-only-secret'` fallbacks; use the shared, validated middleware.
- `server/.env`: `SESSION_SECRET` replaced with a 64-char random value (not printed).

**Stage 3 — H-01 PostgreSQL exposure**
- Backed up `docker-compose.yml` → `docker-compose.yml.bak-20261019212003`.
- `docker-compose.yml`: postgres port `5432:5432` → `127.0.0.1:5432:5432`; `POSTGRES_PASSWORD` and the server `DATABASE_URL` now come from `POSTGRES_PASSWORD` in root `.env` (no default); server port also bound to `127.0.0.1`.
- Live container recreated with `docker compose up -d postgres` — **same named volume `task-management-platform_postgres_data` reused**; data verified unchanged.
- Live role password rotated in place with `ALTER USER postgres`; new password stored in root `.env` and `server/.env` only.
- `server/tests/setup.js`: derives test DB credentials from `DATABASE_URL` (no hard-coded default).

**Stage 4 — remaining findings**
- `server/src/modules/users/user.routes.js`: `GET /users/search` now calls `getWorkspaceForUser(workspaceId, req.user.id)`.
- `server/src/modules/auth/auth.routes.js`: `regenerateSession()` on register and login; password change regenerates the current session then calls `invalidateUserSessions(userId)`; reset-password calls `invalidateUserSessions(record.userId)`.
- Added `server/src/lib/sessions.js`: deletes rows from the `session` table for a user (parameterised; tolerates a missing table).
- `client`: `react-router-dom` `^6.27.0` → `^7.18.4`.

**Tests added**
- `server/tests/auth-security.test.js` — anonymous HTTP 401s, mutation rejection, invalid cookie, `AUTH_BYPASS_EMAIL` has no effect, valid login/logout, WebSocket unauthenticated rejection + membership-only subscriptions.
- `server/tests/config.test.js` — fail-closed configuration.
- `server/tests/security-fixes.test.js` — `/users/search` membership, session regeneration, password change/reset invalidation.

## Files modified / added

Modified: `server/src/middleware/auth.js`, `server/src/lib/socket.js`, `server/src/app.js`, `server/src/server.js`, `server/src/modules/auth/auth.routes.js`, `server/src/modules/users/user.routes.js`, `server/tests/setup.js`, `server/.env`, `server/package.json`, `.env.example`, `server/.env.example`, `docker-compose.yml`, `client/package.json`.
Added: `server/src/lib/config.js`, `server/src/lib/session.js`, `server/src/lib/sessions.js`, `server/tests/auth-security.test.js`, `server/tests/config.test.js`, `server/tests/security-fixes.test.js`, `docker-compose.yml.bak-20261019212003`.
Deleted: `server/src/lib/devAuth.js`.

## Tests actually executed and results

| Check | Result |
|---|---|
| Server unit/integration/security suite (`npm test`) | 49 passed / 6 files |
| Client tests (`npm test`) | 8 passed |
| Client production build (`npm run build`) | success (746 modules) |
| `npm audit` server / client | 0 / 0 vulnerabilities |

**Live verification (running on :5000):**

| # | Check | Result |
|---|---|---|
| 1 | Anonymous `GET /api/v1/auth/me` | **401** |
| 2 | Anonymous `GET /api/v1/workspaces` | **401** |
| 3 | Anonymous `POST /workspaces`, `PATCH /tasks/:id`, `DELETE /account` | **401** |
| 4 | Valid register/login, authenticated `GET /auth/me` | **201 / 200 / 200** |
| 5 | Invalid session cookie | **401** |
| 6 | WebSocket unauthenticated / wrong membership | rejected / `{ok:false}` (test) |
| 7 | Cross-workspace `/users/search` | **404** (member: 200) |
| 8 | `5432` listener | `127.0.0.1` only (was `0.0.0.0`) |
| 8b | Old `postgres/postgres` credentials | rejected |
| 9 | Startup without `SESSION_SECRET` | **refuses to start** |
| 10 | Existing tests / build / DB connectivity | pass / pass / healthy |
| 10b | Live DB counts vs baseline | identical (5/2/4/27/3/8) |
| 11 | Resume-builder + coolify containers | healthy, untouched |

## Deployment changes required

- `SESSION_SECRET` is now mandatory and must be ≥32 chars; production additionally requires `COOKIE_SECURE=true`. Update any deployment environment (Coolify/other) accordingly or the API will refuse to start.
- `POSTGRES_PASSWORD` must be provided for `docker-compose.yml`; the port is now localhost-only. Any client that connected from a different host must be moved onto the private network.
- Existing sessions were invalidated by the secret rotation — users must log in again (expected).
- The `docker-compose.yml` `server` service still runs `NODE_ENV=development`; set it to `production` (with `COOKIE_SECURE=true` behind TLS) for real deployments.

## Remaining (not part of the critical/high scope) / manual

- **L-01** unauthenticated `GET /invitations/:token` still discloses invitee email; **L-02** no CSRF token/Origin check; **L-03** saved-view `filters` arbitrary JSON; **L-04** registration user enumeration; **L-05** account deletion still blocked by FK `Restrict` (GDPR erasure); **L-06** `/health/ready` public.
- **I-02/I-03** container still runs as root; cookies `Secure=false` in current dev env.
- **I-01** Vite `allowedHosts:true` remains (dev/preview only).
- **I-04/P-05** Socket.IO client still not wired in the SPA (realtime copy overstated); `docs/`/`tests/` empty; README stub; legal placeholders.
- **Manual decision needed:** the old `postgres:postgres` credential was rotated; if any external tool still uses it, update it. The compose backup file retains no secrets.

---

# Hardening Log — Phase A–D (2026-10-19, second pass)

Scope: reassess the live deployment, investigate the remaining findings, fix the highest-priority confirmed ones with regression tests, and update this report. No production data was deleted, reset or reseeded; the named volume was not touched.

## Phase A — live deployment reassessment

Verified against the running process and host (no secret values printed).

| Check | Result | Evidence |
|---|---|---|
| `SESSION_SECRET` present & valid | **PASS** | 64 chars, passes `loadConfig` validation; API boots |
| `AUTH_BYPASS_EMAIL` absent | **PASS** | not in `server/.env`; server refuses to boot if set |
| `POSTGRES_PASSWORD` configured, no default | **PASS** | compose requires `${POSTGRES_PASSWORD:?…}`; root `.env` supplies it |
| PostgreSQL not public | **PASS** | `5432` listening on `127.0.0.1` only |
| Tunnel serves the corrected app | **PASS** | `cloudflared --url http://127.0.0.1:4173` (preview of rebuilt client, proxies to the fixed API on `:5000`); a second tunnel to `:3000` belongs to an unrelated app |
| Co-resident workloads healthy | **PASS** | coolify stack healthy; resume-builder untouched |
| `NODE_ENV=production` | **FAIL (gap)** | effective `NODE_ENV=development` |
| `COOKIE_SECURE=true` behind HTTPS | **FAIL (gap)** | effective `COOKIE_SECURE=false`, so `sid` is not `Secure` |
| API bound to localhost only | **FAIL (gap)** | `:5000` listens on all interfaces (`*`), not `127.0.0.1` |

The three gaps are configuration decisions for a real deployment; they were **not** changed merely to make checks pass (doing so would require TLS termination and would not be verifiable from this host). They are recorded below as required deployment changes.

## Phase B — remaining findings, confirmed

- **L-01** `GET /api/v1/invitations/:token` (unauthenticated) returned the invitee email, role and workspace. Token is 24 random bytes, so it is a disclosure of a leaked link's contents, not enumerable. **Confirmed.**
- **L-02** No CSRF token or Origin check; the app relied only on `SameSite=Lax` plus JSON content-type preflights. **Confirmed** (defense-in-depth).
- **L-03** Saved-view `filters` accepted `z.record(z.any())` — unbounded arbitrary JSON per member. **Confirmed.** (No client UI uses saved views.)
- **L-04** Registration returns a conflict that reveals whether an email exists. **Confirmed**, left as-is (see below).
- **L-05** `DELETE /api/v1/auth/account` ran a bare `user.delete`; required `Restrict` relations (`Workspace.ownerId`, `Task.creatorId`, `ActivityEvent.actorId`, `WorkspaceInvitation.inviterId`) made it fail. **Confirmed** (500).
- **L-06** `/health/ready` publicly reveals DB reachability. **Confirmed**, accepted (no detail beyond up/down).
- **I-02** `server/Dockerfile` had no `USER`, so the image ran as root. **Confirmed.**
- **I-04/P-05** `socket.io-client` is not imported anywhere in `client/src`; several marketing/legal strings overstated live realtime updates. **Confirmed.**
- **ESLint** 9.39.5 with no `eslint.config.js`; `npm run lint` fails repo-wide. **Confirmed** (dev tooling, not security).

## Phase C — changes made

1. **Cross-site request protection (L-02).** Added `server/src/middleware/originCheck.js`, mounted after the session middleware in `server/src/app.js`. For unsafe methods it rejects `Sec-Fetch-Site: cross-site`, rejects an `Origin`/`Referer` that is neither in `allowedOrigins` nor host-matching, and allows requests with no browser provenance (API clients, tests). `server/src/lib/config.js` now exposes `allowedOrigins` = `CORS_ORIGIN` plus optional `APP_ORIGINS` (documented in both `.env.example` files). Non-browser and same-origin calls are unaffected; the live tunnel keeps working because browsers send `Sec-Fetch-Site: same-origin`.
2. **Invitation privacy (L-01).** Public `GET /invitations/:token` now returns a masked email (`a•••@domain`); role and workspace name remain for the join prompt.
3. **Bounded saved-view filters (L-03).** `filters` is now a bounded schema (≤12 keys; each value a string ≤200 chars, number, boolean, or such an array ≤20).
4. **Account deletion (L-05).** Added `server/src/lib/accountDeletion.js`, used by `DELETE /auth/account`, in one transaction: workspaces the user solely owns are deleted; owned workspaces with other members are transferred to the highest-ranked member (who becomes `OWNER`); remaining `ActivityEvent.actorId`, `Task.creatorId` and `WorkspaceInvitation.inviterId` references are reassigned to the surviving workspace owner; `TaskWatcher` rows are removed; then the user is deleted. Optional relations (`assigneeId`, `leadId`) already `SetNull`; comments/notifications/preferences/reset tokens cascade.
5. **Container user (I-02).** `server/Dockerfile` now `chown`s `/app` and runs as the built-in `node` user. **Not rebuilt/redeployed** (no container rebuild was in scope); applies to the next image build.
6. **Accurate realtime copy (I-04/P-05).** FAQ, landing "under the hood" section and capability bullet now state that workspace-scoped Socket.IO rooms exist in the API while the current web app does not stream updates automatically.

## Tests and verification

| Check | Result |
|---|---|
| Server suite (`npm test`) | **59 passed / 7 files** (was 49; +10 in `tests/hardening.test.js`) |
| Client tests (`npm test`) | **8 passed** |
| Client production build | success — `dist/assets/index-C479joUw.js` |
| Anonymous `GET /auth/me`, `POST /workspaces` | 401 |
| Unsafe request, `Origin: https://evil.example` | **403** |
| Unsafe request, `Sec-Fetch-Site: cross-site` | **403** |
| Unsafe request, browser same-origin (`Sec-Fetch-Site: same-origin` + tunnel Origin) | passes to auth (401) |
| Bogus invitation token | 404 |
| `GET /health/live` | 200 |
| Live DB counts vs baseline | identical `users 5, workspaces 2, projects 4, tasks 27, comments 3, activity 8` |

Regression tests were executed against the isolated `task_manager_test` database; the deletion workflow was exercised only there.

## Required deployment changes (unchanged from before, plus)

- Set `NODE_ENV=production` **and** `COOKIE_SECURE=true` behind TLS, or the API will keep issuing non-`Secure` cookies.
- Bind the API to `127.0.0.1` (or the private network) rather than all interfaces, and keep the reverse proxy/tunnel in front.
- Set `CORS_ORIGIN` (or `APP_ORIGINS`) to the real public origin(s) so the cross-site check matches production traffic.
- Build the hardened `server` image for the non-root user change to take effect.

## Still deferred (documented, not changed)

- **L-04** registration user-enumeration: genericising the conflict would change the client UX and can be addressed with an email-verification flow; left as-is.
- **L-06** public `/health/ready`: reveals only up/down; accepted.
- **ESLint v9**: adding `eslint.config.js` is dev tooling, not security; recommend a separate change once the codebase is lint-clean.
- Container-root remains for a future image rebuild. The `NODE_ENV`, `COOKIE_SECURE` and bind-address items were applied and verified on 2026-10-20 (see below).

## Production configuration deployment — 2026-10-20

**SameSite decision: `Strict` retained.** The invitation flow was tested against the unmodified session middleware with `COOKIE_SECURE=true` and a real session cookie:
the public invitation link renders without a session (`/auth/me` → 401), and the same-origin `POST /invitations/:token/accept` carrying the `SameSite=Strict` cookie returns 201, creates the membership and sets `acceptedAt`. The proposed `SameSite=Lax` change was therefore dropped; `server/src/lib/session.js` is unchanged.

### Applied changes

| File | Change |
|---|---|
| `server/src/server.js` | `const HOST = process.env.HOST \|\| '127.0.0.1'`; `server.listen(PORT, HOST, ...)` |
| `server/.env.example` | documented `HOST=127.0.0.1` |
| `server/.env` | `NODE_ENV=production`, `HOST=127.0.0.1`, `COOKIE_SECURE=true`, `CORS_ORIGIN` and `APP_ORIGINS` set to the live HTTPS origin |
| `server/src/lib/session.js` | **unchanged** (`SameSite=Strict` when `COOKIE_SECURE=true`) |

Backups created before the change (readable, byte-identical; `.env` backup is git-ignored):
`server/src/server.js.bak-20261019234417`, `server/src/lib/session.js.bak-20261019234417`, `server/.env.bak-20261019234417`, `server/.env.example.bak-20261019234417`.

Restart used the guarded procedure (single listener on :5000, user `ubuntu`, cmdline `node src/server.js`, cwd `server/`): pid 1953908 stopped, pid 2474550 started.

### Live verification (public HTTPS tunnel)

| Check | Result |
|---|---|
| API listener | `127.0.0.1:5000` only |
| Running env | `NODE_ENV=production`, `HOST=127.0.0.1`, `COOKIE_SECURE=true`, `PORT=5000` |
| App root through tunnel | 200 |
| Anonymous `GET /auth/me` | 401 |
| Unsafe request, `Origin: https://evil.example` | **403** |
| Same-origin unsafe request | passes origin check, reaches auth (401) |
| Login | 200 |
| Session cookie | `Secure; HttpOnly; SameSite=Strict; Path=/` |
| Authenticated `GET /auth/me` | 200 |
| Logout | 204 |
| `GET /auth/me` after logout | 401 |
| Server suite | **61 passed / 7 files** (includes 2 new invitation-acceptance tests) |
| DB counts | users 5, workspaces 2, projects 4, tasks 27, comments 3, activity 10, invitations 0 |
| Postgres / Coolify | container and volume intact; no changes |

### Rollback (exact backups from this deployment)

```bash
TS=20261019234417
cp -p server/src/server.js.bak-$TS server/src/server.js
cp -p server/src/lib/session.js.bak-$TS server/src/lib/session.js
cp -p server/.env.bak-$TS server/.env
cp -p server/.env.example.bak-$TS server/.env.example
# then run the guarded restart from server/
```

### Caveats

- The public hostname is an ephemeral quick tunnel. If it changes, update `CORS_ORIGIN` and `APP_ORIGINS`, or unsafe same-origin requests will be rejected.
- The API is still a host process; the compose `server` service is not running. The Dockerfile non-root change applies only to a future image build.

---

## API deployment of feature-gap fixes — 2026-10-20 10:40 UTC

**Status: SUCCESS.** API-only restart; frontend, database schema and PostgreSQL were not changed.

- Source baseline: Git `42a4688d38a6ef5614f97ed05770ea077230f710` (working tree unchanged by the deployment; only the running process changed).
- Files deployed: `lib/access.js`, `modules/projects/project.routes.js`, `modules/reports/report.routes.js`, `modules/tasks/task.routes.js`, `modules/workspaces/workspace.routes.js`.
- Process: pid 2474550 → pid 2810985, user `ubuntu`, cwd `server/`, `node src/server.js`, bound `127.0.0.1:5000`, `NODE_ENV=production`.
- Restart method: verified the single listener's pid/cwd/cmdline, `SIGTERM`, waited for the port to free, then the documented `setsid nohup` start with the explicit env values. No other process was touched.
- Tests before restart: **68/68 passed** (8 files, including the seven feature-gap tests).
- Live verification after restart (dedicated throwaway accounts, removed afterwards): health live/ready 200; login, session and logout OK; cross-workspace invitation revoke 404; same-workspace revoke 204; member rename 200; member status change 403; foreign lead rejected on create and update 400; valid member lead 200; bulk cross-workspace assignee 400; bulk valid assignee 200; CSV export 200 with scoped rows and `'=1+1` neutralised; non-member export 404. Production row counts unchanged (5 users, 2 workspaces, 4 projects, 27 tasks, 3 comments, 10 activity, 0 invitations).
- Log after restart: `Server running on port 5000`; no error, exception, connection or denial entries.
- Frontend asset remained `assets/index-C479joUw.js`; no build was run and `client/dist` was not modified.

### Rollback

Pre-deployment copies are at `/tmp/orbit-deploy-20261020104017/rollback/` and alongside each source file as `*.bak-20261020104017` (git-ignored):

```bash
cd server
TS=20261020104017
for f in src/lib/access.js src/modules/projects/project.routes.js src/modules/reports/report.routes.js src/modules/tasks/task.routes.js src/modules/workspaces/workspace.routes.js; do
  cp -p "$f.bak-$TS" "$f"
done
# guarded restart as above
```

Rollback was not needed.

---

## Full-stack deployment of Reports page — 2026-10-20 11:42–11:44 UTC

**Status: SUCCESS.** API and frontend deployed; database schema, PostgreSQL and configuration were
not changed.

### Components and versions

- Source baseline: Git `42a4688d38a6ef5614f97ed05770ea077230f710` with the preserved working-tree
  changes. No commit, reset or discard was performed.
- Backend: `server/src/modules/reports/report.routes.js` now adds authenticated, workspace-scoped
  `GET /reports/overview` (sha256 `1c893a9f…`). The previous route file
  (sha256 `46cf6cea…`, byte-identical to `git show HEAD`) remains at
  `server/src/modules/reports/report.routes.js.bak-20261020104017`.
- Frontend: production build from the current working tree, served by the existing
  `vite preview` on `0.0.0.0:4173` (pid 1469698, not restarted) behind the existing cloudflared
  quick tunnel (pid 1469866). The release index is `9235a659…`, referencing
  `assets/index-DXAHQOPd.js` (`76dc6f75…`, 877,687 bytes) and
  `assets/index-CTqpK9Ly.css` (`226f9f49…`, 51,201 bytes). `.well-known/security.txt` is preserved
  (`eebbe4a7…`).
- The frontend release includes the current Reports page and the other preserved client
  working-tree changes; these were already covered by the full test/build gate. The backend process
  already ran the 10:40 feature-gap fixes; this restart loaded only the new overview route in
  addition to them.
- All components, not only Reports, are identified here so the release contents are unambiguous.

### Process and verification

- Guarded API restart: single listener verified (`pid 2810985`, cwd `server/`, `node src/server.js`,
  `127.0.0.1:5000`, production env); `SIGTERM`; waited for port release; restarted with
  `setsid nohup` and the same explicit production env. New pid **2895301**, bound only to
  `127.0.0.1:5000`. Preview and tunnel were not restarted.
- Pre-deploy tests: server **71/71**, client **10/10**; isolated production build succeeded.
  Bundle contains `/reports`, the Reports page and CSV route; asset paths are root-relative and the
  API base is `/api/v1`; no production API hostname is baked in.
- Health after deployment: `/health/live` 200, `/health/ready` 200.
- Live API verification through public HTTPS: **21/21 checks passed**. Overview matched direct
  Prisma counts for unfiltered, project (Web App 11), status (DONE 7), priority (LOW 5), combined
  filters and 7/90-day windows; distributions, trend, project progress and lists were consistent.
  Invalid `days`/status/priority/project IDs returned 400; cross-workspace project and non-member
  workspace returned 404; unauthenticated overview and export returned 401. CSV export returned 26
  rows, 7 DONE rows, header-only for an empty supported filter, and 404 for a non-member workspace.
  Formula neutralisation remains covered by the passing `feature-gaps.test.js` regression.
- Real-browser verification (Chrome via CDP on the public origin): login, dashboard, Reports
  render with 33 SVGs / 3 accessible chart summaries, all four filters updated metrics and charts,
  empty state and empty-CSV notice appeared, browser-generated CSV contained 26 rows and the
  expected filename, task drawer opened/closed, project page and logout worked, and `/reports` was
  protected after logout. No horizontal overflow at 390, 768 or 1440 px.
- Browser network/JS: no JavaScript exceptions and no failed application asset/API requests during
  Reports use. Chrome retains two pre-existing/expected log entries: the anonymous `/api/v1/auth/me`
  401 while the login page probes for a session, and `/favicon.ico` 404 because the app ships no
  favicon. Neither affects the release bundle.
- Database after deployment: 5 users, 2 workspaces, 4 projects, 27 tasks, 3 comments, 10 activity
  events, 0 invitations — unchanged. No migration, seed, PostgreSQL restart, content edit or
  credential change was performed.

### Rollback (verified copies)

Everything is under `/tmp/orbit-deploy-20261020T1141Z/`:

- `rollback/frontend-dist/` — exact pre-deploy `client/dist` backup (index
  `3ebd6cbf…`, JS `index-C479joUw.js`, CSS `index-DZ_GyJfc.css`, security.txt).
- `rollback/report.routes.js` — previous backend route (sha256 `46cf6cea…`).
- `backend-live/` — snapshot of `server/src` with the previous route restored, plus checksums.
- `release/` — deployed frontend build, new route copy, server source archive and manifests.
- `rollback/security-docs.tar.gz` — pre-deployment audit documents.

Frontend rollback (no preview restart needed):

```bash
rm -rf client/dist
cp -a /tmp/orbit-deploy-20261020T1141Z/rollback/frontend-dist client/dist
```

Backend rollback (then guarded restart as above):

```bash
cp -p /tmp/orbit-deploy-20261020T1141Z/rollback/report.routes.js \
  server/src/modules/reports/report.routes.js
```

Rollback was not required. Database data is not part of rollback and must not be reset.

### Remaining risks

- The legacy `/reports/export` route's enum-validation gap is fixed in source (2026-10-20 12:02
  UTC): unsupported `status`/`priority` values now return a safe `400 VALIDATION_ERROR`, and
  `workspaceId`/`projectId` are validated and workspace-scoped. The full server suite passes
  (85/85). **The fix is not deployed**; production still runs the 11:44 build, where
  `status=CANCELLED` returns 500.
- The public hostname remains an ephemeral quick tunnel; changing it requires updating
  `CORS_ORIGIN`/`APP_ORIGINS`.
- The older hashed assets remain in `client/dist` so already-open tabs and rollback links keep
  working; they are unreferenced by the new index.

---

# Realtime collaboration hardening — source only (2026-10-20)

Scope: add authenticated, workspace-scoped realtime collaboration to the source tree without
touching the live API process, database, preview/tunnel or `client/dist`. **Nothing in this batch
is deployed.** Production remains on the 11:44 frontend and the API process started at 11:44, which
does not contain these files.

## Threat model addressed

- **Unauthenticated sockets:** the Socket.IO handshake now reuses the same `express-session`
  middleware as HTTP. Missing, invalid, expired or deleted-user sessions are rejected before
  `connection`; failures carry only `{ code: 'UNAUTHORIZED' }`.
- **Cross-origin socket hijacking:** Socket.IO checks `Origin` against `config.allowedOrigins`
  (the same `CORS_ORIGIN`/`APP_ORIGINS` list used by HTTP). Unknown origins are refused. Requests
  with no `Origin` still require a valid session cookie, which browsers cannot attach cross-site.
- **Cross-workspace subscription / IDOR:** `workspace:subscribe` accepts only a UUID, reloads the
  session, then checks a live `WorkspaceMembership` row and rejects archived workspaces. The client
  supplies only a workspace id; it cannot assert a user id, role or room name. Supplying another
  user's id in the handshake has no effect.
- **Automatic over-subscription:** the previous implementation joined every workspace for the user
  at connect time. It now joins nothing until `workspace:subscribe` succeeds, and
  `workspace:unsubscribe` leaves explicitly.
- **Privilege revocation:** every 60 seconds (`SOCKET_SESSION_CHECK_MS`, floor 1000 ms) each socket
  reloads its server session and rechecks all joined workspace memberships, leaving rooms whose
  membership disappeared or whose workspace was archived. Invalid sessions receive
  `session:expired` and are disconnected. Logout, password change, password reset and account
  deletion also disconnect the affected session or user immediately; reset/account deletion emit
  `session:expired` first.
- **Forged events:** clients cannot publish task events. There is no `task:*` inbound listener; an
  emitted client event is ignored. Server emitters validate their payload with strict Zod schemas.
- **Data minimisation:** task broadcasts contain only id, identifier, title, status, priority,
  projectId, assigneeId, version and updatedAt. They exclude description, user objects and email
  addresses; change objects contain only changed field names and `from`/`to` values.
- **Stale cache exposure:** logout clears the React Query cache before clearing the user. A deleted
  task's query is removed, and remote version changes do not overwrite a field the user is actively
  editing.

## Verification

| Check | Result |
|---|---|
| Server suite (`npm test`) | **85 passed / 10 files** (was 77; +8 realtime) |
| Client suite (`npm test`) | **13 passed / 6 files** (was 10; +3 realtime provider) |
| Client production build to isolated `/tmp/orbit-client-build` | success, 789 modules |
| Unauthenticated / bogus-cookie socket | rejected (`connect_error`) |
| Disallowed socket `Origin` | rejected; allowed origin connects |
| Member subscribing to own workspace | `{ ok: true }` |
| Member subscribing to a foreign workspace | `{ ok: false }` |
| Client impersonation via handshake `userId` | no privilege; own membership still enforced |
| Invalid workspace id | `{ ok: false, code: 'INVALID_WORKSPACE' }` |
| Client-emitted fake `task:created` | no broadcast to any client |
| Create / title / status / assignee / delete | received only by workspace members, after HTTP 2xx/204 |
| Failed validation / foreign-workspace mutation | no realtime event |
| Bulk update | one `tasks:bulk_updated` per affected workspace |
| Outsider in another workspace | received zero task events |
| Revoked server session | `session:expired`, then disconnect |
| Duplicate client listeners after rerender | none; all handlers removed on unmount |
| Lint | blocked by pre-existing missing ESLint 9 flat configs; not a regression |

No production health probe, API request, database query, process signal, file copy or preview/tunnel
action was performed as part of this batch. `client/dist` was not written; `git status` still shows
the pre-existing working-tree changes plus the new realtime files.

## Residual risks / deployment requirements

- The realtime server and client must be deployed together: the deployed frontend never opens a
  socket, and the deployed server still uses the old auto-join behaviour and incompatible event
  payloads. Deploying only one side would either show no live updates or expose the old room
  behaviour.
- `CORS_ORIGIN`/`APP_ORIGINS` must include every real browser origin (including the current tunnel)
  or socket handshakes will be refused. They already gate HTTP writes.
- Socket.IO does not inherit the Express HTTP rate limiter for custom events. An authenticated
  member could emit repeated `workspace:subscribe` calls and cause database reads. The per-socket
  authorization interval is bounded, but a dedicated event rate limit is a sensible follow-up.
- The 60-second revalidation interval means a removed member may receive events for up to a minute
  before being removed from the room; logout/password/session revocation is immediate.
- Multi-instance deployments need a shared Socket.IO adapter (for example Redis). The current host
  runs a single API process, so the in-memory adapter is sufficient today.
- No production deployment, restart, migration or rollback was performed. The existing Reports
  export source-only fix also remains undeployed.

---

# Final source security audit — 2026-10-20 (no deployment)

This section supersedes the counts and residual-risk statements in the earlier realtime batch. It
records a source-only audit of the combined Reports/CSV and Socket.IO work. No production process
was restarted, no database migration or data change was made, and `client/dist` was not written.

## Findings repaired in source

| Finding | Repair | Regression evidence |
| --- | --- | --- |
| `originCheck` trusted any non-cross-site `Sec-Fetch-Site` and `X-Forwarded-Host`; opaque Origins were treated as non-browser clients | Accept only an allowlisted Origin or the actual request Host; reject an unparseable Origin, and do not trust a spoofed same-site header or forwarded host | `hardening.test.js`: unapproved same-site, `Origin: null`/malformed and spoofed forward-host requests return 403 |
| Removed members and archived workspaces remained in socket rooms until the next interval | `evictWorkspaceMember` / `evictWorkspace` immediately leave the room after membership deletion or archive | `realtime.test.js`: room membership is false synchronously after HTTP revocation/archive |
| Archived workspaces were still reachable through project/task routes | `getProjectForUser` / `getTaskForUser` reject archived workspace rows as 404 | `feature-gaps.test.js`: project, task, task mutation, project creation and CSV export all return 404 after archive |
| Bulk update accepted a no-op body, skipped version increments and could emit duplicate or misleading events | Require a mutable field, validate assignee membership across all affected workspaces, increment `version`, group task ids by workspace and emit one event each | `realtime.test.js`: exactly two events for a two-workspace bulk update, no duplicates, both versions +1; `feature-gaps.test.js`: empty and foreign-assignee bodies return 400 |
| Optimistic concurrency conflict was returned as a generic 500 and was not atomic | Throw `409 VERSION_CONFLICT`; apply `updateMany` with the expected version inside the transaction and fail on `count === 0` | `feature-gaps.test.js`: a write that became stale after the initial read is rejected and leaves the newer title/version intact |
| CSV formula protection missed leading whitespace | Neutralise a formula sigil after leading whitespace | `feature-gaps.test.js`: `=`, `+`, `-` and `@` payloads are apostrophe-prefixed; invalid/empty/filter cases pass |
| Client drawer could write stale text after a remote update while a field was focused | Track focus and dirty state; unfocused/unedited fields resynchronise rather than patching old text | Source review; client test suite/build pass |
| Server-initiated socket disconnect left the UI stale | Revalidate `/auth/me` once and reconnect; expire the session when the revalidation is rejected | `RealtimeProvider.test.jsx`: server disconnect triggers reauthentication, resubscription and no duplicate handler |

## Verification evidence

- Server suite: **92 passed / 10 files** (`npm test`), including 10 realtime tests and 15
  feature-gap tests. Test databases are isolated via `server/tests/setup.js`; no production data was
  touched.
- Client suite: **15 passed / 6 files** (`npm test`).
- Isolated build: `vite build --outDir /tmp/orbit-client-build-audit`, 789 modules, success. Index
  `baf27eba…`, JS `754e1455…`, CSS `a5adfaea…`; only the pre-existing chunk-size warning.
- Lint: both packages still fail before linting because ESLint 9 finds no flat config. This is
  pre-existing and was not migrated as part of this audit.

## Production-path evidence and limits

- API pid `2895301` started at **11:42:05 UTC** on `127.0.0.1:5000`; the audited source changes are
  later than that start time, so the running process does not include them.
- `client/dist/index.html` remains the 11:44 bundle, sha256 `9235a659…`. Its JS bundle contains
  Reports/export strings but not the realtime event names or `workspace:subscribe`; the deployed
  frontend has no realtime client.
- Read-only public probes over the existing tunnel returned index `200`, unauthenticated API
  `401`, and an anonymous Socket.IO WebSocket upgrade `101` with a valid Engine.IO open packet.
  This validates the public reverse-proxy/WebSocket path only. It does **not** prove the new
  authenticated socket authorization, room membership, event delivery or revocation behavior.
- No production credentials, users, tasks, workspaces, environment values or database rows were
  used or changed. The preview process, tunnel and API were not restarted.

## Residual risks / deployment prerequisites

- Deploy the server and client together. A client-only release has no server room support; a
  server-only release leaves the SPA without a socket client.
- The running API predates the source fixes and must be restarted in a guarded deployment to load
  them. Keep the existing rollback copies and do not reset the database.
- Run an authenticated two-account smoke test after deployment: create/update/delete propagation,
  cross-workspace non-delivery, member removal, workspace archive, session revocation and CSV
  export. Anonymous handshake success is not a substitute.
- `CORS_ORIGIN` and `APP_ORIGINS` must include every browser origin. The origin check now relies on
  the actual Host rather than trusting forwarded headers.
- Socket custom events still lack a dedicated rate limit, and a multi-instance deployment needs a
  shared Socket.IO adapter. The current host is a single API process.
- The ESLint 9 configuration gap remains a release-process blocker.

## Recommendation

**NOT READY as currently deployed at the time of this source audit — superseded by the production
deployment record below.** The source candidate passed its server/client suites and isolated build,
and the identified security defects were repaired, but the then-deployed API/frontend did not contain
the audited changes and the authenticated production path was unverified. The required guarded joint
deployment, rollback copies and two-account smoke test were completed in the deployment record below.

Deployment checklist used: restart the API only after copying every replaced server source file for
rollback; build the client and atomically replace `client/dist`; keep the previous dist and server
copies; run the server/client suites and isolated build again; then perform an authenticated
two-account smoke test over the public origin. No database migration was part of this release.

---

# Production deployment — 2026-10-20 13:13–13:14 UTC

**Status: SUCCESS.** This supersedes the source-only limitation and recommendation above. The
audited API and frontend were deployed together without a database migration, seed, schema,
environment, credential, PostgreSQL, preview or tunnel change.

## Release and process

- Git baseline `42a4688d38a6ef5614f97ed05770ea077230f710`; the preserved uncommitted working tree
  was not committed, reset or discarded.
- Old API pid 2895301 was verified as the single `127.0.0.1:5000` listener, sent `SIGTERM`, and the
  port release was confirmed. New API pid **3044146**, `node src/server.js`, cwd `server/`, bound only
  to `127.0.0.1:5000`, started at `2026-10-20T13:13:35Z` with the same protected production env.
- Deployed frontend index `baf27eba…` references JS `assets/index-Blgk-d8m.js` (`754e1455…`,
  980,984 bytes) and CSS `assets/index-gIwi4Z78.css` (`a5adfaea…`, 51,225 bytes).
  `.well-known/security.txt` remains `eebbe4a7…`.
- Preview pid 1469698 and cloudflared pid 1469866 were not restarted. The previous hashed assets
  remain available for already-open tabs and rollback; the new index references only the new assets.

## Security verification

| Check | Result |
| --- | --- |
| Server suite | **92 passed / 10 files** |
| Client suite | **15 passed / 6 files** |
| Fresh isolated build | 789 modules; success; chunk-size warning only |
| API health live/ready | 200 / 200 |
| Public index, JS, CSS, security.txt | 200 / 200 / 200 / 200 |
| Unauthenticated protected API | 401 |
| Cross-site HTTP mutation | 403 |
| Unapproved socket Origin | rejected |
| Foreign-workspace socket subscription | `{ ok: false }` |
| Archived workspace subscription | `{ ok: false }` |
| Logout session revocation | `session:expired`, socket disconnected |
| Removed member | immediate room eviction; no further events; resubscribe denied |
| Archived project/task/export | 404 |
| Invalid Reports/CSV status | 400 `VALIDATION_ERROR` |
| CSV formula neutralisation | `'=1+1` present |
| Browser realtime client | WebSocket opened; `workspace:subscribe` observed |
| Browser JS/network | no exceptions or unexpected failures |

The two-account smoke test passed 31/31 checks and covered create/update/delete propagation, bulk
event uniqueness and version increments, cross-workspace isolation, origin rejection, logout/expiry,
re-login and immediate member-removal eviction. A separate archive test passed 12/12 checks. The
existing `alice@example.com` account plus temporary workspace/accounts were used; every temporary
row was deleted, and the database returned to **5 users, 2 workspaces, 27 tasks, 0 invitations**.

Chrome on the public origin loaded and logged into the new bundle, rendered dashboard and Reports,
retained the cookie session, opened the realtime WebSocket and subscribed. The intentional anonymous
`/auth/me` 401 session probe was the only excluded console noise; there were no JavaScript exceptions
or unexpected failed application requests.

## Rollback evidence

`/tmp/orbit-deploy-20261020T1313Z/` contains:

- `rollback/server-src/` — exact pre-deploy backend source snapshot.
- `rollback/api-env.nul` — protected mode-600 environment snapshot; never print or publish it.
- `rollback/frontend-dist/` — exact pre-deploy frontend (index `3ebd6cbf…`, JS
  `index-C479joUw.js`, CSS `index-DZ_GyJfc.css`, security.txt).
- `release/` — candidate server archive, deployed frontend and manifests.
- Deployment logs and evidence: `preflight.txt`, `api-restart.txt`, `frontend-publish.txt`,
  `smoke.txt`, `archive-smoke.txt`, `ui-smoke.txt`.

Rollback was not required. Restore the old frontend files over `client/dist` without restarting
preview; restore the old backend source (candidate retained in `release/server-src.tar.gz`) and
perform the guarded restart with the protected env. Database rollback is neither needed nor
permitted.

## Remaining risks

- Socket custom events still lack a dedicated rate limit, and a multi-instance deployment needs a
  shared Socket.IO adapter. The current deployment is a single API process.
- The 60-second revalidation interval remains a backstop; explicit logout/removal/archive paths are
  immediate and were verified.
- The public hostname is still an ephemeral quick tunnel; changing it requires updating
  `CORS_ORIGIN`/`APP_ORIGINS`.
- ESLint 9 flat config is still missing in both packages; lint remains a release-process blocker but
  did not affect this runtime deployment.


---

# Notification, watcher and mention batch — 2026-10-20 (source-only)

**Status: implemented and verified in source; NOT deployed.** No production process, frontend,
database row, schema, migration, environment value, tunnel or storage was changed. The running API
and frontend remain the 13:13 UTC release. No database migration is required for this batch because
the existing `TaskWatcher`, `Notification` and `NotificationPreference` models already support it.

## Security properties

- **Tenant-scoped watchers:** `GET/POST/DELETE /tasks/:taskId/watch*` call `getTaskForUser` before
  reading or changing state, so non-members receive `404` and archived workspaces stay inaccessible.
  Task detail returns only the caller's watcher row rather than the full watcher list.
- **Mention authorisation:** mention tokens are untrusted input. The server extracts UUIDs, then
  resolves them against `WorkspaceMembership` for the task's workspace before creating any
  notification. Valid tokens are rewritten to the member's current display name, preventing a
  spoofed label; a forged token for an outsider is reduced to plain text and never notified.
- **Recipient minimisation:** comment authors never notify themselves; mentioned users receive a
  mention instead of a duplicate watcher notification; only current workspace members who watch the
  task, plus validated mentions, receive comment alerts. Preferences are checked server-side by
  `createNotification`.
- **Removed-member cleanup:** removing a workspace member deletes their watcher rows for that
  workspace in the same transaction as the membership. Comment delivery also re-checks current
  membership, so a stale watcher row cannot disclose new comments to a removed member.
- **Notification ownership:** list, read and read-all remain scoped to `req.user.id`; marking another
  user's notification read returns `404`. Regression tests cover this IDOR case.
- **No HTML injection:** mention bodies are stored as plain text and rendered through React text
  nodes (`MentionText`); nothing uses `dangerouslySetInnerHTML`. Notification bodies are plain text.
- **Bounded input:** comment bodies keep the existing 5,000-character limit and the general API rate
  limiter remains in force. Watcher writes are idempotent (`createMany`/`upsert`), and mention
  extraction de-duplicates UUIDs.

## Verification

- Server suite: **103 passed / 11 files**, including 10 new watcher/mention/notification tests and a
  `notification:new` user-room delivery test in the realtime suite.
- Client suite: **24 passed / 8 files**, including mention parsing/rendering/autocomplete and
  notification-bell interaction tests.
- Fresh isolated production build to `/tmp/orbit-notifications-build`: **792 modules**, success;
  existing chunk-size warning only. `client/dist` was not written.
- `npm run lint` remains blocked by the pre-existing missing ESLint 9 flat configs in both packages;
  this is not a regression from this batch. No repository-wide lint migration was attempted.

## Residual risks

- No email/push transport or scheduler exists, so `task.dueSoon` and `task.overdue` preferences still
  have no producer. This batch intentionally does not fabricate a delivery channel.
- Bulk assignment can fan out one notification per affected task (up to the existing 200-id limit).
  This is acceptable for the current single-process deployment but should be grouped or rate-limited
  before very large bulk operations.
- Notification lists remain capped at 50 newest items with no pagination or retention job. A future
  retention policy should be defined before notification volume grows.
- Multi-instance deployments still require a shared Socket.IO adapter; notification user rooms are
  currently local to the single API process.
