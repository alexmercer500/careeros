# Migration Log

Evidence record for the Supabase → local-first migration. Every stage appends its acceptance
evidence here. Nothing in this file is a claim without a command output behind it.

---

## Stage 1 — Backup and verification

**Date:** 2026-11-10
**Status:** ✅ Complete — acceptance criteria met
**Scope:** create a verified backup of the live Supabase database before any migration work.

### Environment discovered

| Item | Value |
|---|---|
| Source container | `supabase_db_careeros` |
| Source image | `public.ecr.aws/supabase/postgres:17.11.0.018` |
| **Source PostgreSQL version** | **17.11** |
| `pg_dump` version in container | 17.11 |
| Database size | 12 MB |
| Storage objects | **0** (`storage.objects` count) |
| Storage volume size | 0 B |
| Docker data volume | `supabase_db_careeros` — 82.01 MB |

**Correction to the approved design:** the plan assumed PostgreSQL 16. The source is 17.11, and a
PG17 dump cannot be restored into PG16. The target image is therefore `postgres:17-alpine`
(verification container reported exactly 17.11). `docs/LOCAL_FIRST_ARCHITECTURE.md` was updated.

### 1. Backup artefacts

| Artefact | Value |
|---|---|
| File | `backups/2026-11-10-pre-migration.dump` |
| Format | PostgreSQL custom (`-Fc`) |
| Size | 452,772 bytes |
| SHA-256 | `3B5CF9317A6AF92DF8C9B5BAE3E31A2B00E352BD4633823CA16BEBB89EDB2998` |
| Manifest | `backups/2026-11-10-pre-migration-manifest.txt` (760 objects) |
| Manifest coverage | all 12 policies, 4 tables, enum, functions, triggers, indexes, constraints |

`backups/` and `var/` were added to `.gitignore`; dumps never enter version control.

### 2. Archive integrity

`pg_restore -l` parsed the archive and listed 760 objects, including:

```
POLICY public career_profiles career_profiles_select_member postgres
POLICY public users users_select_self postgres
POLICY public workspace_members workspace_members_select postgres
POLICY public workspaces workspaces_select_member postgres
… 12 in total
```

### 3. Restore verification

Performed in a **separate disposable PostgreSQL 17.11 container** (`careeros_verify_pg` on
`127.0.0.1:55434`). The Supabase container, its volume and its data were never targeted by a restore.

Two Supabase-provided objects are required for a faithful restore of the dump, so minimal stubs were
created in the scratch database: the `authenticated`/`anon`/`service_role` roles, and `auth.users`
containing the single source user id (`b5ec8754-a39f-46e1-a392-90def69debc1`) plus an `auth.uid()`
function. This mirrors the environment the dump was taken from; it does not modify the source.

```
$ pg_restore --no-owner --no-privileges --schema=public /tmp/backup.dump
restore exit: 0
error lines: 0
```

### 4. Object comparison (source vs restored)

| Item | Source | Restored |
|---|---|---|
| `public.users` rows | 1 | 1 |
| `public.workspaces` rows | 1 | 1 |
| `public.workspace_members` rows | 1 | 1 |
| `public.career_profiles` rows | 1 | 1 |
| Policies | 12 | 12 |
| Triggers | 3 | 3 |
| Functions (`public`) | 4 | 4 |
| Enums (`public`) | 1 | 1 |
| Tables with RLS enabled | 4 | 4 |

### 5. Content comparison (row-level checksums)

| Table | Source MD5 | Restored MD5 | Match |
|---|---|---|---|
| `users` | `c4c98866a6d2ff8db2b288a5de89b389` | same | ✅ |
| `workspaces` | `e91faaacbf9abbd9bd7a0c56229b5d4b` | same | ✅ |
| `workspace_members` | `a705a24f4e89b01fc4e3f91602d2e833` | same | ✅ |
| `career_profiles` | `504c706dd080e45acbc4147a293e60ea` | same | ✅ |

**Verdict: IDENTICAL.** The backup is complete and restorable, not merely present.

### 6. Notes for later stages

1. **PostgreSQL major version is 17**, not 16. All stages must target `postgres:17-alpine`.
2. The dump contains Supabase-internal schemas (`auth`, `storage`, `realtime`, `graphql`) and
   Supabase roles. The migration copies only `public` data; Better Auth creates its own `auth` schema.
   A full-database restore into a plain cluster is therefore *not* the cutover mechanism — the
   verified `public` restore is.
3. `storage.objects` is empty and the storage volume is 0 B, confirming there is no binary storage to
   migrate. The local filesystem adapter starts empty.
4. The backup depends on `auth.users` only through one foreign key (`users_id_fkey`). When copying
   data in Stage 4, the Better Auth `auth.user` row must exist first — the copy order is already
   planned that way.
5. **Stage 0 caveat:** the compatibility suite ran on PostgreSQL 16. Stage 3 must re-run it against 17
   before the schema is accepted.

### Acceptance criteria

| Criterion | Result |
|---|---|
| Backup exists and is non-trivial | ✅ 452,772 bytes |
| Archive parses completely | ✅ 760 objects listed |
| Restore succeeds with no errors | ✅ exit 0, 0 errors |
| Row counts match | ✅ 4/4 tables |
| Content matches | ✅ all four content hashes identical |
| Schema objects match | ✅ policies, triggers, functions, enum, RLS |
| Source data untouched | ✅ no write to the Supabase database |
| Rollback available | ✅ archive retained in `backups/` (gitignored) |

### Cleanup

The verification container `careeros_verify_pg` was removed after the checks. No Docker volume was
created for it. `supabase_db_careeros` and its volumes remain untouched and running.

---

## Stage 2 — Local PostgreSQL and role model

**Date:** 2026-11-10
**Status:** ✅ Complete — 26/26 acceptance checks pass
**Scope:** local PostgreSQL 17 container, persistent volume, port preflight, three-role separation,
permission assertions, persistence across container recreation.

### 1. Compose configuration

`docker-compose.yml` (project `careeros`):

