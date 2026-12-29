# Money Manager

<p align="center">
  <img src="preview/demo.gif" alt="Money Manager demo" width="760"><br>
  <sub>▶ <a href="preview/demo.mp4">full-resolution MP4</a></sub>
</p>

A self-hosted personal-finance tracker. Each user has their own ledger
of incomes and expenses, grouped by per-user **categories** (income
categories + expense "sales-split" rules, planned all one way: each a
share of the month's income, or each an exact amount a month. Every user
has an "Other" category in both lists, never deleted, which takes what the
rest leave and is where an entry goes when no other default is marked). The visibility filter is always the owner's `user_id`, applied
in one place (`server/utils/transactions.ts`, `…/income-categories.ts`,
`…/expense-categories.ts`) and shared by the HTTP API, the MCP tools,
and the prompt endpoints — a new call site can't forget it.

## Stack

- **[Nuxt 4](https://nuxt.com)** (Vue 3, `<script setup>`) + **Nitro** server
- **Prisma 6** + **PostgreSQL**
- **[@nuxt/ui](https://ui.nuxt.com)** + **@nuxtjs/i18n**
- **zod** for request validation, **Vitest** for tests, **pnpm** as the package manager
- **Its own sign-in with Google**, open only to the addresses in
  `NUXT_ALLOWED_EMAILS`. A session is one HttpOnly HS256 cookie
  (`mm_session`) on this host. Until 2026-12 it signed in through the central
  auth service; accounts that had data there were imported with their old id
  (infra: `scripts/import-money-users.sh`), so every row's `user_id` stayed.
- **[MCP](https://modelcontextprotocol.io)** endpoint at `/api/mcp` so an
  external LLM agent can list / create / update / delete transactions and
  categories through the same scoped data-access utilities the HTTP API uses.

The architecture (thin handlers → zod boundary → service layer → scoped Prisma
access, with a typed domain-error taxonomy and fail-fast env validation)
mirrors the sibling [notes](https://github.com/Meizuno/notes) project; see
its `CLAUDE.md` for the prose version of the rules.

## Prerequisites

- **Node 22+** and **pnpm** (see `packageManager` in `package.json`)
- A **PostgreSQL** database

## Environment

Configure via `NUXT_`-prefixed env vars (mapped to `runtimeConfig`). Required
env is validated at startup — the server **exits** if it's missing or invalid
(`server/plugins/validate-env.ts`).

| Variable | Required | Purpose |
|---|---|---|
| `NUXT_DATABASE_URL` | ✅ | Postgres connection string |
| `NUXT_AUTH_SECRET` | ✅ | Signs the session cookie; at least 32 characters |
| `NUXT_ALLOWED_EMAILS` | – | Who may sign in: addresses separated by commas or spaces; nobody when empty |
| `NUXT_PUBLIC_URL` | – | The app's public address, which Google's redirect is built on; the request's own when empty (development) |
| `NUXT_GOOGLE_CLIENT_ID` / `NUXT_GOOGLE_CLIENT_SECRET` | ✅ to sign in | The app's own Google OAuth client, redirect URI `<NUXT_PUBLIC_URL>/api/auth/google/callback` |
| `NUXT_SESSION_DAYS` | – | How long a session lasts; default 30 |
| `NUXT_MCP_API_KEY` | – | Shared key for the MCP / prompt endpoints; empty disables key auth |
| `NUXT_METRICS_PORT` | – | Port for Prometheus metrics (request durations by route, process CPU and memory), apart from the app's so nothing public routes to it; unset = off |
| `NUXT_PYROSCOPE_SERVER_ADDRESS` | – | Pyroscope server to push CPU and memory profiles to, e.g. `http://pyroscope:4040`; unset = off |
| `NUXT_TIMEZONE` | – | IANA zone recurring transactions keep their dates in (what "today" is when one comes due); default `Europe/Prague` |
| `NUXT_DEMO` | – | `false` stops the demo ledger's generator (`/demo` still shows what is there); on by default |

## Setup

```sh
pnpm install                 # also runs: nuxt prepare && prisma generate
pnpm run prisma:migrate      # apply migrations (dev)
pnpm run dev                 # http://localhost:3000
```

## Scripts

| Task | Command |
|---|---|
| Dev server | `pnpm run dev` |
| Build | `pnpm run build` |
| Preview prod build | `pnpm run preview` |
| Typecheck | `pnpm run typecheck` (`nuxt typecheck`) |
| Lint | `pnpm run lint` (`eslint .`) |
| Test | `pnpm run test` · watch: `pnpm run test:watch` |
| Prisma generate | `pnpm run prisma:generate` |
| Prisma migrate (dev) | `pnpm run prisma:migrate` |

`typecheck`, `lint`, and `test` are the verification gate — keep all three
green before committing. CI runs the same three on every push and pull
request; build / deploy depend on `verify` passing.

## Project structure

```
app/         CLIENT — pages (thin), components (dumb), composables (use-cases)
server/
  api/       thin HTTP handlers (parse → validate → service → return)
  services/  business logic (per resource: transactions, income/expense categories)
  utils/     auto-imported helpers — db client, auth, data access, error taxonomy
  middleware/ auth gate, request logging (requestId + structured logs)
  plugins/   startup hooks (env validation)
shared/
  schemas/   zod schemas + inferred types (#shared, used by client + server)
prisma/      schema, migrations
test/        mirrors source (test/server/**)
```

## Resources

The HTTP API exposes four CRUD resources, each backed by a scoped
data-access util that owns the `user_id` filter:

| Resource | URL | Data access | Notes |
|---|---|---|---|
| Transactions | `/api/transactions/*` | `server/utils/transactions.ts` | Income + expense live in separate tables; the util routes between them so callers see one resource |
| Income categories | `/api/income-categories/*` | `server/utils/income-categories.ts` | Auto-coloured + auto-positioned on create |
| Expense categories | `/api/sales-split/*` | `server/utils/expense-categories.ts` | Same as income categories plus a plan: a 0–100 % share of the month's income or an exact `amount` a month, per the user's plan mode (`PUT /api/sales-split/mode`, `shared/utils/plan.ts`) |
| Recurring transactions | `/api/recurring/*` | `server/utils/recurring.ts` | Rules that write an income or expense every N days / weeks / months / years; a server job (`server/plugins/recurring.ts`) writes each occurrence as it comes due, idempotently |
| Debts | `/api/debts/*` | `server/utils/debts.ts` | Money lent or borrowed, apart from the budget: a debt's amount is the sum of its dated, noted entries (signed changes), so its history is kept; settled at zero. MCP: `list_debts`, `create_debt`, `update_debt_amount` (`add`), the rest full access |
| Demo | `/demo/*` (header `x-money-demo: 1`) | `server/utils/demo.ts`, `demo-data.ts` | The same pages over a shared, made-up account: anyone can look, only a signed-in, allowed user can change it. A timer (`server/plugins/demo.ts`, every 10 min) writes what the demo household did since the last run, generated from the date so every day brings something new; the first run of a day rebuilds the last 12 months from scratch, dropping manual changes. Off with `NUXT_DEMO=false` |

The same scoped utilities power the MCP tools in `server/utils/mcp/*`, so the
visibility scope, table routing, and typed not-found errors exist in exactly
one place across HTTP and MCP.

## Testing

Vitest with `@nuxt/test-utils`. Tests default to a node environment; opt into
the Nuxt runtime per-file with `// @vitest-environment nuxt`. Service tests
run against a mocked Prisma client and a fake `event.context` — no HTTP, no
real database.

```sh
pnpm run test
```

## Deployment

GitHub Actions (`.github/workflows/`), laid out like Advisor's:

- **tests.yml** — the checks, in one place: `verify` (typecheck + lint + test)
  and `migrations` (applied to a real Postgres, then compared with
  `schema.prisma`, so a model changed without its migration fails).
- **ci.yml** — runs them on pull requests, pushes to other branches, and by
  hand. main is left to deploy.yml, so it is not tested twice.
- **deploy.yml** — on main, tags, or by hand: the same checks, then
  **image** (the Docker image to GHCR), then **deploy** (`docker
  rollout money-manager` on the VPS). Run it by hand to roll the service out
  again after a change to its settings on the server.

A `/api/health` endpoint backs the Docker healthcheck.

## Monitoring

In production the app reports to the stack's monitoring
([Meizuno/Infrastructure](https://github.com/Meizuno/Infrastructure), Grafana's
"Meizuno — Apps" dashboard):

- **Metrics** — `server/plugins/metrics.ts` serves Prometheus metrics on
  `NUXT_METRICS_PORT`: `http_request_duration_seconds` by method, route template
  (`/api/transactions/:id`, `page` for a server-rendered page, `static` for the
  built client's files) and status class, timed to the last byte; plus the
  process's CPU, memory, heap, GC and event-loop lag. `/api/health` and
  server-side rendering's own `$fetch` calls are not counted.
- **Profiles** — `server/plugins/profiling.ts` pushes CPU and memory-in-use
  profiles to Pyroscope at `NUXT_PYROSCOPE_SERVER_ADDRESS`, as service
  `money-manager`.

Both are off unless their variable is set, so dev and tests run without them.
