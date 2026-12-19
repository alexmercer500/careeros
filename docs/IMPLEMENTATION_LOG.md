# CareerOS — Implementation Log

Chronological record of work performed. Newest entry first. Updated at the end of every phase and
after any notable change, per Part 13 of the master specification.

---

## 2026-12-19 — Phase 3, part 1: Job inbox

**Status:** Complete.

Follow companies, collect their jobs daily, add others by pasting, and sort them. No AI is used.

**Sources.** Only public job feeds that companies publish through Greenhouse, Lever, Ashby and
SmartRecruiters. They need no login. LinkedIn and Naukri are not read: their jobs are pasted by the
user (ADR-015).

**How it works**

- `packages/core/src/jobs/` holds the rules: role, location and experience matching, skill tags from
  a fixed list, duplicate keys, and HTML reduced to plain text. Descriptions are only shown as text.
- `apps/api/src/job-sources/` reads the boards: fixed hosts, no redirects, 60 s and 40 MB limits.
- `apps/api/src/services/job-sync.ts` stores changes. A failed or short reply never closes a job.
- Each followed company has a daily pg-boss schedule (about 06:30 IST). If the app was off, one check
  is made up at the next start. `RUN_JOBS=false` now means a separate worker runs the queue.
- Status (`new`, `shortlisted`, `archived`) is the user's; `closed_at` is set when a company stops
  listing a job. Neither changes the other.
- The same company, title and city on another site is flagged as a repeat and hidden while the
  original is open. Two openings on one board are never merged.
- Unfollowing removes that company's untouched jobs. Shortlisted, dismissed, pasted and applied-to
  jobs stay.
- Jobs asking for over one year more experience than the profile has are left out of Matches.

**Database:** migration `0004_job_feeds` (new `job_feeds` table with RLS, four columns on `jobs`, two
new sources), applied to `careeros` and `careeros_test`.

**Found while testing.** Listing jobs took 20 s right after a large company was added, because jobs
were joined to themselves and the access policy ran for every pair. They are now read once and
combined in code, with a speed test. Job links are no longer preloaded, which used up the API limit.

**Tests:** `pnpm check` passes with 223 tests (63 new). Also run against live boards (Stripe, Meesho,
Freshworks) in a browser on `careeros_test`, and the daily check was forced twice: once on time, and
once due while the app was off.

**Limits**

- Companies on Workday, Darwinbox, Keka or their own site cannot be followed; paste those jobs.
- Skills and experience are read by pattern, so unusual wording can be missed.
- SmartRecruiters needs one request per new job, so at most 300 are read per run; the rest follow in
  the next run.
- The inbox loads all job summaries and filters in the API. Fine for thousands of jobs, not for
  hundreds of thousands.

---

## 2026-12-19 — Fix: deleting linked records, and edit forms showing the wrong record

**Status:** Complete, committed in `cdf1b16`.

1. **Deleting a job or project with linked records returned 500.** Nine composite foreign keys used a
   plain `ON DELETE SET NULL`, which also nulled the `NOT NULL` `workspace_id`. Migration
   `0003_set_null_keeps_workspace` narrows all nine to the link column. Drizzle cannot express this,
   so a schema test guards it.
2. **Linked records lose their review on deletion.** Projects and achievements are kept, but reviewed
   ones return to `needs_evidence` and lose resume approval. The delete dialog says so.
3. **Clicking Edit on another record kept the first record's values.** Forms are now keyed by record.
   Unsaved typing in the first form is discarded.
4. **Editing with "Needs evidence only" on could drop a link.** The related-record lists were filtered
   too, so a verified job was missing from them. They now always list every record.

**Database:** migration 0003 applied to `careeros` and `careeros_test`.

**Tests:** `pnpm check` passes with 160 tests (3 new), plus a browser run against `careeros_test`.

**Known issue:** `match_assessments` is append-only, so its trigger will still block deleting a career
position that has assessments. Nothing deletes positions yet; decide this with the positions API.

---

## 2026-12-19 — Fix: edits bypassed verification

**Status:** Complete, committed in `cdf1b16`.

**Problem.** A record could be created as `verified`, and editing a verified record kept its status.
An achievement approved at 30% could be changed to 95% and stay verified and approved for resumes.

