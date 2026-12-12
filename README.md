# Renewly – Subscription Tracker (MERN)

Renewly helps people see what their recurring subscriptions (streaming, SaaS, gym, etc.) really cost per month and which ones renew next, so nothing renews unnoticed.

> **Screenshots / demo:** _add 2–3 screenshots in `docs/` and a short screen recording link here before submitting._

## Features

- Create, edit, delete, pause/resume subscriptions
- **Mark paid** advances the renewal date by one billing cycle (month-end safe: Jan 31 → Feb 28)
- Monthly and yearly spend computed in MongoDB with an aggregation pipeline, per currency and per category
- Search, filter (category, active/paused) and sort; renewals due within 3 days are highlighted
- Validation on both client and server, field-level error messages, clear empty/loading/error states

## Tech stack

MongoDB + Mongoose · Express 4 · React 18 (Vite) · Node.js · Jest + Supertest + mongodb-memory-server

## Architecture

```
client/                     React SPA (Vite; /api proxied to :5000 in dev)
  src/api/client.js         fetch wrapper, normalises errors into ApiError
  src/hooks/useSubscriptions.js   data fetching + mutations (single source of state)
  src/components/           Summary, Filters, SubscriptionList, SubscriptionForm
server/
  src/index.js              bootstrap: env, DB connect, listen
  src/app.js                Express app factory (also used by tests)
  src/routes/ → controllers/ → models/   thin routes, logic in controllers, schema in models
  src/middleware/errorHandler.js         one place that maps errors to HTTP responses
  src/utils/cost.js         pure billing maths (unit-tested)
  tests/                    unit + API integration tests
```

Request flow: React component → hook → `api/client.js` → Express route → controller → Mongoose model → MongoDB. All errors flow to a central error handler returning `{ message, details }`.

### API

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/subscriptions?category=&active=&q=&sort=&upcomingDays=` | List with filters |
| POST | `/api/subscriptions` | Create |
| GET/PATCH/DELETE | `/api/subscriptions/:id` | Read / update / delete |
| POST | `/api/subscriptions/:id/renew` | Advance renewal by one cycle |
| GET | `/api/subscriptions/summary` | Aggregated spend by currency and category |
| GET | `/api/health` | Health check |

Status codes: `201` created, `204` deleted, `400` validation / bad id / bad JSON, `404` missing, `409` renewing a paused item, `500` unexpected.

## Setup

Requirements: Node 18+, and MongoDB running locally (or a MongoDB Atlas URI).

```bash
# 1. API
cd server
cp .env.example .env        # edit MONGODB_URI if needed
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

## Design decisions

- **Per-currency totals, no conversion.** Exchange rates change and need an external source; mixing currencies in one number would be wrong.
- **Whitelisted writable fields** in the controller to prevent mass assignment.
- **`save()` for updates** so every PATCH re-runs full schema validation.
- **Regex-escaped search** so user input can't create expensive or invalid patterns.
- **UTC dates** throughout so renewal dates don't shift with the server's timezone.

## Known limitations

- No authentication; all data is shared by anyone who can reach the API.
- No currency conversion (see above); no pagination (fine for personal-scale data).
- Renewal dates are stored at UTC midnight; users far from UTC may see "days until" off by one near midnight.
- No automated frontend tests; the UI was verified manually.
- Weekly cost uses an average month of 52/12 weeks, so it is an approximation.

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
