/**
 * Stage 4 acceptance checks — independent re-verification of the data copy.
 *
 * Compares the source Supabase database with the local-first database:
 *  - row counts
 *  - content checksums over explicit column lists (column order independent)
 *  - foreign-key / ownership integrity
 *  - RLS access to the migrated data through the runtime role
 *
 * Exit code 0 only when every check passes.
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Client } from "pg";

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

const port = Number(env.CAREEROS_PG_PORT ?? 5432);
const SOURCE_URL =
  process.env.SUPABASE_DATABASE_URL ??
  "postgresql://postgres:postgres@127.0.0.1:54322/postgres";

const checks = [];
function record(name, pass, detail = "") {
  checks.push({ name, pass: Boolean(pass), detail });
}

const COLUMNS = {
  users: [
    "id",
    "email",
    "full_name",
    "avatar_url",
    "timezone",
    "locale",
    "created_at",
    "updated_at",
  ],
  workspaces: [
    "id",
    "name",
    "slug",
    "owner_id",
    "default_currency",
    "is_personal",
    "created_at",
    "updated_at",
  ],
  workspace_members: ["workspace_id", "user_id", "role", "created_at"],
  career_profiles: [
    "id",
    "workspace_id",
    "user_id",
    "full_name",
    "phone",
    "city",
    "country",
    "headline",
    "summary",
    "current_designation",
    "current_company",
    "total_experience_months",
    "notice_period_days",
    "linkedin_url",
    "github_url",
    "portfolio_url",
    "other_links",
    "is_primary",
    "created_at",
    "updated_at",
  ],
};

const ORDER_BY = {
  users: "id",
  workspaces: "id",
  workspace_members: "workspace_id, user_id",
  career_profiles: "id",
};

function checksumSql(table) {
  const object = COLUMNS[table].map((column) => `'${column}', ${column}`).join(", ");
  return `select coalesce(md5(string_agg(json_build_object(${object})::text, '||' order by ${ORDER_BY[table]})), '') as hash from public.${table}`;
}

function countSql(table) {
  return `select count(*)::int as n from public.${table}`;
}

const source = new Client({ connectionString: SOURCE_URL });
await source.connect();
await source.query("set session characteristics as transaction read only");

const target = new Client({
  host: "127.0.0.1",
  port,
  user: "careeros_owner",
  password: env.CAREEROS_OWNER_PASSWORD,
  database: "careeros",
});
await target.connect();

for (const table of Object.keys(COLUMNS)) {
  const [sourceCount, targetCount] = await Promise.all([
    source.query(countSql(table)),
    target.query(countSql(table)),
  ]);
  record(
    `${table}: row count matches`,
    sourceCount.rows[0].n === targetCount.rows[0].n &&
      sourceCount.rows[0].n > 0,
    `source=${sourceCount.rows[0].n} target=${targetCount.rows[0].n}`,
  );

  const [sourceHash, targetHash] = await Promise.all([
    source.query(checksumSql(table)),
    target.query(checksumSql(table)),
  ]);
  record(
    `${table}: content checksum identical`,
    sourceHash.rows[0].hash === targetHash.rows[0].hash,
    sourceHash.rows[0].hash.slice(0, 12),
  );
}

const integrity = await target.query(
  `select
     (select count(*)::int from public.users u
        where not exists (select 1 from auth.user a where a.id = u.id)) as users_without_auth,
     (select count(*)::int from public.workspaces w
        where not exists (select 1 from public.users u where u.id = w.owner_id)) as workspaces_without_owner,
     (select count(*)::int from public.workspace_members m
        where not exists (select 1 from public.workspaces w where w.id = m.workspace_id)) as orphan_members,
     (select count(*)::int from public.career_profiles p
        where not exists (select 1 from public.workspaces w where w.id = p.workspace_id)) as orphan_profiles,
     (select count(*)::int from public.workspaces w
        where (select count(*) from public.workspace_members m
                 where m.workspace_id = w.id and m.role = 'owner') <> 1) as bad_owner_counts,
     (select count(*)::int from public.users u
        where (select count(*) from public.career_profiles p where p.user_id = u.id) <> 1) as bad_profile_counts`,
);

const row = integrity.rows[0];
record("every user has a Better Auth identity", row.users_without_auth === 0, `n=${row.users_without_auth}`);
record("every workspace has a valid owner", row.workspaces_without_owner === 0, `n=${row.workspaces_without_owner}`);
record("no orphan memberships", row.orphan_members === 0, `n=${row.orphan_members}`);
record("no orphan profiles", row.orphan_profiles === 0, `n=${row.orphan_profiles}`);
record("each workspace has exactly one owner", row.bad_owner_counts === 0, `n=${row.bad_owner_counts}`);
record("each user has exactly one profile", row.bad_profile_counts === 0, `n=${row.bad_profile_counts}`);

// ------------------------------------------------- RLS access to migrated data
const migratedUser = await target.query("select id from public.users limit 1");
const userId = migratedUser.rows[0]?.id;

if (userId) {
  const app = new Client({
    host: "127.0.0.1",
    port,
    user: "careeros_app",
    password: env.CAREEROS_APP_PASSWORD,
    database: "careeros",
  });
  await app.connect();
  try {
    await app.query("begin");
    await app.query("set local role careeros_authenticated");
    await app.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ sub: userId, role: "authenticated" }),
    ]);

    const workspaces = await app.query("select id from public.workspaces");
    const profiles = await app.query("select id from public.career_profiles");
    await app.query("commit");

    record(
      "migrated user reads exactly one workspace through RLS",
      workspaces.rowCount === 1,
      `rows=${workspaces.rowCount}`,
    );
    record(
      "migrated user reads exactly one profile through RLS",
      profiles.rowCount === 1,
      `rows=${profiles.rowCount}`,
    );
  } finally {
    await app.end();
  }
} else {
  record("migrated user exists", false, "no rows in public.users");
}

await source.end();
await target.end();

const failures = checks.filter((check) => !check.pass);
const width = Math.max(...checks.map((check) => check.name.length));
console.log("\nSTAGE 4 ACCEPTANCE CHECKS\n");
for (const check of checks) {
  console.log(`  ${check.pass ? "PASS" : "FAIL"}  ${check.name.padEnd(width)}  ${check.detail}`);
}
console.log(`\n  ${checks.length - failures.length}/${checks.length} passed\n`);

if (failures.length > 0) process.exit(1);