**Rules now enforced** (`packages/core/src/career/rules.ts`, applied through
`apps/api/src/services/verification.ts` to all six record types):

- No record can be created as `verified`.
- Changing a fact returns the record to its unreviewed status: `needs_evidence` for experiences,
  projects and achievements; `user_confirmed` for skills, education and certifications.
- Changing an achievement also revokes its resume approval.
- A change cannot be verified or approved in the same request.
- Saving without changes keeps the status. Adding missing evidence and highlighting a skill do too.

The edit form states the effect before saving. Enforcement is in the API; there is no database
trigger and no migration.

**Tests:** `pnpm check` passes with 157 tests (36 new), plus a browser run against `careeros_test`.

**Known issues found:** two, both fixed in the entry above.

---

## 2026-11-11 — Phase 2, Stage P2.4: My Career UI

**Status:** Complete — stopped for review. P2.5 not started.

### Files created

| File | Purpose |
|---|---|
| `apps/web/src/lib/career-types.ts` | View types for the five collections |
| `apps/web/src/features/career/client.ts` | Same-origin submit helper, field-error lookup, input coercion |
| `apps/web/src/features/career/forms.tsx` | Create/edit forms for all six record types |
| `apps/web/src/features/career/records.tsx` | Section shell, record card, verification badge and actions |
| `apps/web/src/features/career/sections.tsx` | One section per collection, plus the approval button |
| `apps/web/src/features/career/career-workspace.tsx` | Tabbed shell and the "needs evidence" filter |
| `apps/web/src/components/ui/select.tsx` | Native select styled to match the form primitives |
| `docs/screenshots/08-career-experience.png`, `09-career-achievements.png` | New evidence |

### Files modified

`apps/web/src/lib/api.ts` (`getCareerRecords`), `apps/web/src/app/(app)/career/page.tsx`,
`apps/web/src/components/ui/badge.tsx` (`info` variant), `scripts/capture-screenshots.mjs`
(exercises the new flows and asserts the outcomes).

### What the screen now does

`Profile | Experience | Projects | Skills | Education | Certifications | Achievements`,
each with its own create form, edit form, verification badge and actions:

- **Verification is inline.** Confirm, Verify, Needs evidence, Exclude and Reopen are rendered only
  where that transition is legal for the current status.
- **Approval for a resume** is a button on achievements. It is disabled with a tooltip until the
  record is confirmed/verified and, when it carries a metric, has evidence. `resumeApproved` and
  its metadata are never sent by the browser — only the boolean.
- **"Needs evidence only"** filters every tab and the tab counts.
- Every mutation calls the API, then `router.refresh()` so the server-rendered list is re-fetched.
  No optimistic state is kept, so the screen never shows a fact the database rejected.

### Acceptance run (real browser, real database)

`pnpm screenshots` signs in through the real magic-link flow and drives the UI:

```
landing resolved to: /login
received magic link: yes
post-verification location: /overview
profile save feedback: Profile saved.
persisted full name after reload: Ratnesh Sahu
experience verified after reload: true
approval blocked before verification: true
console errors captured: 0
```

That is: a new employment record was created, confirmed, verified, and was still **Verified** after a
full page reload; an achievement with a 40% metric could **not** be approved before verification
(button disabled), and after confirming it, "Approve for resume" succeeded and the "On resume" badge
appeared.

### Tests executed

```
Test Files  11 passed (11)
     Tests  121 passed (121)
```

`pnpm typecheck` 0 errors · `pnpm lint` clean · `pnpm build` successful.
Dev servers were stopped afterwards; ports 3001 and 4000 are free.

### Findings

1. **Tab accessible names include the count** ("Experience 1"), so `exact: true` selectors fail.
   Prefix matching is required — relevant for any future E2E test of this page.
2. **A "styling bug" that was not one.** The "Remove approval" button looked solid black in the
   first capture. Reading the runtime class and computed background showed a ghost button captured
   *mid colour transition* after `router.refresh()`. The fix was a 400 ms settle before the
   screenshot, not a CSS change. Worth remembering before trusting a single screenshot.
3. Verification badges needed a fourth visual state: `user_confirmed` as a dark primary pill read
   like a button, so it now uses a new `info` (sky) variant.

