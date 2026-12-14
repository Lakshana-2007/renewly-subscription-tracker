# Renewly – Subscription Tracker (MERN)

Renewly helps people see what their recurring subscriptions (streaming, SaaS, gym, etc.) really cost per month and which ones renew next, so nothing renews unnoticed.

> **Screenshots / demo:** _add 2–3 screenshots in `docs/` and a short screen recording link here before submitting._

## Features

- Create, edit, delete, pause/resume subscriptions
- **Mark paid** advances the renewal date by one billing cycle (month-end safe: Jan 31 → Feb 28)
- Monthly and yearly spend computed in MongoDB with an aggregation pipeline, per currency and per category
- Search, filter (category, active/paused) and sort; renewals due within 3 days are highlighted
- Email/password registration and login with an HttpOnly, SameSite cookie session
- Per-account subscription isolation, session refresh, logout revocation, and login rate limits
- Validation on both client and server, field-level error messages, clear empty/loading/error states

## Tech stack

MongoDB + Mongoose · Express 4 · React 18 (Vite) · Node.js · Jest + Supertest + mongodb-memory-server

## Architecture

```
client/                     React SPA (Vite; /api proxied to :5000 in dev)
  src/auth/AuthContext.jsx  session state, login, registration, logout
  src/api/client.js         credentialed fetch wrapper, normalises errors into ApiError
  src/hooks/useSubscriptions.js   data fetching + mutations (single source of state)
  src/components/           AuthPage, Summary, Filters, SubscriptionList, SubscriptionForm
server/
  src/index.js              bootstrap: env, DB connect, listen
  src/app.js                Express app factory (also used by tests)
  src/routes/ → controllers/ → models/   auth and subscription APIs; business logic in controllers
  src/middleware/auth.js    JWT cookie sessions and exact-origin protection
  src/models/User.js        unique email and hidden bcrypt password hash
  src/middleware/errorHandler.js         one place that maps errors to HTTP responses
  src/utils/cost.js         pure billing maths (unit-tested)
  tests/                    unit + API integration tests
```

Request flow: auth context validates the HttpOnly cookie through `/api/auth/me`; subscription routes then verify the session and query only records owned by that account. API errors flow to a central error handler returning `{ message, details }`.

### API

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/auth/register` | Register and set the HttpOnly session cookie |
| POST | `/api/auth/login` | Authenticate and set the session cookie |
| POST | `/api/auth/logout` | Revoke existing sessions and clear the cookie |
| GET | `/api/auth/me` | Return the current account |
| GET | `/api/subscriptions?category=&active=&q=&sort=&upcomingDays=` | List the signed-in user's records with filters |
| POST | `/api/subscriptions` | Create a record for the signed-in user |
| GET/PATCH/DELETE | `/api/subscriptions/:id` | Read / update / delete an owned record |
| POST | `/api/subscriptions/:id/renew` | Advance an owned renewal by one cycle |
| GET | `/api/subscriptions/summary` | Aggregate only the signed-in user's spend |
| GET | `/api/health` | Health check |

Status codes: `201` created, `204` deleted, `400` validation / bad id / bad JSON, `401` missing or invalid session / invalid credentials, `403` disallowed request origin, `404` missing or not owned, `409` duplicate email / renewing a paused item, `429` rate limit exceeded, `500` unexpected.

## Setup

Requirements: Node 20.19+ (Node 22+ recommended), MongoDB running locally (or a MongoDB Atlas URI), and a random `JWT_SECRET` of at least 32 bytes.

```bash
# 1. API
cd server
cp .env.example .env        # replace JWT_SECRET; edit MONGODB_URI if needed
npm install
npm run dev                 # http://localhost:5000