- image `postgres:17-alpine` → server reports **17.11**, matching the source major version
- container `careeros_postgres`, `restart: unless-stopped`, `no-new-privileges`, 256 MB `shm`
- `POSTGRES_DB=careeros`, `POSTGRES_USER=postgres` (bootstrap superuser only)
- `PGDATA=/var/lib/postgresql/data/pgdata` (subdirectory inside the mount)
- port binding `127.0.0.1:${CAREEROS_PG_PORT:-5432}:5432` — **loopback only**
- named volume `careeros_pgdata`, explicitly named so it cannot be confused with the existing
  Supabase, `hikkari-*`, `docker_postgres_data` or `my-turborepo_*` volumes
- healthcheck `pg_isready`, 5 s interval, 12 retries, 15 s start period
- log rotation 10 MB × 3

### 2. Port preflight

`scripts/db-env.mjs` runs before compose:

1. If `careeros_postgres` is already running, reuse its published port (restart-safe).
2. Otherwise try to bind `127.0.0.1:5432`; if taken, try `127.0.0.1:55432`.
3. Persist the choice as `CAREEROS_PG_PORT` in `.env`.
4. Fail with a clear message if neither port is free.

Result on this host:

```json
{ "envFile": "created", "generatedSecrets": [3], "port": 5432, "fallbackUsed": false }
```

Ports 54321/54322 (Supabase) and 15432/6379/6432 (unrelated stacks) are unaffected.

### 3. Role model

Created idempotently by `scripts/db-init.mjs` using the bootstrap superuser, then never used again.

| Role | Login | Attributes | Purpose |
|---|---|---|---|
| `careeros_owner` | yes | `NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOREPLICATION` | owns the database and schema; migrations/DDL only |
| `careeros_app` | yes | same, plus `NOINHERIT`, `CONNECTION LIMIT 20` | the only runtime login; must `SET ROLE` for tenant queries |
| `careeros_authenticated` | no | `NOLOGIN` | policy target assumed inside tenant transactions |

Supporting grants:

- `grant careeros_authenticated to careeros_app`
- `alter database careeros owner to careeros_owner`
- `revoke create on database careeros from public`
- `grant usage on schema public to careeros_app, careeros_authenticated`
- default privileges for `careeros_owner` in `public`: DML on future tables, usage/select on
  sequences, execute on functions → granted to `careeros_authenticated`

The runtime role receives **no** direct table privileges; everything flows through the policy role.

### 4. Permission and security verification

`scripts/verify-db-roles.mjs` → **26/26 passed**:

```
PASS  container health is 'healthy'                                 healthy
PASS  postgres is bound to loopback only                            host=127.0.0.1 port=5432
PASS  published port matches .env                                   binding=5432 env=5432
PASS  persistent volume careeros_pgdata exists
PASS  careeros_owner is not a superuser                             rolsuper=false
PASS  careeros_owner cannot bypass RLS                              rolbypassrls=false
PASS  careeros_app logs in                                          rolcanlogin=true
PASS  careeros_app is not a superuser                               rolsuper=false
PASS  careeros_app cannot bypass RLS                                rolbypassrls=false
PASS  careeros_app cannot create databases or roles                 createdb=false createrole=false
PASS  careeros_app does not inherit privileges (SET ROLE required)  rolinherit=false
PASS  careeros_authenticated cannot log in                          rolcanlogin=false
PASS  migration role owns the database                              owner=careeros_owner
PASS  runtime role owns no relations                                relations=0
PASS  runtime role is a member of the policy role only              authenticated=true owner=false
PASS  migration credentials can run DDL
PASS  runtime role cannot create tables                             sqlstate 42501
PASS  runtime role cannot create schemas                            sqlstate 42501
PASS  runtime role cannot create roles                              sqlstate 42501
PASS  runtime role cannot create databases                          sqlstate 42501
PASS  runtime role cannot alter the database                        sqlstate 42501
PASS  runtime role cannot escalate to the migration role            sqlstate 42501
PASS  runtime role has no CREATE on schema public                   can_create=false
PASS  RLS hides rows from a policy-less table                       rows_visible=0
PASS  runtime role cannot read tenant tables without SET ROLE       sqlstate 42501
PASS  runtime cannot switch row_security off                        sqlstate 42501
```

The RLS probes use a temporary policy-less table: the owner inserts and can see the row, the runtime
sees **0 rows** through the policy role, and `set row_security = off` is rejected with `42501`. The
probe schema was dropped afterwards.

### 5. Persistence test

| Step | Result |
|---|---|
| Write marker row as `careeros_owner` | 1 row |
| `docker compose restart postgres` → read | **1 row**, same timestamp |
| `docker compose down` (**no `-v`**) | container removed, volume `careeros_pgdata` still present |
| `docker compose up -d --wait` | new container id (`740ee7324002` → `36e44d85b9f7`) |
| Read after recreation | **1 row**, same timestamp `2026-11-10 19:04:31.521+00` |
| Re-run `pnpm pg:verify` after recreation | **26/26 passed** (roles survived) |

`docker compose down -v` was never executed. The probe table was dropped after the test.

### 6. Container health

```
status=running health=healthy restarts=0 image=postgres:17-alpine server=17.11
```

### 7. Credential handling

- `.env` is created by the preflight script with 3 generated 32-character secrets.
- `git check-ignore .env` → ignored by `.gitignore:14`.
- No `.env` or `.env.local` file is tracked (`git ls-files` → 0).
- Every generated password value was searched across tracked files with `git grep -F` → **0 leaks**.
- `.env.example` contains placeholders only.

### 8. Files

| File | Change |
|---|---|
| `docker-compose.yml` | new |
| `scripts/db-env.mjs` | new — port preflight + env bootstrap |
| `scripts/db-init.mjs` | new — idempotent role creation |
| `scripts/verify-db-roles.mjs` | new — 26 acceptance checks |
| `scripts/db-persistence.mjs` | new — persistence probe |
| `package.json` | `pg:up`, `pg:down`, `pg:init`, `pg:verify`, `pg:status` |
| `.env.example` | documents the infrastructure secrets and script behaviour |
| `.env` | generated locally, **git-ignored, not committed** |