### Known issues

- Tabs are component state, not URL segments, so a section cannot be linked to directly.
- Forms rely on server-side Zod validation; there is no duplicated client-side schema, so the first
  feedback after an invalid submit is a round trip.
- Long lists are un-paginated (fine at current scale).
- Achievement approval writes no audit-log entry (deferred to Phase 4, as recorded in P2.3).

### Recommended next milestone

P2.5 — completeness that spans all sections, documentation refresh, and final screenshots.

---

## 2026-11-11 — Phase 2, Stage P2.3: Achievements and the verification workflow

**Status:** Complete — stopped for review. P2.4 not started.

### Files created

| File | Purpose |
|---|---|
| `apps/api/src/services/achievements.ts` | Approval workflow orchestration |
| `apps/api/src/routes/achievements.ts` | CRUD under `/api/v1/achievements` |
| `tests/api/achievements.test.ts` | 13 integration tests |

### Files modified

`packages/validation/src/career.ts` (achievement schemas), `packages/core/src/career/rules.ts`
(`achievementApprovalIssue`, `achievementVerificationIssue`), `packages/core/src/career/
rules.test.ts` (7 new cases), `packages/database/src/repositories/drizzle/career.ts`,
`apps/api/src/app.ts`.

### The workflow as implemented

```
needs_evidence ──confirm──▶ user_confirmed ──verify──▶ verified
       │                         │                        │
       └──────────excluded◀──────┴────────────────────────┘
```

Approval for resume (`resumeApproved`) is a separate, stronger gate:

1. The achievement must be `user_confirmed` or `verified`. `needs_evidence` and `excluded` are
   refused with a field-level 400 on `resumeApproved`.
2. If it carries a metric, it must have evidence — an evidence URL or a note. The error points at
   `evidenceNote`.
3. Approval metadata is **server-owned**. The client sends only the boolean; `approvedBy` is taken
   from the authenticated session and `approvedAt` from the server clock. Neither can be forged.
4. Removing approval clears both metadata fields.
5. Moving an approved achievement back to `needs_evidence`/`excluded` requires removing approval in
   the same request. This mirrors `achievements_approval_chk`.

Both core rules duplicate the existing SQL CHECK constraints deliberately: the database remains the
backstop, the API produces the readable error first.

### Database changes

**None.** `achievements_approval_chk` and `achievements_metric_chk` already existed from Stage 3.

### Tests executed

```
✓ tests/api/achievements.test.ts (13)
Test Files  11 passed (11)
     Tests  121 passed (121)
```

`pnpm typecheck` 0 errors · `pnpm lint` clean · `pnpm build` successful.

Coverage includes: unverified approval blocked, excluded approval blocked, successful approval with
server-set metadata, metric-without-evidence blocked then allowed after a note, approval removal
clearing metadata, un-verify refused while approved, un-verify allowed when combined with removal,
invalid evidence URL, cross-workspace experience link (409), approved-first ordering, tenant
isolation on read/patch/delete.

### Findings

1. The same `numeric` widening issue as P2.2 appeared: spreading a parsed patch made
   `metricValue` a `number` where the column expects a string. Destructuring first fixes it; this is
   the second occurrence, so it is worth remembering for the remaining numeric fields.
2. Approval has to check the **merged** state (patch over current), not just the patch — otherwise
   editing the metric of an already-approved achievement could slip past the evidence rule.

### Known issues

- Approval state can still be changed by a direct SQL write as `careeros_owner`; application-level
  enforcement is the API, database CHECKs are the backstop. No audit-log entry is written yet for
  approvals (that belongs with the Phase 4 approval architecture).
- No UI yet (P2.4).

### Recommended next milestone

P2.4 — the sectioned `My Career` UI over these five collections plus the verification badges.

---

## 2026-11-11 — Phase 2, Stage P2.2: Skills, education and certifications

**Status:** Complete — stopped for review. P2.3 not started.

### Files created

| File | Purpose |
|---|---|
| `apps/api/src/services/career-details.ts` | Orchestration for skills, education and certifications |
| `apps/api/src/routes/skills.ts`, `routes/educations.ts`, `routes/certifications.ts` | CRUD under `/api/v1` |
| `apps/api/src/routes/params.ts` | Shared UUID param parser (invalid id → 404) |
| `tests/api/career-details.test.ts` | 10 integration tests |

