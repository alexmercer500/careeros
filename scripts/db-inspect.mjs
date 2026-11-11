/**
 * Prints the applied schema, RLS status, policy counts, triggers and enum count
 * for the local CareerOS database.
 *
 * Usage: node scripts/db-inspect.mjs    (reads credentials from .env)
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

const client = new Client({
  host: "127.0.0.1",
  port: Number(env.CAREEROS_PG_PORT ?? 5432),
  user: "careeros_owner",
  password: env.CAREEROS_OWNER_PASSWORD,
  database: process.env.CAREEROS_DB_NAME ?? "careeros",
});

await client.connect();

const tables = await client.query(`
  select c.relname as table_name, c.relrowsecurity as rls_enabled
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r'
  order by c.relname
`);

const policies = await client.query(`
  select tablename, count(*)::int as policy_count
  from pg_policies
  where schemaname = 'public'
  group by tablename
  order by tablename
`);

const triggers = await client.query(`
  select event_object_table as table_name, trigger_name
  from information_schema.triggers
  where trigger_schema = 'public'
  order by event_object_table, trigger_name
`);

const enums = await client.query(`
  select count(*)::int as n
  from pg_type t join pg_namespace n on n.oid = t.typnamespace
  where n.nspname = 'public' and t.typtype = 'e'
`);

const policyTotal = policies.rows.reduce((sum, row) => sum + row.policy_count, 0);

console.log(`TABLES (${tables.rowCount})`);
for (const row of tables.rows) {
  console.log(`  ${row.table_name.padEnd(32)} rls=${row.rls_enabled}`);
}

console.log(`\nPOLICIES (${policyTotal} across ${policies.rowCount} tables)`);
for (const row of policies.rows) {
  console.log(`  ${row.tablename.padEnd(32)} ${row.policy_count}`);
}

console.log(`\nTRIGGERS (${triggers.rowCount})`);
for (const row of triggers.rows) {
  console.log(`  ${row.table_name.padEnd(32)} ${row.trigger_name}`);
}

console.log(`\nENUMS ${enums.rows[0].n}`);

await client.end();
