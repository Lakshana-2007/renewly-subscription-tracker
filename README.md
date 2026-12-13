# Renewly – Subscription Tracker (MERN)

Renewly helps people see what their recurring subscriptions (streaming, SaaS, gym, etc.) really cost per month and which ones renew next, so nothing renews unnoticed.

**Screenshots / demo:** Not available. No browser verification or deployment has been performed.

## Problem being solved

Recurring subscriptions renew on different dates and billing cycles, making it difficult to see the total monthly cost or upcoming renewals. Renewly keeps those subscriptions in one place and normalizes spending by currency without combining currencies or assuming exchange rates.

## Features

- Email/password registration and login with an HttpOnly, signed session cookie
- Separate subscription ownership and summaries for each authenticated account
- Create, edit, delete, pause/resume subscriptions
- **Mark paid** advances the renewal date by one billing cycle (month-end safe: Jan 31 → Feb 28)
- Monthly and yearly spend computed in MongoDB with an aggregation pipeline, per currency and per category
- Search, filter (category, active/paused) and sort; renewals due within 3 days are highlighted
- Validation on both client and server, field-level error messages, clear empty/loading/error states

## Tech stack

MongoDB + Mongoose · Express 4 · React 18 (Vite) · Node.js · bcryptjs · JWT · Jest + Supertest + mongodb-memory-server

## Architecture

```
client/                     React SPA (Vite; /api proxied to :5000 in dev)
  src/api/client.js         fetch wrapper, normalises errors into ApiError
  src/auth/AuthContext.jsx  current account, cookie session and auth actions
  src/hooks/useSubscriptions.js   data fetching + mutations (single source of state)
  src/components/           AuthPage, Summary, Filters, SubscriptionList, SubscriptionForm
server/
  src/index.js              bootstrap: env, DB connect, listen
  src/app.js                Express app factory (also used by tests)
  src/routes/ → controllers/ → models/   auth and subscription APIs; business logic in controllers
  src/middleware/auth.js    JWT cookie, request-origin protection, user authentication
  src/models/User.js        unique email and hidden bcrypt password hash
  src/middleware/errorHandler.js         one place that maps errors to HTTP responses
  src/utils/cost.js         pure billing maths (unit-tested)
  tests/                    unit + API integration tests
```

Request flow: the auth context loads `/api/auth/me` using the browser's HttpOnly cookie; subscription requests then pass through JWT authentication and query only records owned by that account. API errors flow to a central handler and return `{ message, details }`; validation errors include field-level `details`.

### API

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/auth/register` | Register; sets an HttpOnly session cookie |
| POST | `/api/auth/login` | Sign in; sets an HttpOnly session cookie |
| POST | `/api/auth/logout` | Revoke the account's existing JWT sessions and clear the cookie |
| GET | `/api/auth/me` | Return the current account; requires a valid session |
| GET | `/api/subscriptions?category=&active=&q=&sort=&upcomingDays=` | List only the signed-in user's subscriptions |
| POST | `/api/subscriptions` | Create for the signed-in user |
| GET/PATCH/DELETE | `/api/subscriptions/:id` | Read / update / delete an owned subscription |
| POST | `/api/subscriptions/:id/renew` | Advance an owned renewal by one cycle |
| GET | `/api/subscriptions/summary` | Aggregate only the signed-in user's spend |
| GET | `/api/health` | Health check |

All subscription endpoints and `/api/auth/me` require the session cookie. Registration/login require no session but still require the configured Origin. Logout is idempotent. Status codes include `201` created, `204` deleted, `400` validation / bad id / bad JSON, `401` invalid or missing session / incorrect credentials, `403` disallowed request origin, `404` missing or not owned, `409` duplicate email / renewing a paused item, `413` request body exceeds the 10 KB JSON limit, and `429` rate limit exceeded.

## Setup

Requirements: Node.js >=20.19.0 for the backend and test tooling, and MongoDB running locally (or a MongoDB Atlas URI).

### Environment configuration

Copy `server/.env.example` to `server/.env`, replace the JWT placeholder, and set the MongoDB URI if needed:

| Variable | Purpose | Local default |
|---|---|---|
| `NODE_ENV` | Cookie security and runtime mode | `development` |
| `TRUST_PROXY` | Trust exactly one proxy hop for client IP reporting | `0` |
| `MONGODB_URI` | MongoDB connection URI | `mongodb://127.0.0.1:27017/renewly` |
| `PORT` | Express listening port | `5000` |
| `CLIENT_ORIGIN` | Allowed browser origin for CORS and CSRF checks | `http://localhost:5173` |
| `JWT_SECRET` | Signs and verifies session tokens; at least 32 bytes | Replace the safe placeholder |