### Files modified

`packages/validation/src/career.ts` (six new schemas), `packages/core/src/career/rules.ts`
(`validateEducationDates`, `validateCertificationDates`), their test file, `packages/database/src/
repositories/drizzle/career.ts` (CRUD for three entities), `apps/api/src/app.ts`,
`apps/api/src/routes/{experiences,projects}.ts` (now use the shared param parser).

### Features implemented

- **Skills:** name, category, proficiency 1–5, years of experience, last used, priority flag,
  verification. Case-insensitive duplicate names are rejected by the database index and surfaced as
  a friendly `409 duplicate_record`; priority skills sort first.
- **Education:** institution, degree, field of study, dates, grade, verification.
- **Certifications:** name, issuer, issue and expiry dates, credential URL and id, verification.
- All three enforce the verification state machine on update.
- Numeric columns are returned as numbers (`yearsExperience: 4.5`), not PG strings.
- Invalid UUID path params return 404 rather than a validation error, so existence is never leaked.

### Database changes

**None.** Unique skill index, CHECK constraints and RLS policies already existed.

### Tests executed

```
✓ tests/api/career-details.test.ts (10)
Test Files  10 passed (10)
     Tests  101 passed (101)
```

`pnpm typecheck` 0 errors · `pnpm lint` clean · `pnpm build` successful.

### Findings

1. `numeric` columns arrive as strings from `pg`; the API converts them at the service boundary.
   TS caught this properly — spreading the parsed patch widened `yearsExperience` to
   `string | number | null`, so the patch is now built by destructuring the numeric field out first.
2. Skill duplicate detection is entirely database-side (unique index on
   `(career_profile_id, lower(name))`), which is why it needed no core rule.

### Known issues

- No UI yet (P2.4).
- `lastUsed` accepts any real date, including future dates; not yet constrained.

### Recommended next milestone

P2.3 — achievements: metric/evidence rules, approval gating, and the verification workflow used by
resume generation.

---

## 2026-11-11 — Phase 2, Stage P2.1: Employment and project records

**Status:** Complete — stopped for review. P2.2 not started.
**Scope (approved plan):** career records first; resume upload/parsing deferred until AI is funded.
This stage covers employment and project records end to end.

### Files created

| File | Purpose |
|---|---|
| `packages/validation/src/career.ts` | Zod create/update schemas for experiences and projects (strict, camelCase, `YYYY-MM-DD` dates) |
| `packages/core/src/career/rules.ts` | Pure rules: date sanity, verification transitions |
| `packages/core/src/career/rules.test.ts` | 13 unit tests for those rules |
| `packages/database/src/repositories/drizzle/career.ts` | Workspace-scoped CRUD for experiences and projects |
| `apps/api/src/services/career-records.ts` | Orchestration: validate → rule check → tenant transaction |
| `apps/api/src/services/db-errors.ts` | Maps SQLSTATE 23514/23503/23505 to 409 API errors |
| `apps/api/src/routes/experiences.ts`, `routes/projects.ts` | `GET/POST/PATCH/DELETE` under `/api/v1` |
| `tests/api/career.test.ts` | 13 integration tests |

### Files modified

`packages/validation/src/index.ts`, `packages/core/src/index.ts`,
`packages/database/src/drizzle.ts`, `apps/api/src/app.ts`, `apps/api/package.json` (adds
`@careeros/core`).

### Features implemented

- Full CRUD for employment records: company, designation, employment type, location, work mode,
  dates, current-role flag, client involvement, responsibilities, technologies, ownership scope,
  summary, verification status.
- Full CRUD for projects: name, role, summary/description, URL, optional experience link, dates,
  technologies, structured metrics, verification status.
- Server-side enforcement of the database invariants, so users get field-level 400s instead of raw
  SQLSTATEs: end date ≥ start date, current role has no end date, verification cannot skip a step,
  a project cannot reference an experience in another workspace.
- Cross-tenant access is impossible: the workspace comes from the session, every query is
  workspace-scoped, and **another tenant's record id returns 404** rather than leaking existence.
- Development-only 500 details in the error body (production stays generic).