### Acceptance criteria

| Criterion | Result |
|---|---|
| PostgreSQL 17 in use | ✅ 17.11 |
| Dedicated named volume | ✅ `careeros_pgdata` |
| Loopback-only binding | ✅ `127.0.0.1:5432` |
| Port preflight with fallback | ✅ 5432 chosen, 55432 implemented |
| Runtime role has no DDL/ownership | ✅ assertions pass |
| Runtime role cannot bypass RLS | ✅ attribute + behavioural probes |
| Migration and runtime credentials separate | ✅ distinct roles and passwords |
| Data survives restart and recreation | ✅ identical row and timestamp |
| Supabase untouched | ✅ data intact, volumes untouched |
| No credentials in Git | ✅ 0 leaks |

---

## Stage 3 — Drizzle schema, RLS and invariants

**Date:** 2026-11-10
**Status:** ✅ Complete — 25 database tests pass, full suite 59/59
**Scope:** re-express the approved 35-table design in Drizzle, generate migrations, implement the
rewritten RLS surface, and add the approval/immutability invariants now (per the approved D9
modification) without any approval UI or automation.

### 1. What was built

| Object | Count |
|---|---|
| Public application tables | **35** |
| Better Auth tables (`auth` schema) | 4 (`user`, `session`, `account`, `verification`) |
| Domain enums | 25 |
| Foreign keys | 94 (composite tenant FKs on the approval chain) |
| Unique indexes / constraints | 38 |
| CHECK constraints | 22 |
| RLS policies | **124** |
| Triggers | updated_at × 19, append-only × 3, submitted-document immutability × 1 |

### 2. Migrations

| File | Origin |
|---|---|
| `packages/database/drizzle/0000_*.sql` | generated by `drizzle-kit generate` (60 KB) |
| `packages/database/drizzle/0001_rls_and_invariants.sql` | hand-written custom migration (12.6 KB), created with `drizzle-kit generate --custom` |
| `packages/database/drizzle/meta/*` | Drizzle journal/snapshots |

`0001` contains: `current_user_id()`, membership helpers, `set_updated_at()`, `forbid_update()`,
`prevent_submitted_version_mutation()`, the `documents.current_version_id` FK, updated_at triggers,
append-only guards, the document immutability trigger, all 124 policies, and the grants.

Reproducibility is proven by `pnpm db:test:setup`, which drops and recreates `careeros_test` and
applies both migrations from scratch:

```json
{"database":"careeros_test","tables":39,"policies":124}
```

The development database `careeros` was migrated with the same files (39 tables).

### 3. Invariants now enforced by the database

| Invariant | Mechanism | Test |
|---|---|---|
| Approval payload integrity | `length(payload_hash) = 64` and `length(request_payload_hash) = 64` | ✅ |
| Approval expiry | `expires_at > created_at` | ✅ |
| Single-use approval | partial unique `(application_id, approval_type) where consumed_at is null and revoked_at is null` | ✅ |
| Approval cannot be deleted once used | `submission_attempts.approval_id` FK `ON DELETE RESTRICT` | ✅ |
| Submission idempotency | unique `idempotency_key` + unique `approval_id` | ✅ |
| Document immutability after submission | trigger on `document_versions` (update **and** delete) | ✅ |
| Claim traceability | `document_claims` → version FK, `fact_type` + `fact_id` recorded | ✅ |
| Deterministic score / hard gate | `overall_score between 0 and 100`, band capped when `hard_requirement_failures` is non-empty | ✅ |
| No fabricated achievements | approval blocked for `needs_evidence`/`excluded`; metric requires evidence | ✅ |
| One active application per job | partial unique index excluding terminal statuses | ✅ |
| Append-only assessments/events/audit | trigger + no update policy | ✅ |
| Tenant isolation | RLS + composite FKs | ✅ |
| Secrets never exposed to the policy role | `integration_tokens` has no policy and all grants revoked | ✅ |

### 4. Test results

```
✓ tests/database/approval.test.ts   (10 tests)
✓ tests/database/rls.test.ts        (8 tests)
✓ tests/database/schema.test.ts     (7 tests)
✓ tests/integration/rls.test.ts     (11 tests)   ← existing Supabase suite, unaffected
✓ packages/ai/src/providers.test.ts (19 tests)
✓ packages/core/...completeness.test.ts (4 tests)

Test Files  6 passed (6)
     Tests  59 passed (59)
```

`pnpm typecheck` (6 projects), `pnpm lint`, and `pnpm build` all pass.

### 5. Deviations from the design document (recorded, not silent)

1. **PostgreSQL 17**, not 16 (source is 17.11; a PG17 dump cannot restore into PG16).
2. **Role names** are `careeros_owner` / `careeros_app` / `careeros_authenticated`; all policies are
   retargeted accordingly and `auth.uid()` is replaced by `current_user_id()`.
3. **`users.id` references `auth.user(id)`** (Better Auth) instead of Supabase's `auth.users`. The
   signup trigger is gone; provisioning moves to the API in Stage 5.
4. **Composite tenant FKs** are used across the approval chain (applications, approvals, submission
   attempts, documents, versions, claims, jobs, requirements, assessments, events, attachments,
   answers, reminders, integrations) so cross-tenant references are impossible. Career-content
   tables use profile-scoped FKs plus RLS.
5. **`(id, workspace_id)` uniqueness is declared as a `UNIQUE` constraint**, not a unique index.
   PostgreSQL adds composite FKs before indexes in the generated migration order, so an index-only
   definition fails at migration time.
6. **`audit_logs.ip` is `text`** rather than `inet` (simpler with the Drizzle schema; no behaviour
   change at this stage).
7. **`integration_tokens` secret columns are `text`**, holding application-encrypted values, rather
   than `bytea`. Encryption is implemented in Stage 5; the columns stay owner-only.
8. **`documents.current_version_id`** is intentionally declared without a FK in Drizzle (circular
   declaration) and constrained in the custom migration instead.

### 6. Open item carried into Stage 5