# 2. Client (new terminal)
cd client
npm install
npm run dev                 # http://localhost:5173
```

`server/.env.example` documents the environment variable names using placeholders only. The server loads `server/.env` relative to its source, validates the JWT secret, and never requires a secret in the client. Never put `JWT_SECRET` or `MONGODB_URI` in Vite/Vercel client variables.

### Production configuration

- **Render API:** set Root Directory to `server`; use Node 20.19+ (Node 22+ recommended), build/install with `npm install`, and start with `npm start`. Configure `NODE_ENV=production`, `MONGODB_URI`, `JWT_SECRET`, `CLIENT_ORIGIN`, and `TRUST_PROXY=1` in Render's environment settings. `CLIENT_ORIGIN` must be exactly the deployed Vercel origin. `TRUST_PROXY=1` is for Render's single trusted proxy.
- **Vercel client:** set Root Directory to `client`, build with `npm run build`, and publish `dist`. `client/vercel.json` proxies `/api/*` to the configured Render service and rewrites client routes to `index.html` so `/login` and `/register` survive refreshes.
- API requests use relative `/api` URLs and include cookies; the browser does not need a production API URL or access to the Render host directly. Keep the Vercel rewrite destination in sync with the Render service hostname.

Deployments must set the production variables before the server starts. Do not copy a real `.env` file into Vercel or commit it.

## Tests

```bash
cd server
npm test            # unit + API integration (downloads an in-memory MongoDB on first run)
npm run test:unit   # pure-function tests only, no database needed
npm run test:coverage
```

## Design decisions

- **Per-currency totals, no conversion.** Exchange rates change and need an external source; mixing currencies in one number would be wrong.
- **Whitelisted writable fields** in the controller to prevent mass assignment.
- **`save()` for updates** so every PATCH re-runs full schema validation.
- **Regex-escaped search** so user input can't create expensive or invalid patterns.
- **UTC dates** throughout so renewal dates don't shift with the server's timezone.

## Known limitations

- Existing subscription documents without a `userId` are retained in MongoDB but excluded from authenticated queries. Do not assign them to the first account automatically; map legacy ownership explicitly and back up the database before any migration.
- No currency conversion (see above); no pagination (fine for personal-scale data).
- Renewal dates are stored at UTC midnight; users far from UTC may see "days until" off by one near midnight.
- No automated frontend component test runner; authentication and data isolation are covered by backend integration tests, and the production browser signup journey still requires deployment verification.
- Weekly cost uses an average month of 52/12 weeks, so it is an approximation.

## Security and dependency findings

| Finding | Severity | Dependency/component | Fix | Verification | Remaining risk |
|---|---|---|---|---|---|
| Vulnerable MongoDB Node.js driver and Mongoose chain | Critical | Mongoose 9.13.4 / MongoDB driver 7.9.1 | Upgraded Mongoose and the test toolchain; retained MongoDB 7.0.14 for integration tests | `npm --prefix server audit --omit=dev` returned 0 vulnerabilities | Production Node.js and MongoDB Atlas configuration must remain in sync |
| mongodb-memory-server test dependency chain | Critical | mongodb-memory-server 12.0.0 / core 12.0.0 | Upgraded to 12.0.0 and pinned integration tests to MongoDB 7.0.14 | 32/32 backend tests pass under Jest 30.4.2 | Test binary availability and checksum/download infrastructure remain external dependencies |
| Jest coverage and test dependency advisories | Medium | Jest 30.4.2 / glob / minimatch | Scoped minimatch override 11.0.13 and glob override 14.0.9; V8 coverage provider avoids Babel/Istanbul incompatibility | Backend audit: 0 vulnerabilities; 32/32 tests and coverage pass | Node 20.19+ or 22+/24+ is required by upgraded tooling |
| Vite/esbuild development server advisory | High | Vite 6.4.6 / esbuild 0.25.12 | Upgraded Vite from 5.4.21 to 6.4.6 and refreshed the lockfile | `npm --prefix client audit` returned 0 vulnerabilities; production build passes | Keep Vite/esbuild dependencies updated as advisories evolve |
| Legacy unowned subscription records | Medium | Existing MongoDB subscription documents | User ownership is now mandatory; authenticated queries filter by `userId` | 32/32 API/auth tests pass, including cross-user isolation | Existing records with no `userId` remain excluded and require an explicit owner-migration plan |

Current verified dependency versions: Mongoose 9.13.4, MongoDB driver 7.9.1, mongodb-memory-server 12.0.0, Jest 30.4.2, scoped glob 14.0.9, scoped minimatch 11.0.13, Vite 6.4.6, and esbuild 0.25.12.

## AI development experience (Code0)

> **Fill this section in yourself, truthfully, as you use the Code0 VS Code extension.** The assignment asks for 3–5 real activities, what you verified independently, and the outcome. Suggested shape for each entry:

### 1. <Task, e.g. "Designing the summary aggregation pipeline">
- **What I asked Code0:** …
- **How it helped:** …
- **What I verified myself:** … (e.g. ran the pipeline in mongosh against sample data; checked the weekly factor by hand)
- **Outcome:** …

### 2. <Task>
### 3. <Task>

Candidate areas where Code0 fits naturally in this codebase: explaining the aggregation pipeline, reviewing the error-handling middleware, generating extra API test cases, refactoring the form validation, debugging the date-clamping logic.