### Database changes

**None.** The tables, composite tenant FKs, CHECK constraints and RLS policies from Stage 3 already
supported this work.

### Tests executed

```
✓ tests/api/career.test.ts      (13)
✓ packages/core/src/career/rules.test.ts (13)

Test Files  9 passed (9)
     Tests  87 passed (87)
```

`pnpm typecheck` 0 errors, `pnpm lint` clean, `pnpm build` successful.

### Findings

1. **The test client, not the API, produced the first three failures.** Sending
   `content-type: application/json` on a body-less `DELETE` makes Fastify reject the request
   ("Body cannot be empty when content-type is set to 'application/json'"). The helper now sets the
   header only when a payload exists.
2. `@careeros/core` had to be added as an API dependency; the API had been importing only
   `@careeros/database` and `@careeros/validation`.
3. `TRANSITIONS[from]` needed an explicit undefined guard under `noUncheckedIndexedAccess`.

### Known issues

- No UI yet for these records; `My Career` still shows only the profile form (P2.4).
- `ownership_scope` is stored but not yet used by matching or resume generation.
- Deleting an experience sets linked project/achievement references to null (by design), which is not
  surfaced in the UI yet.

### Outstanding work

- P2.2 skills, education, certifications.
- P2.3 achievements and the verification workflow (approval gates).
- P2.4 sectioned `My Career` UI.
- P2.5 completeness across sections, docs, screenshots.

### Recommended next milestone

P2.2 — the same pattern for skills, education and certifications.

---

## 2026-11-10 — Phase 1: Foundation

**Status:** Complete, stopped for review. Phase 2 not started.
**Approval basis:** Phase 0 conditionally approved with decisions — local Docker Supabase,
passwordless magic-link auth, no TokenHarbor usage, Phase 1 tables only.

### Actions taken

1. Initialised git (`main`) and committed the untouched spec + Phase 0 docs as the baseline commit.
2. Installed the Supabase CLI 3.1.0 via npm (supported Windows method); ran `supabase init`.
3. Configured `supabase/config.toml`: `site_url = http://localhost:3001`, `/auth/confirm` redirect
   allow-list, custom `magic_link` email template directory.
4. Started the local stack (12 containers) without touching the existing `hikkari-*` stack.
5. Scaffolded a pnpm workspace: `apps/web` + `packages/{validation,database,core,ai}`.
6. Pinned TypeScript 5.9.3; ESLint 10 flat config; Vitest 5; strict base tsconfig.
7. Built the Next.js 16 app shell, auth flow, dashboard, and profile CRUD.
8. Wrote the Phase 1 migration (4 tables, RLS, signup trigger, helper functions, grants).
9. Generated typed database definitions; wrote an RLS integration suite with two real users.
10. Implemented the AI provider abstraction (OpenAI-compatible, mock, fixture, model registry) with
    19 unit tests. No network calls, no provider credentialed.
11. Drove the real sign-in flow with Playwright and captured 7 screenshots.

### Errors encountered and fixed

| Error | Fix |
|---|---|
| Repository packages failed `tsc` — `./server` from `src/repositories/` | Corrected to `../server`, `../types` |
| Vitest mock typing (`mock.calls` vs untyped `vi.fn`) | Captured call arguments in a typed array |
| Middleware matcher rejected: "source must start with /" | Restored the leading `/` in the matcher |
| App returned 500 on all routes | Next reads env from `apps/web/.env.local`, not the repo root; moved the file and updated test/script paths |
| No magic-link email found | `enable_confirmations = true` made Supabase send the *signup confirmation* template; set it to `false` for the passwordless flow and added `code` exchange support as well |
| Playwright browser missing (`chromium_headless_shell-1254`) | `playwright install chromium` timed out; launched with `channel: "chromium"` |
| Lint: Node globals undefined in `scripts/*.mjs` | Scoped Node globals to JS files in the flat config |
| Lint: unused catch binding, untyped mock | Fixed rather than suppressed |
| Next 16 deprecation: `middleware` | Migrated to `proxy.ts` |
| Console 404 on every page | Added `app/icon.svg` (favicon) |
| Ugly workspace name from email local-part | Changed the trigger fallback to "Personal workspace"; amended migration 0001 pre-release |
| Dev overlay visible in screenshots | `devIndicators: false` |

