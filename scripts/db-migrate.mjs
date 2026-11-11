/**
 * Applies Drizzle migrations to the local CareerOS database as the migration
 * role. Never uses the runtime credentials.
 *
 * Usage: node scripts/db-migrate.mjs [--database careeros_test]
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

const databaseFlag = process.argv.indexOf("--database");
const database = databaseFlag !== -1 ? process.argv[databaseFlag + 1] : "careeros";

const client = new Client({
  host: "127.0.0.1",
  port: Number(env.CAREEROS_PG_PORT ?? 5432),
  user: "careeros_owner",
  password: env.CAREEROS_OWNER_PASSWORD,
  database,
});

await client.connect();
const db = drizzle(client);

await migrate(db, {
  migrationsFolder: resolve(process.cwd(), "packages/database/drizzle"),
});

const tables = await client.query(
  `select count(*)::int as n from information_schema.tables
   where table_schema in ('public','auth') and table_type = 'BASE TABLE'`,
);

console.log(
  JSON.stringify({ database, migrationsFolder: "packages/database/drizzle", tables: tables.rows[0].n }),
);

await client.end();
