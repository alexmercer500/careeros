/**
 * Stage 4 — copies the migrated data from the local Supabase database into the
 * local-first database.
 *
 * Source (read-only):  postgresql://postgres:postgres@127.0.0.1:54322/postgres
 * Target (owner role): careeros_owner @ CAREEROS_PG_PORT/careeros
 *
 * Copies, in this order (foreign-key safe):
 *   auth.user      <- source public.users   (Better Auth identity)
 *   public.users   <- source public.users   (application profile record)
 *   workspaces, workspace_members, career_profiles
 *
 * Idempotent: every insert uses ON CONFLICT DO NOTHING, so re-running is safe.
 * Everything happens in one transaction and is rolled back if an integrity
 * assertion fails.
 *
 * The source session is forced read-only; this script cannot modify Supabase.
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Client, types } from "pg";

// Keep timestamps as their exact server-side text. Without this the driver
// parses them into a JS Date and truncates microseconds, which would make the
// copied rows differ from the source.
types.setTypeParser(1184, (value) => value); // timestamptz
types.setTypeParser(1114, (value) => value); // timestamp
// JSON must stay as its original text. Letting the driver parse it produces a
// JS array, which pg then re-serialises as a PostgreSQL array literal ('{}')
// instead of JSON ('[]').
types.setTypeParser(3802, (value) => value); // jsonb
types.setTypeParser(114, (value) => value); // json

const ENV_PATH = resolve(process.cwd(), ".env");
if (!existsSync(ENV_PATH)) {
  console.error("Missing .env. Run `pnpm pg:up` first.");
  process.exit(1);
}

const env = {};
for (const line of readFileSync(ENV_PATH, "utf8").split(/\r?\n/)) {
  const match = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
  if (match) {
    const key = match[1];
    const value = match[2];
    if (key !== undefined && value !== undefined) env[key] = value;
  }
}

const SOURCE_URL =
  process.env.SUPABASE_DATABASE_URL ??
  "postgresql://postgres:postgres@127.0.0.1:54322/postgres";

const source = new Client({ connectionString: SOURCE_URL });
await source.connect();
// Hard guarantee: this session may not write to Supabase.
await source.query("set session characteristics as transaction read only");

const target = new Client({
  host: "127.0.0.1",
  port: Number(env.CAREEROS_PG_PORT ?? 5432),
  user: "careeros_owner",
  password: env.CAREEROS_OWNER_PASSWORD,
  database: "careeros",
});
await target.connect();

if (process.argv.includes("--reset")) {
  // Destructive to the TARGET only. The source is read-only for this session.
  await target.query(
    `truncate table public.career_profiles, public.workspace_members,
                    public.workspaces, public.users cascade`,
  );
  await target.query("truncate table auth.user cascade");
  console.log("Target application data truncated (--reset).");
}

const payload = {
  users: (await source.query("select * from public.users order by id")).rows,
  workspaces: (await source.query("select * from public.workspaces order by id")).rows,
  members: (
    await source.query("select * from public.workspace_members order by workspace_id, user_id")
  ).rows,
  profiles: (await source.query("select * from public.career_profiles order by id")).rows,
  authUsers: (await source.query("select count(*)::int as n from auth.users")).rows[0].n,
};

console.log(
  JSON.stringify({
    source: {
      authUsers: payload.authUsers,
      users: payload.users.length,
      workspaces: payload.workspaces.length,
      members: payload.members.length,
      profiles: payload.profiles.length,
    },
  }),
);

if (payload.authUsers !== payload.users.length) {
  console.error(
    `Source mismatch: ${payload.authUsers} auth users but ${payload.users.length} application users. Refusing to copy.`,
  );
  await source.end();
  await target.end();
  process.exit(1);
}

const targetCounts = await target.query(
  `select
     (select count(*)::int from public.users) as users,
     (select count(*)::int from public.workspaces) as workspaces,
     (select count(*)::int from public.workspace_members) as members,
     (select count(*)::int from public.career_profiles) as profiles`,
);
const existing = targetCounts.rows[0];
if (existing.users + existing.workspaces + existing.members + existing.profiles > 0) {
  console.warn(
    "Target already contains data; existing rows will be kept (ON CONFLICT DO NOTHING).",
  );
}

try {
  await target.query("begin");

  for (const user of payload.users) {
    await target.query(
      `insert into auth.user (id, name, email, email_verified, created_at, updated_at)
       values ($1, $2, $3, true, $4, $5)
       on conflict (id) do nothing`,
      [
        user.id,
        user.full_name ?? user.email,
        user.email,
        user.created_at,
        user.updated_at,
      ],
    );

    await target.query(
      `insert into public.users
         (id, email, full_name, avatar_url, timezone, locale, created_at, updated_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8)
       on conflict (id) do nothing`,
      [
        user.id,
        user.email,
        user.full_name,
        user.avatar_url,
        user.timezone,
        user.locale,
        user.created_at,
        user.updated_at,
      ],
    );
  }

  for (const workspace of payload.workspaces) {
    await target.query(
      `insert into public.workspaces
         (id, name, slug, owner_id, default_currency, is_personal, created_at, updated_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8)
       on conflict (id) do nothing`,
      [
        workspace.id,
        workspace.name,
        workspace.slug,
        workspace.owner_id,
        workspace.default_currency,
        workspace.is_personal,
        workspace.created_at,
        workspace.updated_at,
      ],
    );
  }

  for (const member of payload.members) {
    await target.query(
      `insert into public.workspace_members (workspace_id, user_id, role, created_at)
       values ($1, $2, $3, $4)
       on conflict (workspace_id, user_id) do nothing`,
      [member.workspace_id, member.user_id, member.role, member.created_at],
    );
  }

  for (const profile of payload.profiles) {
    await target.query(
      `insert into public.career_profiles
         (id, workspace_id, user_id, full_name, phone, city, country, headline, summary,
          current_designation, current_company, total_experience_months, notice_period_days,
          linkedin_url, github_url, portfolio_url, other_links, is_primary, created_at, updated_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17::jsonb,$18,$19,$20)
       on conflict (id) do nothing`,
      [
        profile.id,
        profile.workspace_id,
        profile.user_id,
        profile.full_name,
        profile.phone,
        profile.city,
        profile.country,
        profile.headline,
        profile.summary,
        profile.current_designation,
        profile.current_company,
        profile.total_experience_months,
        profile.notice_period_days,
        profile.linkedin_url,
        profile.github_url,
        profile.portfolio_url,
        profile.other_links,
        profile.is_primary,
        profile.created_at,
        profile.updated_at,
      ],
    );
  }

  // ------------------------------------------------------- in-transaction checks
  const checks = await target.query(
    `select
       (select count(*)::int from auth.user) as auth_users,
       (select count(*)::int from public.users) as users,
       (select count(*)::int from public.workspaces) as workspaces,
       (select count(*)::int from public.workspace_members) as members,
       (select count(*)::int from public.career_profiles) as profiles,
       (select count(*)::int from public.users u
          where not exists (select 1 from auth.user a where a.id = u.id)) as users_without_auth,
       (select count(*)::int from public.workspace_members m
          where not exists (select 1 from public.users u where u.id = m.user_id)) as members_without_user,
       (select count(*)::int from public.career_profiles p
          where not exists (select 1 from public.workspaces w where w.id = p.workspace_id)) as profiles_without_workspace,
       (select count(*)::int from public.workspaces w
          where (select count(*) from public.workspace_members m
                   where m.workspace_id = w.id and m.role = 'owner') <> 1) as workspaces_without_single_owner,
       (select count(*)::int from public.users u
          where (select count(*) from public.career_profiles p where p.user_id = u.id) <> 1) as users_without_single_profile`,
  );

  const result = checks.rows[0];
  const failures = [];

  if (result.users !== payload.users.length) failures.push(`users ${result.users}`);
  if (result.workspaces !== payload.workspaces.length) failures.push(`workspaces ${result.workspaces}`);
  if (result.members !== payload.members.length) failures.push(`members ${result.members}`);
  if (result.profiles !== payload.profiles.length) failures.push(`profiles ${result.profiles}`);
  if (result.auth_users !== payload.users.length) failures.push(`auth.users ${result.auth_users}`);
  if (result.users_without_auth !== 0) failures.push(`users_without_auth ${result.users_without_auth}`);
  if (result.members_without_user !== 0) failures.push(`members_without_user ${result.members_without_user}`);
  if (result.profiles_without_workspace !== 0)
    failures.push(`profiles_without_workspace ${result.profiles_without_workspace}`);
  if (result.workspaces_without_single_owner !== 0)
    failures.push(`workspaces_without_single_owner ${result.workspaces_without_single_owner}`);
  if (result.users_without_single_profile !== 0)
    failures.push(`users_without_single_profile ${result.users_without_single_profile}`);

  if (failures.length > 0) {
    throw new Error(`Post-copy integrity failed: ${failures.join(", ")}`);
  }

  await target.query("commit");
  console.log(JSON.stringify({ committed: true, counts: result }, null, 2));
} catch (error) {
  await target.query("rollback").catch(() => undefined);
  console.error("COPY FAILED:", error?.message ?? error);
  process.exitCode = 1;
} finally {
  await source.end();
  await target.end();
}