### Files created

51 source/config files (see `docs/PHASE1_REPORT.md` §2). Highlights:

- `apps/web/**` — 24 source files + 4 config files
- `packages/{validation,database,core,ai}/**` — 20 files
- `supabase/migrations/0001_phase1_foundation.sql`, `supabase/templates/magic_link.html`,
  `supabase/seed.sql`, `supabase/config.toml`
- `tests/integration/rls.test.ts`
- `scripts/db-inspect.mjs`, `scripts/capture-screenshots.mjs`
- `README.md`, `docs/PHASE1_REPORT.md`, `docs/screenshots/*`

### Files modified

None outside Phase 1 additions. The master spec and Phase 0 documents are unchanged from the
baseline commit.

### Features implemented

- Passwordless sign-in with server-side token verification and session cookies.
- Automatic provisioning of user + personal workspace + owner membership + empty profile.
- Authenticated app shell with all eight navigation destinations; six are labelled placeholders.
- Career profile read/update (13 fields) with Zod validation, field-level errors, and persistence.
- Profile completeness computed server-side from real data.
- Workspace-scoped access enforced by RLS, with no service-role client in the web app.
- AI provider abstraction with deterministic mock and recorded-fixture providers.
- Scripted end-to-end verification and screenshots.

### Database changes

`supabase/migrations/0001_phase1_foundation.sql`:

- `workspace_role` enum.
- Tables: `users`, `workspaces`, `workspace_members`, `career_profiles`.
- `career_profiles (id, workspace_id)` unique key, ready for later composite foreign keys.
- `is_workspace_member()`, `workspace_role_of()` (security definer, stable).
- `handle_new_user()` signup trigger on `auth.users`.
- RLS enabled on all four tables; 12 policies total.
- Explicit grants to `authenticated` and `service_role`.

No later-phase tables were created.

### Tests executed

| Suite | Tests | Result |
|---|---|---|
| `tests/integration/rls.test.ts` | 11 | pass |
| `packages/ai/src/providers.test.ts` | 19 | pass |
| `packages/core/src/profile/completeness.test.ts` | 4 | pass |
| **Total** | **34** | **pass** |

Commands: `pnpm typecheck` (pass, 6 projects), `pnpm lint` (pass, 0 errors/warnings),
`pnpm build` (pass, 16 routes), `pnpm screenshots` (0 console errors).

### Known issues

See `docs/PHASE1_REPORT.md` §13 — notably: workspace rename not available, single workspace UI,
no application rate limiting, no CI remote, Playwright headless-shell not installed.

### Outstanding work

- Owner review of Phase 1.
- Phase 2 inputs: real employment facts and which metrics have evidence.
- Phase 2 implementation per `docs/ROADMAP.md`.

### Recommended next milestone

Phase 2 — Career profile: employment records, projects, skills, education, certifications,
achievements with verification states, positioning profiles, resume parsing into proposed facts.

---

## 2026-11-10 — Phase 0: Environment audit and architecture

**Status:** Complete, awaiting owner approval. No application code written.

### Actions taken