Generate a local signing secret with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` and replace the placeholder before starting the API. In production, set `NODE_ENV=production`, use HTTPS, set `CLIENT_ORIGIN` to the exact frontend origin, and store `JWT_SECRET` and `MONGODB_URI` in the host's secret environment settings. Never commit actual values.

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

## Tests

```bash
cd server
npm test            # unit + API integration (downloads an in-memory MongoDB on first run)
npm run test:unit   # pure-function tests only, no database needed
```

### Verified checks for this checkout

- Backend: `npm --prefix server test -- --detectOpenHandles` — 3 suites passed, 42 tests passed, 0 failed, 0 skipped.
- Coverage: `npm --prefix server test -- --coverage` — 3 suites passed, 42 tests passed; 92.4% statements, 82.6% branches, 98% functions, and 93.97% lines.
- Frontend: `npm --prefix client run build` — Vite production build succeeded (36 modules transformed).
- Frontend behavior: no frontend test runner is configured and browser scenarios have not been run. Follow the manual checklist below before submission.
- Dependency audit: `npm --prefix server audit`, `npm --prefix server audit --omit=dev`, `npm --prefix client audit`, and `npm --prefix client audit --omit=dev` report zero vulnerabilities. Scoped overrides use patched `glob` 14.0.9 and `minimatch` 11.0.13 throughout the server toolchain. MongoDB driver and Vite advisories no longer appear in current audits.

| Finding | Severity | Dependency/component | Fix | Verification | Remaining risk |
|---|---|---|---|---|---|
| MongoDB Node driver advisories in the prior Mongoose and in-memory-server dependency chains | Previously reported critical/high/moderate; none currently reported | Mongoose 9.13.4 and mongodb-memory-server 12.0.0 resolve MongoDB driver 7.9.1 | Upgraded Mongoose and mongodb-memory-server; retained MongoDB 7.0.14 for integration tests | Backend tests: 42 passed; production server audit: zero findings; full server audit has no MongoDB findings | No current npm-audit finding in these chains; test binary availability depends on mongodb-memory-server downloading/verifying the binary |
| Vite dependency advisories reported before upgrade | Previously reported high/moderate; none currently reported | Vite 6.4.4 | Upgraded to the compatible Vite 6 line | Frontend build succeeded; client audit: zero findings | No current npm-audit finding |
| Glob absolute-ignore path advisory (GHSA-c6wh-w8c3-cv3g) | Previously moderate; fixed | Jest 30.5.2 -> glob 14.0.9 via a scoped npm override | Upgraded Jest and pinned the patched compatible glob major after confirming Jest 30's reporter and coverage APIs | Full server audit reports zero findings; coverage and all 42 backend tests pass | Override spans transitive dependency ranges; revalidate coverage on Jest or glob upgrades |
| Minimatch denial-of-service and escaping advisories (GHSA-g3hv-75wg-m249, GHSA-c859-jr93-m5j4) | Previously moderate; fixed | nodemon and Jest's `test-exclude` resolve minimatch 11.0.13 via scoped npm overrides | Applied scoped overrides for both parents to the patched release | Full server audit reports zero findings; nodemon matcher, coverage and all 42 backend tests pass | Overrides cross transitive dependency ranges; revalidate consumers and coverage when parent packages upgrade |

The test script runs Jest with Node's `--experimental-vm-modules` flag because MongoDB driver 7.9.1 resolves runtime adapters using dynamic imports. Without the flag in Jest's VM, metadata initialization fails and the driver sends empty handshake metadata, which MongoDB 7.0.14 rejects.

### Manual browser verification still required

The following checks are not automated in this repository and were not performed during this work:

1. Register a user, confirm the dashboard opens, then refresh `/`. Confirm the session persists without exposing a token in browser storage or JavaScript.
2. Visit `/login` or `/register` while signed in and confirm the app returns to the dashboard. Log out and confirm protected dashboard access returns to `/login`.
3. Sign in as two different users. Create records for both, then confirm each account sees only its own list, details, and summary.
4. Expire or clear the session cookie and make an API request. Confirm the user is sent back to sign in and stale account data is not left visible.
5. Confirm an initial API failure shows a useful error, while a successfully loaded empty account shows the empty-state messages.
6. After a successful subscription load, disrupt the API and change a filter. Confirm the refresh error explains that the last successfully loaded data is being shown.
7. Throttle requests, change filters rapidly, and confirm the final results match the latest filter even if earlier responses finish later.
8. Create, edit, delete, pause, resume, and mark subscriptions paid; confirm the renewal date advances by the selected billing cycle and both list and summary refresh.
9. Check multiple currencies, zero-cost subscriptions/categories, and an empty category breakdown. Confirm no invalid CSS widths or console errors.

## Design decisions

- **Per-currency totals, no conversion.** Exchange rates change and need an external source; mixing currencies in one number would be wrong.
- **Whitelisted writable fields** in the controller to prevent mass assignment.
- **`save()` for updates** so every PATCH re-runs full schema validation.
- **Regex-escaped search** so user input can't create expensive or invalid patterns.
- **UTC dates** throughout so renewal dates don't shift with the server's timezone.
- **Per-user ownership**: API writes derive `userId` only from the verified session, and all reads/updates/deletes/aggregations include that owner in their database query.
- **Cookie-backed session**: JWTs are HttpOnly, SameSite=Lax, scoped to `/api`, limited to seven days, and Secure in production. State-changing requests also require the configured Origin.

## Known limitations

- There is no email verification, password reset, account deletion, or administrator UI.
- Login and registration are rate-limited per process; multi-instance deployments need a shared rate-limit store.
- Logout increments a per-user token version and invalidates all of that user's existing sessions, not only the current browser.
- No currency conversion (see above); no pagination (fine for personal-scale data).
- Renewal dates are stored at UTC midnight; users far from UTC may see "days until" off by one near midnight.
- No automated frontend tests; the manual frontend checks above remain outstanding.
- Weekly cost uses an average month of 52/12 weeks, so it is an approximation.

## Legacy subscription data

The `userId` field is optional in the schema so existing documents remain intact. No registration or startup code assigns legacy records to an account. Every ordinary subscription query filters by the authenticated account's ID, so records without an owner stay hidden from all users.

To migrate data, first take a database backup. Create the intended account, verify its ID, and independently establish which existing subscription IDs belong to that person. Then update only those explicitly verified records from an administrative database session. For example, replace the placeholders with reviewed IDs:

```javascript
db.subscriptions.updateMany(
  {
    _id: { $in: [ObjectId("<verified-subscription-id>")] },
    userId: { $exists: false }
  },
  { $set: { userId: ObjectId("<verified-account-id>") } }
)
```

Check the matched/modified counts and compare with the backup. Leave records with unknown ownership unassigned; do not bulk-assign them to the first registered user. This checkout does not include an automated migration script.

## Security considerations

- Passwords are bcrypt-hashed (12 rounds), limited to bcrypt's 72-byte input boundary, and never included in API responses. Login failures use a generic message, and unknown email attempts perform a dummy hash comparison.
- JWTs use a required 32-byte-or-longer `JWT_SECRET`, fixed HS256 algorithm, issuer/audience checks, a seven-day expiry, and a per-user token version for logout revocation.
- Cookies are HttpOnly and SameSite=Lax; production cookies are Secure. Unsafe HTTP methods require an exact `Origin` match and CORS allows credentials only for `CLIENT_ORIGIN`.
- Registration and login are rate-limited in-process. Use a shared store if deploying more than one API instance.
- Set a unique secret and a restricted Atlas database user. Keep real environment files out of Git; `server/.env.example` contains only a local URI and a replace-before-use secret placeholder.
- Authentication reduces access to each user's own records, but this implementation has not received an independent security audit. Add account recovery/verification and operational monitoring before production use with sensitive data.
- Dependency audits currently report the advisories listed above. Review compatibility and security fixes before deploying.

## Deployment guidance

No deployment has been performed. The frontend calls relative `/api/...` paths, and its login/register routes require SPA fallback to `index.html`. The Vite proxy in `client/vite.config.js` works only during development. For production, proxy `/api/*` through the frontend host to the Express service so the HttpOnly cookie remains same-origin. Cross-site deployments are not supported by the current SameSite=Lax cookie configuration.

### MongoDB Atlas

1. Create an Atlas cluster and a database user with only the permissions the app needs.
2. Configure network access for the backend host. Avoid broad public access where the host supports fixed outbound IPs.
3. Copy the Atlas connection URI into the backend host's secret environment setting as `MONGODB_URI`. Do not put it in a frontend variable or commit it.

### Express API on Render (or another Node.js host)

1. Create a Node web service from this repository with **Root Directory** `server`.
2. Use `npm ci` as the build/install command and `npm start` as the start command.
3. Set `NODE_ENV=production`, `MONGODB_URI`, a unique random `JWT_SECRET` of at least 32 bytes, and `CLIENT_ORIGIN` to the exact deployed frontend origin (for example, `https://<your-site>.vercel.app`). The server reads the host-provided `PORT` and falls back to `5000` locally.
4. Serve the frontend/API through HTTPS. Production cookies set `Secure`, `HttpOnly`, `SameSite=Lax`, and `Path=/api`; unsafe API requests must have the configured Origin.
5. CORS allows one exact origin and credentialed requests. Set `TRUST_PROXY=1` only when the host places exactly one trusted proxy in front of Express; otherwise leave it `0`. The rate limiter uses in-memory storage, so multiple API instances require a shared store.

### React frontend on Vercel or Netlify

- Set the project root to `client`, build with `npm ci` followed by `npm run build`, and publish `dist`.
- For Vercel, add `client/vercel.json` with a rewrite to your deployed API:

  ```json
  {
    "rewrites": [
      {
        "source": "/api/:path*",
        "destination": "https://<your-api>.onrender.com/api/:path*"
      },
      {
        "source": "/login",
        "destination": "/index.html"
      },
      {
        "source": "/register",
        "destination": "/index.html"
      }
    ]
  }
  ```

- For Netlify, add `client/public/_redirects` so Vite copies the proxy rule into the build:

  ```text
  /api/* https://<your-api>.onrender.com/api/:splat 200
/login /index.html 200
/register /index.html 200
/* /index.html 200
  ```

- Replace the example host with the API's actual public origin. These are instructions only; neither config file is currently part of this checkout. Keep the `/api` rewrite ahead of the SPA fallback. If using direct cross-origin API calls instead, the client needs a production API-base setting and the cookie SameSite/CORS/CSRF policy must be deliberately redesigned; that is not implemented here.
- Set Atlas network access and backend environment variables in the providers' dashboards. Never expose `MONGODB_URI` to the browser.

No deployment URL, screenshot, or demo link is available.

## AI development experience (Code0)

### 1. Understanding the MERN application architecture
- **Prompt given to Code0:** Inspect the current Renewly checkout and explain its architecture, frontend-to-backend communication, routes, controllers, Mongoose model, validation, error handling, and end-to-end subscription creation workflow. Do not modify files.
- **How Code0 helped:** Code0 traced the subscription creation path from the React form through the API client, Express route, controller, Mongoose model, and MongoDB. It also explained how the frontend refreshes the subscription list and spending summary after a successful operation.
- **Independent verification:** I reviewed the relevant source files and confirmed the explanation against the implementation. The activity record states that no files were modified.
- **Outcome:** I gained a clearer understanding of the application's architecture, data flow, validation, and error-handling responsibilities without making unreviewed code changes.

### 2. Senior-level code review and issue identification
- **Prompt given to Code0:** Review backend reliability, validation, error handling, database queries, frontend states and maintainability; report source-supported findings with fixes and tests without editing files.
- **How Code0 helped:** A PR Reviewer agent identified five candidate issues: stale filter responses, oversized JSON error status, bodyless create handling, initial-load error/empty-state overlap, and zero-cost summary bar widths.
- **Independent verification:** I checked each finding against the source. The review activity itself did not modify files or run tests; a later bodyless-request regression test confirmed the existing endpoint returned 400.
- **Outcome:** The findings guided the subsequent focused fixes and tests documented below.

### 3. Test-driven backend error handling
- **Prompt given to Code0:** Add regression tests for oversized JSON and a missing POST body, fix only oversized JSON handling, and run API tests.
- **How Code0 helped:** Code0 added API tests and mapped body-parser's `entity.too.large` error to HTTP 413 in the central middleware.
- **Independent verification:** The recorded initial test run showed the oversized request returning 500 while a bodyless request returned 400. The targeted API suite later passed 15/15. During the reliability pass, the full backend suite passed 2 suites / 26 tests; the current full suite and its authentication tests are reported above.
- **Outcome:** Oversized JSON returns 413, malformed JSON remains 400, and missing/empty create bodies return 400 with a structured error.

### 4. Improving subscription loading and empty states
- **Prompt given to Code0:** Distinguish initial API failure from a successfully loaded empty list while preserving loading and refresh behavior.
- **How Code0 helped:** Code0 added `hasLoaded` state so an initial API failure no longer appears as a successful empty result.
- **Independent verification:** Reviewing the current hook showed that later refresh failures also needed to retain a clear stale-data warning. This completion pass preserves the last successful list and summary and labels them as stale after refresh failure. The Vite build passed; no frontend test runner is configured.
- **Outcome:** Initial failure, successful empty results, and failed refreshes now have distinct UI states. Browser checks remain outstanding.

### 5. Protecting filter refreshes and summary bars
- **Prompt given to Code0:** Prevent stale filter requests from overwriting current data, correct render-time refresh-ref synchronization, and handle zero-cost category bars safely.
- **How Code0 helped:** Code0 added request IDs and effect cleanup guards. A subsequent review identified the render-time ref assignment concern; the current implementation updates that ref in `useLayoutEffect`, keys refresh dependencies on filter values, and keeps mutation refreshes on the latest committed filters. Zero-spend bars now have finite zero widths, with positive category bars clamped to the existing visible range.
- **Independent verification:** Backend aggregation tests cover multiple currencies and zero-cost categories. The frontend production build passed. No frontend automated test setup or browser run is available.
- **Outcome:** Stale responses and unmounted requests are guarded in code; actual race, Strict Mode, and UI rendering scenarios still require the manual checks listed above.
