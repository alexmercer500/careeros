/**
 * Creates a disposable `careeros_test` database and applies all migrations.
 *
 * Used by the database test suite so tests never touch the development data.
 * Requires the admin credentials from `.env` (bootstrap only).
 *
 * Usage: node scripts/db-test-setup.mjs
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Client } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";

const ENV_PATH = resolve(process.cwd(), ".env");
if (!existsSync(ENV_PATH)) {
  console.error("Missing .env. Run `pnpm pg:up` first.");
  process.exit(1);
}

const env = {};
for (const line of readFileSync(ENV_PATH, "utf8").split(/\r?\n/)) {
  const match = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
  if (match) env[match[1]] = match[2];
}

const port = Number(env.CAREEROS_PG_PORT ?? 5432);
const dbName = "careeros_test";

const admin = new Client({
  host: "127.0.0.1",
  port,
  user: "postgres",
  password: env.POSTGRES_ADMIN_PASSWORD,
  database: "postgres",
});

await admin.connect();
await admin.query(
  `select pg_terminate_backend(pid) from pg_stat_activity where datname = $1 and pid <> pg_backend_pid()`,
  [dbName],
);
await admin.query(`drop database if exists ${dbName}`);
await admin.query(`create database ${dbName} owner careeros_owner`);
await admin.query(`grant connect on database ${dbName} to careeros_owner, careeros_app, careeros_jobs`);
await admin.end();

// pg-boss needs its own schema in the test database, owned by the queue role.
const adminDb = new Client({
  host: "127.0.0.1",
  port,
  user: "postgres",
  password: env.POSTGRES_ADMIN_PASSWORD,
  database: dbName,
});
await adminDb.connect();
await adminDb.query("create schema if not exists pgboss authorization careeros_jobs");
await adminDb.end();

const owner = new Client({
  host: "127.0.0.1",
  port,
  user: "careeros_owner",
  password: env.CAREEROS_OWNER_PASSWORD,
  database: dbName,
});

await owner.connect();
try {
  await migrate(drizzle(owner), {
    migrationsFolder: resolve(process.cwd(), "packages/database/drizzle"),
  });
} catch (error) {
  console.error("MIGRATION FAILED:", error?.message ?? error);
  if (error?.query) console.error("SQL:", error.query);
  await owner.end().catch(() => undefined);
  process.exit(1);
}

const tables = await owner.query(
  `select count(*)::int as n from information_schema.tables
   where table_schema in ('public','auth') and table_type = 'BASE TABLE'`,
);
const policies = await owner.query(
  "select count(*)::int as n from pg_policies where schemaname = 'public'",
);

console.log(
  JSON.stringify({ database: dbName, tables: tables.rows[0].n, policies: policies.rows[0].n }),
);

await owner.end();