The Stage 0 Better Auth suite has **not** been re-run against PostgreSQL 17. The Stage 3 suite runs
on 17 and covers RLS and schema behaviour, but Better Auth itself will be exercised against this real
schema when the Fastify API is wired (Stage 5). Re-running the old spike would require recreating its
`spike_*` roles in the live cluster, which is why it is deferred rather than forced.

### 7. Files

| File | Change |
|---|---|
| `packages/database/src/schema/{enums,auth,app,index}.ts` | new — full schema |
| `packages/database/drizzle.config.ts` | new |
| `packages/database/drizzle/0000_*.sql`, `0001_rls_and_invariants.sql`, `meta/*` | new |
| `packages/database/package.json` | `./schema` export, Drizzle deps, `db:generate` |
| `scripts/db-migrate.mjs`, `scripts/db-test-setup.mjs` | new |
| `tests/database/{helpers,schema,rls,approval}.test.ts` | new — 25 tests |
| `package.json` | `db:test:setup`, `db:test`, root `drizzle-orm` dev dependency |
| `vitest.config.ts` | `fileParallelism: false` for shared-database suites |
| `pnpm-workspace.yaml` | `allowBuilds: esbuild: true` (pnpm 11 setting) |

### Acceptance criteria

| Criterion | Result |
|---|---|
| Migrations apply to an empty database | ✅ reproducible via `db:test:setup` |
| Schema matches the approved design | ✅ 35 public + 4 auth tables, 25 enums |
| RLS on every tenant table, none on secrets | ✅ 124 policies, 0 on `integration_tokens` |
| Approval hashing / expiry / single use | ✅ DB constraints tested |
| Document immutability | ✅ trigger blocks update and delete |
| Submission idempotency | ✅ two independent unique keys |
| Claim traceability | ✅ FK + fact reference |
| Deterministic score + hard gate | ✅ CHECK constraint tested |
| No regression in the Phase 1 app | ✅ typecheck, lint, build, all tests |

---

## Stage 4 — Verified data copy

**Date:** 2026-11-10
**Status:** ✅ Complete — 16/16 acceptance checks pass, idempotent on re-run
**Scope:** copy the live Supabase data into the local-first database and prove it is identical.

### 1. Direction and guarantees

| | |
|---|---|
| Source | `supabase_db_careeros` on `127.0.0.1:54322` (PostgreSQL 17.11) |
| Target | `careeros_postgres` on `127.0.0.1:5432` (PostgreSQL 17.11) |
| Source access | `SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY` — the copy cannot write to Supabase |
| Target access | `careeros_owner` (migration role), single transaction, rolled back on any assertion failure |
| Idempotency | every insert uses `ON CONFLICT DO NOTHING`; `--reset` truncates the **target** only |

### 2. Mapping

| Source | Target | Notes |
|---|---|---|
| `public.users` | `auth.user` | `id` preserved, `name` from `full_name`/email, `email_verified = true` |
| `public.users` | `public.users` | application profile record, FK to `auth.user` |
| `public.workspaces` | `public.workspaces` | verbatim, includes `char(3)` currency |
| `public.workspace_members` | `public.workspace_members` | verbatim |
| `public.career_profiles` | `public.career_profiles` | verbatim, including `jsonb` links |

Row counts: 1 user, 1 workspace, 1 membership, 1 profile, 1 auth identity.

### 3. Two real copy defects found and fixed

These were caught by the checksum comparison, not by row counts — which is exactly why the check
exists.

1. **Timestamps were silently truncated to milliseconds.** The `pg` driver parsed `timestamptz` into a
   JS `Date`, dropping microseconds (`12:58:13.279278` → `12:58:13.279`). Fixed by registering type
   parsers that keep `timestamptz`/`timestamp` as their exact server text.
2. **`jsonb` was corrupted into a PostgreSQL array.** The driver parsed `other_links` (`[]`) into a JS
   array and re-serialised it as `'{}'`. Fixed by keeping `json`/`jsonb` as raw text and casting the
   parameter (`$17::jsonb`).

Both would have passed a row-count check and produced subtly wrong data.

### 4. Acceptance checks (16/16)

```
PASS  users: row count matches                               source=1 target=1
PASS  users: content checksum identical                      3e7a52e9a5ad
PASS  workspaces: row count matches                          source=1 target=1
PASS  workspaces: content checksum identical                 4392c6faa0e3
PASS  workspace_members: row count matches                   source=1 target=1
PASS  workspace_members: content checksum identical          7e21e82a6edc
PASS  career_profiles: row count matches                     source=1 target=1
PASS  career_profiles: content checksum identical            61faecc44f92
PASS  every user has a Better Auth identity                  n=0
PASS  every workspace has a valid owner                      n=0
PASS  no orphan memberships                                  n=0
PASS  no orphan profiles                                     n=0
PASS  each workspace has exactly one owner                   n=0
PASS  each user has exactly one profile                      n=0
PASS  migrated user reads exactly one workspace through RLS  rows=1
PASS  migrated user reads exactly one profile through RLS    rows=1
```

Checksums are computed with an explicit column list and `json_build_object`, so they are independent
of physical column order (the two schemas were created by different tools).

The last two checks connect as `careeros_app`, assume `careeros_authenticated`, set the migrated
user's claim, and read through RLS — proving the copied data is usable by the runtime path, not just
present.

### 5. Idempotency and source safety

| Check | Result |
|---|---|
| Second run without `--reset` | counts unchanged (1/1/1/1), still 16/16 |
| Source rows after both runs | `users=1 workspaces=1 profiles=1` — unchanged |
| Source session mode | read-only; a write would raise |

### 6. Rollback

1. Target only: `node scripts/migrate-source-data.mjs --reset` truncates and re-copies.
2. Full: recreate `careeros` and re-run migrations + copy.
3. Ultimate: the Stage 1 archive `backups/2026-11-10-pre-migration.dump` restores the source state.

The Supabase container and its volumes remain untouched and still contain the original data.

### 7. Files

| File | Change |
|---|---|
| `scripts/migrate-source-data.mjs` | new — copy with in-transaction integrity assertions |
| `scripts/verify-data-migration.mjs` | new — 16 independent checks |
| `package.json` | `db:copy`, `db:verify:copy` |