| # | Action | Result |
|---|---|---|
| 1 | Read `CAREEROS_MASTER_SPEC.md` in full (1,159 lines) | 13 parts absorbed |
| 2 | Inspected repository contents | Only the spec file exists; not a git repository |
| 3 | Audited OS, CPU, RAM, disk | Windows 11 build 26200, 16 logical CPUs, 15.2 GB RAM, ~195 GB free on D: |
| 4 | Audited runtimes and tooling | Node 24.22.1, npm 12.2.1, pnpm 11.4.0, git 2.54.0, Docker 29.7.2 (running), Python 3.10.0 |
| 5 | Checked for `psql` and Supabase CLI | Neither installed; Supabase CLI available as `supabase@3.1.0` |
| 6 | Checked Playwright browser cache | Chromium 1124, WebKit 1992 present |
| 7 | Enumerated listening ports | 3000 occupied by an unidentified `node.exe`; 15432/6379/6432 owned by an unrelated `hikkari-*` stack; 5432/54321/54322/8288 free |
| 8 | Enumerated relevant env var **names** (values withheld) | `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `OPENAI_API_BASE`, `ANTHROPIC_AUTH_TOKEN`, `ANTHROPIC_BASE_URL` present; no Supabase, DeepSeek, Google, Inngest, or database variables |
| 9 | Probed AI gateway models endpoint | 200 OK; catalog includes deepseek-v4-pro/flash, claude-sonnet-4.6, claude-opus-5.5, gpt-6-luna, gemini-3.8-flash, qwen3.8-max, glm-5.3, mistral-large-2512 |
| 10 | Probed AI gateway completions (3 models) | **402 Payment Required** — no active plan / insufficient balance |
| 11 | Probed native Anthropic route on gateway | **404** — OpenAI-compatible surface only |
| 12 | Probed Supabase, Inngest, Google OAuth, npm registry | All reachable; no credentials for Supabase/Inngest/Google |
| 13 | Checked Vercel CLI authentication | Installed (59.23.2), **not authenticated** |
| 14 | Verified latest npm versions + peer ranges for 26 packages | Recorded in `DEPENDENCIES.md` |
| 15 | Verified TypeScript lint compatibility | `typescript-eslint@8.72.2` requires TS `<6.1.0`; latest TS is 7.0.2 → pin 5.9.3 |
| 16 | Checked git identity | `ratnesh sahu <michelsonratnesh@gmail.com>`; no repo initialised |

### Files created

| File | Purpose |
|---|---|
| `docs/ENVIRONMENT_AUDIT.md` | Verified environment and integration matrix |
| `docs/ARCHITECTURE.md` | Architecture proposal, 15 ADRs |
| `docs/DATABASE.md` | ER diagrams, full draft schema, RLS, invariants |
| `docs/SECURITY.md` | Threat model and security controls |
| `docs/AI_AGENTS.md` | Provider strategy and 9 agent contracts |
| `docs/DEPENDENCIES.md` | Pinned dependencies and compatibility conflicts |
| `docs/ROADMAP.md` | Phases 1–7, ~110 tasks |
| `docs/PHASE0_REVIEW.md` | Decision register, risks, conflicts, approval checklist |
| `docs/IMPLEMENTATION_LOG.md` | This log |

### Files modified

None. `CAREEROS_MASTER_SPEC.md` is untouched.

### Database changes

None applied. A complete draft schema exists in `DATABASE.md §5` and will become
`supabase/migrations/0001_init.sql` only after approval.

### Tests executed

None — no code exists yet. Test plans defined:
- Phase 1: RLS isolation suite, migration replay, service-role import guard.
- Phase 2: profile integrity.
- Phase 3: scoring determinism, hard gate, duplicate detection.
- Phase 4: approval validity, immutability, idempotent submission.
- Phase 5: automation guardrails.

### Blockers

| # | Blocker | Owner action required |
|---|---|---|
| B1 | No Supabase project/credentials | Create project or approve local stack (D1) |
| B2 | AI gateway unfunded (402) | Fund gateway or supply first-party keys (D2) |
| B3 | No real employment facts/metrics | Provide during Phase 2 (D16) |

### Known issues / constraints

1. Port 3000 is occupied → the web app will use 3001.
2. No `psql` on the host → use the Supabase CLI or `docker exec`.
3. The local Supabase stack would compete for RAM with an unrelated running Docker stack; cloud is
   recommended for development.
4. TypeScript must be pinned to 5.9.3, not `latest`.
5. AI and personal data would transit a third-party relay — treated as untrusted infrastructure.
6. No authorised job-board access exists; MVP intake is manual/URL/file/alert only.

### Outstanding work

- Owner approval of `ARCHITECTURE.md`, `DATABASE.md`, `SECURITY.md`.
- Answers to D1, D2, D4, D6 (D16 before Phase 2).
- Then Phase 1 per `ROADMAP.md`.

### Recommended next milestone

Phase 1 — Foundation: git baseline, workspace tooling, schema applied and proven reproducible,
RLS isolation test suite green, auth + signup trigger, app shell, CI.

---

## Template for future entries

```
## YYYY-MM-DD — Phase N: <name>

Status:
Files created:
Files modified:
Features implemented:
Database changes:
Tests executed:
Test results:
Known issues:
Outstanding work:
Recommended next milestone:
```
