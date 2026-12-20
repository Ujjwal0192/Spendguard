# SpendGuard

Expense approval workflow: employees submit claims, a policy engine flags problems, managers approve up to a limit, finance approves above it and reimburses. Every change is audited.

**What the engineering is about:** two concurrent-safety guarantees proven by tests on a real database (one winner when 50 people decide the same claim; one accepted claim when identical submits arrive together), server-side refresh-token rotation with replay detection, a database-enforced append-only audit log, and a query shape chosen from EXPLAIN output.

## Status: what is verified

| Verified here | Not verified here |
|---|---|
| 41 automated tests pass on real MySQL **8.0.46** (unit, lifecycle, RBAC, policy boundaries, concurrency, auth, rate limits, audit triggers) | Docker Compose and the `api` Dockerfile (no Docker in the build sandbox) |
| Concurrency tests fail when the locks are removed (mutation-checked) | MySQL 8.4 specifically (compose pins 8.4; schema uses nothing newer than 8.0) |
| Frontend builds (`vite build`) | Frontend clicked through in a browser |
| 3-run benchmark on 50,000 seeded claims | Multiple API instances, or load beyond 50 parallel requests |

## Stack

React + Vite + Tailwind, Node 22 + Express 5, MySQL 8.x (InnoDB), JWT, Zod, bcryptjs, mysql2, express-rate-limit, helmet.

## Run locally

Needs Node 22+, Docker (or any MySQL 8.x), and `openssl` (for the secret).

```bash
cp .env.example .env
# edit .env: set MYSQL_* passwords, SEED_DEMO_PASSWORD, and
openssl rand -hex 32        # paste the output as JWT_ACCESS_SECRET

docker compose up -d mysql  # wait until `docker compose ps` shows (healthy)

cd backend
npm install
npm run db:apply            # idempotent; compose also applies it on first boot
npm run seed                # departments, policy rules, 6 demo users
npm start                   # http://localhost:8080/api/v1/health
```

In a second terminal:

```bash
cd frontend
npm install
npm run dev                 # http://localhost:5173 (proxies /api to :8080)
```

Without Docker: point `MYSQL_*` at any MySQL 8.x, and start it with `--log-bin-trust-function-creators=1` (see Troubleshooting).

### Demo accounts

Password is whatever you set as `SEED_DEMO_PASSWORD`.

| Email | Role | Department |
|---|---|---|
| alice.eng@company.test, bob.eng@company.test | Employee | Engineering |
| carol.sales@company.test | Employee | Sales |
| manager.eng@company.test | Manager | Engineering |
| manager.sales@company.test | Manager | Sales |
| finance@company.test | Finance | Finance |

## Environment variables

| Variable | Default | Notes |
|---|---|---|
| `NODE_ENV` | `development` | `production` makes the refresh cookie `Secure` (needs HTTPS) |
| `PORT` | `8080` | |
| `LOG_LEVEL` | `info` | `debug`, `info`, `warn`, `error` |
| `CORS_ORIGIN` | `http://localhost:5173` | Comma-separated list |
| `TRUST_PROXY` | `0` | Set to the number of proxies in front of the API |
| `MYSQL_HOST/PORT/DATABASE/USER/PASSWORD` | host `127.0.0.1`, port `3306` | database, user, password required |
| `MYSQL_POOL_SIZE` | `20` | |
| `MYSQL_ALLOW_PUBLIC_KEY_RETRIEVAL` | `false` | Dev only. Use TLS in production |
| `JWT_ACCESS_SECRET` | none | Required, 32+ characters |
| `ACCESS_TOKEN_TTL_MIN` / `REFRESH_TOKEN_TTL_DAYS` | `15` / `7` | |
| `MANAGER_APPROVAL_LIMIT` | `5000` | Above this, a manager approval escalates to finance |
| `RATE_LIMIT_IP_PER_MIN` | `300` | Per IP, all routes |
| `RATE_LIMIT_LOGIN_PER_MIN` | `10` | Per IP + email |
| `RATE_LIMIT_WRITE_PER_MIN` | `30` | Per user, claim create and submit |
| `RATE_LIMIT_DECISION_PER_MIN` | `60` | Per user, approvals |
| `RATE_LIMIT_EXPORT_PER_MIN` | `5` | Per user, CSV export |
| `SEED_DEMO_PASSWORD` | none | Used by `npm run seed` and the tests. Quote it if it contains `#` |

## API (all under `/api/v1`)

Success: `{ "data": ... }`. Failure: `{ "error": { "code", "message", "details?", "requestId" } }`.