### Acceptance criteria

| Criterion | Result |
|---|---|
| Data copied into the local database | ✅ 4 tables + Better Auth identity |
| Row counts match source | ✅ |
| Content identical, not just counts | ✅ 4/4 checksums |
| Referential integrity | ✅ 0 orphans, 1 owner/workspace, 1 profile/user |
| Runtime can read migrated data through RLS | ✅ |
| Copy is repeatable | ✅ idempotent |
| Source unmodified | ✅ read-only session, counts unchanged |
| Rollback available | ✅ reset script + Stage 1 archive |
| No regression | ✅ typecheck, lint, 59/59 tests |

---

## Stage 5 — Fastify API core

**Date:** 2026-11-10
**Status:** ✅ Complete — 9 API tests, full suite 68/68, process boots and serves
**Scope:** the Fastify application, authentication, tenant context, and the first versioned
endpoints (health, session, profile). This also covers the profile port originally planned for Stage 6.

### 1. Application shape

`apps/api` is a separate Fastify 5 process on `127.0.0.1:4000` (loopback only):

| Concern | Implementation |
|---|---|
| App factory | `buildApp(config)` returns `{ app, mailbox, pool }` so tests `inject` without a listener |
| Config | Zod-validated env; loads the nearest `.env` (works from repo root or `apps/api`) |
| Logging | pino with redaction of `cookie`, `authorization`, `set-cookie`, `*.token`, `*.password` |
| Request ids | `randomUUID()` on every request, echoed in every error body |
| Errors | `{ error: { code, message, issues? }, requestId }`; 401/403/404/400/429/500 |
| Security | `@fastify/helmet`, `@fastify/rate-limit` (300/min global, 40/min on `/api/auth/*`) |
| Shutdown | `onClose` drains the pool; SIGINT/SIGTERM close the server |
| Trust boundary | API binds to loopback; the browser never talks to it directly (next stage proxies) |

### 2. Provisioning without owner credentials

Creating a workspace for a brand-new account happens before that account has any membership, so RLS
would block it. Instead of handing the runtime the migration role, a `SECURITY DEFINER` function does
exactly one job:

```
public.provision_account(p_user_id, p_email, p_name) returns uuid
  - advisory lock per user (concurrent-safe)
  - insert public.users, workspace, owner membership, empty profile
  - idempotent: returns the existing workspace when one exists
  - EXECUTE granted to careeros_app only
```

`careeros_owner` credentials are **not** present in the API process at all. The function is also the
repair path: if Better Auth's `after` hook failed, the session resolver provisions on the next request.

### 3. Authentication

- Better Auth mounted as a catch-all at `/api/auth/*`, forwarding multiple `Set-Cookie` values as an
  array.
- Magic link only; links are written to the local file mailbox (`var/mail`, 0600, git-ignored) and
  kept in memory for tests.
- `advanced.database.generateId: "uuid"` — verified against PostgreSQL 17, closing the Stage 3
  open item.
- Session cookies are `HttpOnly` and `SameSite=Lax` (asserted earlier in Stage 0; unchanged here).

### 4. Endpoints

| Method | Route | Behaviour |
|---|---|---|
| GET | `/api/v1/health` | `{ status, database: "reachable", latencyMs }` |
| GET | `/api/v1/session` | 401 without a session; otherwise user + workspace + role |
| GET | `/api/v1/profile` | tenant-scoped read through RLS |
| PATCH | `/api/v1/profile` | Zod validation, field issues on 400, tenant-scoped write |
| `*` | `/api/auth/*` | Better Auth |

The API boundary is **camelCase** (`fullName`, `totalExperienceMonths`); database columns stay
snake_case. The web client will adopt this in the next stage.

### 5. Test results

```
✓ tests/api/api.test.ts  (9 tests)
✓ tests/database/*       (25 tests)
✓ tests/integration/rls  (11 tests, unchanged)
✓ packages/ai            (19 tests)
✓ packages/core          (4 tests)

Test Files  7 passed (7)
     Tests  68 passed (68)
```

The API suite covers: health + DB connectivity; 401 unauthenticated; magic-link sign-in with
provisioning and workspace context; exactly one workspace on repeated sign-in; profile read/update
round trip; 400 with a field-level issue for an invalid URL; rejection of a smuggled `workspaceId`
(strict schema); logout invalidating the session; structured 404 with a request id.

Manual boot check (pnpm api:start):

```
GET /api/v1/health  -> 200 {"status":"ok","database":"reachable","latencyMs":29}
GET /api/v1/session -> 401
```

### 6. Defects and decisions found while building

1. **Node ESM cannot resolve extensionless relative imports.** Running the app with plain `node` fails
   with `ERR_MODULE_NOT_FOUND`; the codebase uses bundler-style imports. Added `tsx@4.23.15` for the
   API process. A compiled build remains an option later.
2. **`.env` was not found when started from `apps/api`.** The loader now walks up to three
   directories, so both `pnpm api:start` and root-level commands work.
3. **`country` is NOT NULL**, so a `null` patch would have failed at the database. The route strips a
   null country and the patch type is derived from the Drizzle table rather than hand-written.
4. **Fastify deprecation:** `disableRequestLogging` is deprecated in 5.12; removed (test logging is
   already disabled via `logger: false`).

### 7. Files

| File | Change |
|---|---|
| `apps/api/**` | new — app factory, config, auth, mailbox, services, routes, server |
| `packages/database/src/drizzle.ts` | new — `createDb`, `withTenantTx` |
| `packages/database/src/repositories/drizzle/identity.ts` | new — membership + profile queries |
| `packages/database/drizzle/0002_provisioning_function.sql` | new — `provision_account` |
| `packages/database/package.json` | `./drizzle` export, `pg` dependency |
| `tests/api/**` | new — 9 tests |
| `tests/database/helpers.ts` | exposes `authSecret` |
| `scripts/db-env.mjs` | generates `BETTER_AUTH_SECRET`, sets API defaults |
| `.env.example`, `package.json` | API settings, `api:dev` / `api:start` |

