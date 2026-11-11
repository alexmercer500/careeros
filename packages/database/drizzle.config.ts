import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "drizzle-kit";

/**
 * Drizzle Kit owns migrations from Stage 3 onward.
 *
 * The connection string is built from the repository-root `.env` so no
 * credential ever appears in this file. `generate` does not need a live
 * database; `migrate` does, and uses the migration role.
 */
function readRootEnv(): Record<string, string> {
  const path = resolve(process.cwd(), "../../.env");
  if (!existsSync(path)) return {};
  const env: Record<string, string> = {};
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const match = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (match) env[match[1]] = match[2];
  }
  return env;
}

const env = readRootEnv();
const port = env.CAREEROS_PG_PORT ?? "5432";
const password = encodeURIComponent(env.CAREEROS_OWNER_PASSWORD ?? "");
const database = process.env.CAREEROS_DB_NAME ?? "careeros";

export default defineConfig({
  schema: "./src/schema",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: `postgresql://careeros_owner:${password}@127.0.0.1:${port}/${database}`,
  },
  schemaFilter: ["public", "auth"],
  verbose: true,
  strict: true,
});