| Method and path | Who | Body / query | Result |
|---|---|---|---|
| `GET /health` | public | | status, database latency (503 if DB down) |
| `POST /auth/login` | public | `{ email, password }` | `{ accessToken, user }` + HttpOnly refresh cookie |
| `POST /auth/refresh` | cookie | header `X-Requested-With: XMLHttpRequest` | new access token, rotated cookie |
| `POST /auth/logout` | cookie | same header | 204, token family revoked |
| `GET /auth/me` | any | | `{ user }` |
| `GET /claims/policy-rules` | any | | category limits |
| `GET /claims` | any | `status, category, q, from, to, limit<=100, cursor` | `{ items, nextCursor }`. Employee: own. Manager: department. Finance: all. `q` is a claim code (`EXP-000123`) or a merchant prefix |
| `POST /claims` | any | `{ title, merchantName, category, amount, expenseDate, receiptUrl?, action: "DRAFT" or "SUBMIT" }` | 201 `{ claim }` |
| `GET /claims/:id` | owner, same-department manager, finance | | claim + `history` |
| `PATCH /claims/:id/submit` | owner | | draft submitted, 409 if not a draft |
| `GET /approvals/queue` | manager, finance | `limit, cursor` | claims waiting for that role |
| `PATCH /approvals/:id/decision` | manager, finance | `{ decision: "APPROVE" or "REJECT" or "REIMBURSE", remarks? }` | updated status |
| `GET /reports/summary` | manager, finance | | totals by status, approved spend by category |
| `GET /reports/export.csv` | manager, finance | `status?, category?` | up to 5,000 rows, formula-safe |

Common errors: `400 VALIDATION_ERROR`, `401 AUTH_REQUIRED | INVALID_TOKEN | INVALID_CREDENTIALS | REFRESH_TOKEN_REUSED`, `403 FORBIDDEN_ROLE | FORBIDDEN_DEPARTMENT | SELF_APPROVAL_FORBIDDEN | CSRF_HEADER_REQUIRED`, `404 CLAIM_NOT_FOUND`, `409 STATE_CONFLICT`, `429 RATE_LIMITED`, `503 TRY_AGAIN`.

## Tests, plans and benchmark

```bash
cd backend
npm test          # 41 tests, real MySQL; needs the seed data
npm run explain   # EXPLAIN for every hot query (run ANALYZE TABLE expense_claims; first)
npm run benchmark # seeds 50,000 claims, 3 runs, prints a median table
```

`npm run seed:bench` adds the 50,000 benchmark rows alone; `node scripts/seed.mjs --clean-bench` removes them.

## Production run

```bash
cd backend
npm ci --omit=dev
NODE_ENV=production node src/server.js     # env vars from your process manager, not a file
```

Checklist: HTTPS in front (cookies are `Secure`), `TRUST_PROXY` set, MySQL over TLS (turn off `MYSQL_ALLOW_PUBLIC_KEY_RETRIEVAL`), a 32+ character random `JWT_ACCESS_SECRET`, a database user limited to `SELECT, INSERT, UPDATE, DELETE` (and only `SELECT, INSERT` on `audit_logs`), a process supervisor to restart on crash, `npm run build` in `frontend` and serve `dist/` from a static host or the same proxy. With more than one API instance, move rate limiting to a Redis store. The `api` service in `docker-compose.yml` (`docker compose --profile app up`) is provided but untested.

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| `Invalid environment configuration` at start | A required variable is missing, or `JWT_ACCESS_SECRET` is under 32 characters |
| Seed says the demo password is too short, but `.env` looks right | dotenv cuts unquoted values at `#`. Quote it: `SEED_DEMO_PASSWORD="Demo#Pass2026"` |
| `ER_BINLOG_CREATE_ROUTINE_NEED_SUPER` on `db:apply` | Start MySQL with `--log-bin-trust-function-creators=1` (compose already does), or run the schema as root |
| `caching_sha2_password ... RSA public key` | Check the password first. For dev set `MYSQL_ALLOW_PUBLIC_KEY_RETRIEVAL=true`; in production use TLS |
| `Access denied` for the app user after changing `.env` | The MySQL volume keeps the old password. `docker compose down -v` (deletes local data) and start again |
| `ECONNREFUSED 3306` | MySQL is not up yet. Wait for `(healthy)` |
| Everything 429 during manual testing | Per-minute limits. Raise `RATE_LIMIT_*` in `.env` for local work |
| Cookie not sent in production | Refresh cookie is `Secure`; serve over HTTPS |