### Acceptance criteria

| Criterion | Result |
|---|---|
| Fastify app builds and runs | ✅ booted on :4000, health 200 |
| Health reports database connectivity | ✅ |
| Session requires authentication | ✅ 401 |
| Magic-link sign-in provisions exactly one workspace | ✅ |
| Tenant context resolved server-side, never from the request | ✅ |
| Profile read/update through RLS | ✅ |
| Validation errors shaped with field issues | ✅ |
| Errors structured with request ids | ✅ |
| No owner credentials in the API | ✅ provisioning via SECURITY DEFINER |
| Better Auth verified on PostgreSQL 17 | ✅ |
| No regression | ✅ typecheck, lint, 68/68 tests |

---

## Stage 7 — Frontend rewiring to the API

**Date:** 2026-11-11
**Status:** ✅ Complete — browser flow verified end to end, 68/68 tests, build green
**Scope:** remove Supabase from the web app and route every read/write through the Fastify API.

### 1. What changed

| Concern | Before | After |
|---|---|---|
| Data access | `@supabase/supabase-js` in Server Components | `lib/api.ts` calls Fastify over loopback with the session cookie forwarded |
| Auth | Supabase magic link + `/auth/confirm` token exchange | Better Auth client (`better-auth/react`) posting to `/api/auth/*` |
| Session gate | Supabase middleware refreshing cookies | `proxy.ts` checks for a session cookie; the API is the authority |
| Mutations | Next route handler `/api/v1/profile` | Fastify `/api/v1/profile` through a Next rewrite |
| Sign-out | `supabase.auth.signOut()` | server route → API sign-out, clearing cookies forwarded to the browser |
| Field naming | snake_case rows from Supabase | camelCase at the API boundary |

`next.config.ts` adds same-origin rewrites for `/api/auth/*` and `/api/v1/*` → `http://127.0.0.1:4000`.
The browser never makes a cross-origin request, so cookies stay first-party and no CORS is involved.

### 2. Removed

| File / package | Reason |
|---|---|
| `apps/web/src/lib/supabase/{client,server,middleware}.ts` | Supabase client plumbing |
| `apps/web/src/app/auth/confirm/route.ts` | token-hash exchange; Better Auth verifies the link |
| `apps/web/src/app/api/v1/profile/route.ts` | moved to Fastify |
| `apps/web/src/lib/env.ts`, `components/workspace-setup-notice.tsx` | obsolete |
| `packages/core/src/auth/context.ts`, `profile/service.ts` | Supabase-coupled services |
| `packages/database/src/{server,browser,types,database.types}.ts`, `repositories/{profiles,workspaces}.ts` | Supabase clients and generated types |
| `@supabase/supabase-js`, `@supabase/ssr` | dependencies (web **and** database package) |

`packages/core` now has no database dependency at all; `packages/database` only exports Drizzle.

### 3. Legacy Supabase isolation

The Phase 1 Supabase test (`tests/integration/rls.test.ts`) still runs until the stack is
decommissioned. Its credentials moved to `tests/.env.supabase.local` (git-ignored) so no Supabase
values remain in the application environment. `apps/web/.env.local` now contains only
`API_INTERNAL_URL` and `NEXT_PUBLIC_SITE_URL`.

### 4. End-to-end verification

Both processes running (`pnpm api:start`, `pnpm dev`), driven by Playwright:

```
landing resolved to: /login
received magic link: yes
post-verification location: /overview
profile save feedback: Profile saved.
persisted full name after reload: Ratnesh Sahu
console errors captured: 0
```

Screenshots regenerated in `docs/screenshots/`: login, link-sent, overview, empty profile, saved
profile, jobs placeholder, overview after save.

### 5. Checks

| Check | Result |
|---|---|
| `pnpm typecheck` | ✅ 6 projects |
| `pnpm lint` | ✅ clean (new boundary rules) |
| `pnpm test` | ✅ 68/68 |
| `pnpm build` | ✅ 14 routes |
| Supabase imports in app code | ✅ 0 |
| Supabase packages declared | ✅ 0 |
| Email/password flows | unchanged (passwordless magic link) |

### 6. Findings

1. **Stale `.next/types/validator.ts`** kept typechecking deleted routes after they were removed.
   Deleting `.next` fixed it; it regenerates correctly.
2. **`BETTER_AUTH_URL` must be the *public* origin** (3001), not the API port, so generated magic
   links point at the Next proxy. The API's own listener is unchanged.
3. **Relative paths in `.env`** (such as `MAIL_DIR`) now resolve against the repository root, not the
   process cwd, so `var/mail` is in one predictable place regardless of how the API is started.
4. The new lint boundary forbids `@careeros/database`, `pg`, `drizzle-orm` and `@careeros/api` inside
   `apps/web`, so the "no database in the browser" rule is enforced rather than documented.

### 7. Files

| Area | Change |
|---|---|
| `apps/web/src/lib/api.ts`, `lib/auth-client.ts` | new |
| `apps/web/src/proxy.ts`, `next.config.ts` | rewrites + cookie gate |
| `apps/web/src/app/{page,login/page,auth/signout/route}.tsx`, `(app)/**` | API-backed |
| `apps/web/src/features/auth/login-form.tsx`, `features/career/profile-form.tsx` | auth client + API error shape |
| `packages/core/src/{index,profile/completeness,profile/completeness.test}.ts` | camelCase facts, Supabase services removed |
| `packages/database/src/index.ts`, `package.json` | Drizzle-only |
| `apps/api/src/config/env.ts` | project-root-relative mail dir |
| `scripts/capture-screenshots.mjs` | reads `var/mail` instead of Mailpit |
| `.env.example`, `apps/web/.env.local` | new runtime configuration |
| `docs/screenshots/*` | regenerated from the new stack |

### Acceptance criteria

