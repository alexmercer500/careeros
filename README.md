# CareerOS

Personal-first, SaaS-ready AI career management platform.

**Current state:** Phase 1 complete (authenticated, multi-tenant foundation with career profile CRUD),
running on a **local-first, self-hosted architecture** — Next.js for the UI, Fastify for the API,
PostgreSQL in Docker, Better Auth, and pg-boss for background jobs. No Supabase, no Redis, no cloud
service in the runtime path.

- Architecture: `docs/LOCAL_FIRST_ARCHITECTURE.md`
- Migration record: `docs/MIGRATION_LOG.md`
- Product/database design: `docs/ARCHITECTURE.md`, `docs/DATABASE.md`
- Phase 1 report: `docs/PHASE1_REPORT.md`

---

## Prerequisites

| Tool | Version used | Notes |
|---|---|---|
| Node.js | 24.22.1 | `engines.node >= 22` |
| pnpm | 11.4.0 | pinned via `packageManager` |
| Docker Desktop | 29.7.2 | runs PostgreSQL 17 only |

No Supabase CLI, no Redis, no cloud account is required.

## First run

```powershell
pnpm install

# 1. Start PostgreSQL, generating .env secrets and choosing a free port (5432, else 55432)
pnpm pg:up

# 2. Create the database roles and the pg-boss schema
pnpm pg:init

# 3. Apply migrations
node scripts/db-migrate.mjs

# 4. Run the two processes (separate terminals)
pnpm api:dev     # Fastify on 127.0.0.1:4000
pnpm dev         # Next.js on http://localhost:3001
```

Port 3001 is deliberate: port 3000 is occupied on this machine. The browser only ever talks to
`localhost:3001`; Next rewrites `/api/*` to Fastify, so cookies stay first-party.

### Signing in

Sign-in is passwordless. Enter any email address; the magic link is written to the local mailbox:

```
var/mail/<id>.json      # { email, url, createdAt }
```

Open the `url` in the browser. Better Auth verifies it through the Next proxy, and a personal
workspace plus an empty career profile are provisioned automatically.

### Verified data migration (one-time)

The Phase 1 data was copied from the old Supabase database and verified:

```powershell
pnpm db:copy          # idempotent; source session is read-only
pnpm db:verify:copy   # 16 checks: counts, checksums, integrity, RLS
```

These scripts remain as the audit trail of the migration. The Supabase stack is now **stopped** (its
Docker volumes are retained), so they are inert; `supabase start` would bring the old stack back if
the original data were ever needed again.

## Scripts

| Command | Purpose |
|---|---|
| `pnpm dev` | Next.js dev server on 3001 |
| `pnpm api:dev` | Fastify API with watch on 4000 |
| `pnpm api:worker` | Standalone pg-boss worker |
| `pnpm build` | Production build of the web app |
| `pnpm typecheck` | Strict TypeScript across all packages, apps and tests |
| `pnpm lint` | ESLint (flat config, with import boundaries) |
| `pnpm test` | Unit, API, database and job tests |
| `pnpm check` | typecheck → lint → test → build |
| `pnpm pg:up` / `pg:down` | Start / stop PostgreSQL (never `down -v`) |
| `pnpm pg:init` | Create roles and the `pgboss` schema (idempotent) |
| `pnpm pg:verify` | 29 role, RLS and binding assertions |
| `pnpm db:migrate` | Apply Drizzle migrations as the owner role |
| `pnpm db:test` | Rebuild the disposable test database and run database tests |
| `pnpm db:generate` | Generate a migration after schema changes |
| `pnpm screenshots` | Drive the real sign-in flow and capture `docs/screenshots` |

## Layout

```
apps/web                 Next.js 16 App Router — UI only, no database access
apps/api                 Fastify 5 — auth, routes, services, pg-boss
packages/database        Drizzle schema, client, repositories, migrations
packages/core            Domain rules (framework-free)
packages/validation      Zod schemas shared by API and forms
packages/ai              Provider-agnostic AI adapter (not yet wired)
supabase/                ARCHIVED Phase 1 stack — untouched, not used at runtime
tests/                   database, api and jobs integration suites
docs/                    architecture, database, security, migration log
```

Laws of the codebase, enforced by ESLint where possible:

- UI never contains business rules.
- The web app must not import `@careeros/database`, `pg` or `drizzle-orm` — it calls the API.
- Only `packages/database` constructs a database client.
- The API holds no database-owner credentials; provisioning runs through a `SECURITY DEFINER`
  function, and the queue has its own least-privilege role.
- Authorization is application-level **and** enforced again by PostgreSQL RLS.

## Environment

`.env.example` documents every variable. Real values live in `.env` (infrastructure, API) and
`apps/web/.env.local` (web), both git-ignored. Nothing in this repository contains a secret.

## Not built yet

Everything in `docs/ROADMAP.md` after Phase 1: employment records, resume parsing, job import and
matching, document generation, tracker, Gmail, automation, analytics. The database schema for those
phases already exists; each phase adds the behaviour and its migration delta.
