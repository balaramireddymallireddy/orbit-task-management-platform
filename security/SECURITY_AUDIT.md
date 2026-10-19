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
- Realtime: Socket.IO server initialized; `socket.io-client` is a client dependency but is **not wired** in the client (see P-05).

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

**P-05 Realtime claim overstated (Confirmed, Informational/Functional).** `socket.io-client` is a dependency but no `io()`/`.on()` is present in `client/src`; the Socket.IO server is live but the client never connects. Landing/FAQ "live updates"/realtime wording overstates current behavior.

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
| I-04 | Info | Confirmed | Marketing/FAQ realtime claims overstated; socket client not wired | `client/src` |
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
- Container-root and `NODE_ENV`/`COOKIE_SECURE`/bind-address items require a real deployment to verify, which cannot be done from this host.