| Criterion | Result |
|---|---|
| Login → email → verify → overview | ✅ |
| Profile edit persists across reload | ✅ |
| Login page redirects authenticated users | ✅ |
| Sign-out clears the session | ✅ |
| No Supabase package or import in the web app | ✅ |
| Web app cannot import the database | ✅ lint-enforced |
| 0 console errors in the browser flow | ✅ |
| Typecheck, lint, tests, build | ✅ |

---

## Stage 9 — Background jobs with pg-boss

**Date:** 2026-11-11
**Status:** ✅ Complete — 4 job tests, 29 role checks, full suite 72/72
**Scope:** durable job runtime on the existing PostgreSQL, no Redis, with the queue isolated from
application data.

> **Stage 8 (local storage) was deferred, deliberately.** Nothing in the current product writes
> files: Supabase Storage was never used (0 objects) and resume upload is a Phase 2 feature. Building
> a storage package now would be an unused module. It will be implemented with its first consumer in
> Phase 2, against the `StorageAdapter` design already documented.

### 1. Role separation

pg-boss needs DDL to manage its own tables. Rather than hand the API the migration role (or the app
role, which must stay non-DDL), it gets a third role:

| Role | Scope |
|---|---|
| `careeros_owner` | migrations and schema ownership (never in the API process) |
| `careeros_app` | runtime tenant queries, `NOINHERIT`, no DDL |
| `careeros_authenticated` | policy target, NOLOGIN |
| **`careeros_jobs`** | **owns only the `pgboss` schema**; no access to application tables |

The `pgboss` schema is created by the role bootstrap and owned by `careeros_jobs`. pg-boss runs with
`createSchema: false`, so it never attempts DDL on the database itself — only inside its own schema.

### 2. Runtime

| Concern | Implementation |
|---|---|
| Start | `apps/api/src/jobs/boss.ts` — `startJobs(config, { pool })` |
| In-process | `server.ts` starts it when `RUN_JOBS=true` (default) and stops it before closing |
| Standalone | `pnpm api:worker` → `apps/api/src/worker.ts` |
| Queue | `system.heartbeat`, `retryLimit: 2`, `retryDelay: 2`, `expireInSeconds: 60` |
| Handler | writes an `audit_logs` row through `withTenantTx`, using `userId`/`workspaceId` from the payload |
| Tenant context | **rebuilt from the payload on every execution**, never inherited from a connection |

### 3. Test results

```
✓ tests/jobs/jobs.test.ts (4 tests)

  executes a job and writes tenant-scoped audit evidence        2184ms
  cannot write outside the job's tenant, because RLS blocks it  9898ms
  deduplicates by singletonKey on a short queue                 4193ms
  retries a failing job before giving up                        4022ms
```

Full suite: **72 passed (8 files)**. `pnpm pg:verify`: **29/29** (three new queue-role assertions).

The cross-tenant test is the important one: a job carrying Alice's identity and Bob's workspace
retries, then fails, and **no audit row is written**. The queue cannot be used to escape RLS.

### 4. Findings

1. **pg-boss v12 exports `PgBoss` as a named export**, not a default. (`import { PgBoss } from "pg-boss"`.)
2. **`pollingIntervalSeconds` is not a constructor option** in this version — it lives in
   `JobPollingOptions`/work options.
3. **`createSchema: false` is required** for a least-privilege setup; otherwise pg-boss issues
   `CREATE SCHEMA` and needs `CREATE` on the database.
4. **Deduplication needs the `short` queue policy**, not `singleton`. `singleton` allows one *active*
   job per key but still queues duplicates; `short` drops a duplicate while one is queued or active.
5. `stop()` takes `{ graceful }`, not `{ wait }`.
6. Queue policy is fixed at creation, so tests recreate their queues to guarantee the policy under
   test.

### 5. Files

| File | Change |
|---|---|
| `apps/api/src/jobs/boss.ts` | new — lifecycle, queue, heartbeat handler |
| `apps/api/src/worker.ts` | new — standalone worker entry |
| `apps/api/src/server.ts` | starts/stops jobs with the API |
| `apps/api/src/config/env.ts` | jobs URL, `RUN_JOBS`, `JOBS_SCHEMA` |
| `scripts/db-env.mjs`, `db-init.mjs`, `db-test-setup.mjs` | jobs role, `pgboss` schema |
| `scripts/verify-db-roles.mjs` | queue-role assertions |
| `tests/jobs/jobs.test.ts` | new — 4 tests |
| `.env.example`, `package.json`s | configuration and scripts |

### Acceptance criteria

| Criterion | Result |
|---|---|
| Jobs run without Redis | ✅ same PostgreSQL |
| Queue role cannot touch application data | ✅ owns nothing in `public` |
| Job executes and records evidence | ✅ |
| Tenant context re-established per job | ✅ |
| Cross-tenant job cannot write | ✅ RLS blocks, job fails |
| Deduplication by singleton key | ✅ `short` policy |
| Failing job retries | ✅ |
| API boots with the queue in-process | ✅ debug log confirms |
| No regression | ✅ 72/72, typecheck, lint, build |

---

## Stage 10 — Cleanup and documentation

**Date:** 2026-11-11
**Status:** ✅ Complete — 61/61 tests, typecheck, lint and build green
**Scope:** remove the last Supabase-shaped tooling and make the documentation describe the system
that actually runs.

### 1. Removed

| Item | Reason |
|---|---|
| `db:start`, `db:stop`, `db:reset` scripts | Supabase CLI commands; the stack is no longer the runtime |
| `db:types` script | Regenerated `packages/database/src/database.types.ts`, a file deleted in Stage 7 |
| `tests/integration/rls.test.ts` | Tested the retired Supabase stack through its admin API |
| `tests/.env.supabase.local` | Credentials for that test only (git-ignored) |

The tenancy and approval guarantees the deleted suite covered are now asserted on the real system by
`tests/database/rls.test.ts` (8), `tests/database/approval.test.ts` (10) and `tests/jobs/jobs.test.ts`
(4). No guarantee lost coverage; the test count drops from 72 to **61** because the legacy suite's 11
cases targeted a database that is no longer authoritative.

### 2. Repurposed

`scripts/db-inspect.mjs` now inspects the **local** database using the `careeros_owner` credentials
from `.env`, printing tables with their RLS flag, per-table policy counts, triggers and enum count.
It replaces the Supabase-era version that read a deleted env file.

### 3. Documentation

| Document | Change |
|---|---|
| `README.md` | Rewritten for the local-first runtime: prerequisites, first run (`pg:up` → `pg:init` → migrate → `api:dev` + `dev`), magic-link mailbox in `var/mail`, full script table, layout, and the enforced architecture rules |
| `ARCHITECTURE.md` | Banner: runtime superseded; design principles still apply |
| `DATABASE.md` | Banner: implemented as Drizzle, with the recorded deviations listed inline |
| `SECURITY.md` | Banner: authorization is now app-level + RLS on `current_user_id()`; no service role |
| `DEPENDENCIES.md` | Banner: historical evaluation; Supabase/Inngest/AI SDK are not in the runtime |
| `ROADMAP.md` | Banner: Phase 1 complete, migration Stages 0–10 done, Phase 2 next |
| `PHASE1_REPORT.md` | Banner: historical snapshot of the Supabase-era build |

The `supabase/` directory is **retained untouched** and excluded from lint, because Stage 11
decommissioning needs separate approval. Its config and migrations remain the historical record.

### 4. What intentionally remains

`scripts/migrate-source-data.mjs` and `scripts/verify-data-migration.mjs` still reference the source
Supabase database. They are the one-time, auditable record of the data migration and are kept until
Stage 11 removes the stack.

### 5. Verification

| Check | Result |
|---|---|
| `pnpm typecheck` | ✅ 6 projects |
| `pnpm lint` | ✅ clean |
| `pnpm test` | ✅ 61/61 (7 files) |
| `pnpm build` | ✅ |
| Supabase scripts in `package.json` | ✅ none |
| Supabase imports in application code | ✅ none |
| Documentation describes the running system | ✅ README rewritten, banners added |

### 6. Files

| File | Change |
|---|---|
| `README.md` | rewritten |
| `package.json` | removed four Supabase scripts |
| `scripts/db-inspect.mjs` | repurposed for the local database |
| `tests/integration/rls.test.ts` | deleted |
| `docs/{ARCHITECTURE,DATABASE,SECURITY,DEPENDENCIES,ROADMAP,PHASE1_REPORT}.md` | status banners |

### Acceptance criteria

| Criterion | Result |
|---|---|
| No Supabase tooling in the day-to-day workflow | ✅ |
| No obsolete scripts that write deleted files | ✅ |
| Tests reflect the live system only | ✅ |
| Documentation matches the running architecture | ✅ |
| Supabase artefacts preserved for Stage 11 | ✅ |

### Remaining

**Stage 11 — decommission.** Stop the Supabase stack, keep its volumes and files during a retention
window, and remove the migration-only scripts once the new stack has run cleanly. Requires separate
approval.

---

## Stage 11 — Supabase stopped; migration accepted

**Date:** 2026-11-11
**Status:** ✅ Complete — full acceptance passed with Supabase **not running**
**Scope:** stop the old stack without destroying anything, and prove the product runs entirely on the
local-first architecture.

### 1. What was done

```powershell
supabase stop
```

| Item | Before | After |
|---|---|---|
| Supabase containers running | 11 | **0** |
| Supabase containers present (incl. stopped) | 11 | **0** |
| Supabase volumes | 3 | **3 (retained)** |
| Ports 54321 / 54322 | listening | free |

No volume was touched, no file deleted, no `down -v`. Deletion of the `supabase/` directory and its
volumes remains a separate decision after a retention window.

### 2. Acceptance with Supabase stopped

| Check | Result |
|---|---|
| `pnpm pg:verify` | ✅ **29/29** |
| `pnpm typecheck` | ✅ 0 errors (6 projects) |
| `pnpm lint` | ✅ 0 problems |
| `pnpm test` | ✅ **61/61** (7 files) |
| API boot + health | ✅ 200, database reachable |
| Web boot | ✅ `/login` 200 |
| Browser flow (Playwright) | ✅ login → magic link → overview → save → reload |
| Console errors in the flow | ✅ **0** |
| Local data | ✅ 3 users / 3 workspaces / 3 profiles (1 migrated + 2 from verification sign-ins) |
| `careeros_postgres` | ✅ running, healthy |

The end-to-end run used only the local stack: file mailbox, Better Auth, Fastify, PostgreSQL 17 and
pg-boss. Nothing resolved to Supabase.

### 3. Rollback

The old system is intact and restartable:

```powershell
supabase start          # restores Supabase from its retained volumes
node scripts/db-copy…   # would re-read the source if ever needed
```

Plus the Stage 1 archive (`backups/2026-11-10-pre-migration.dump`, SHA-256 recorded) remains the
authoritative cold copy.

### 4. What is now inert

| Artefact | State |
|---|---|
| `supabase/` directory | retained, excluded from lint, not used at runtime |
| `scripts/migrate-source-data.mjs`, `verify-data-migration.mjs` | retained as the migration audit trail; the source is stopped, so they are inert |
| `supabase_*` volumes | retained (3) |

Removing those is a future, explicitly-approved cleanup — not part of this stage.

### 5. Migration verdict

All seven acceptance criteria from the plan are met:

1. ✅ typecheck, lint, tests and production build pass
2. ✅ no `@supabase/*` package in any manifest; no Supabase import in application code
3. ✅ the app runs with the Supabase stack stopped
4. ✅ a migrated user signs in and reads the migrated profile
5. ✅ tenancy suite green, including the "remove the app filter" proof
6. ✅ backup verified and retained
7. ✅ documentation updated; Supabase artefacts preserved

**The migration is complete.** The product runs on Next.js + Fastify + PostgreSQL 17 + Drizzle +
Better Auth + pg-boss, with no Supabase, Redis or cloud dependency in the runtime path.

### 6. Files

| File | Change |
|---|---|
| `README.md` | notes that the Supabase stack is stopped and the migration scripts are inert |
| `docs/MIGRATION_LOG.md` | this entry |
| `docs/screenshots/*` | regenerated by the acceptance run |








