import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { z } from "zod";

/**
 * Environment for the API process. Loads the nearest `.env` (the app is often
 * started from `apps/api`, while `.env` lives at the repository root), so local
 * development needs no extra tooling. Secrets never appear in this file.
 */
function findEnvFile(): string | null {
  let directory = process.cwd();
  for (let depth = 0; depth < 3; depth += 1) {
    const candidate = resolve(directory, ".env");
    if (existsSync(candidate)) return candidate;
    const parent = resolve(directory, "..");
    if (parent === directory) return null;
    directory = parent;
  }
  return null;
}

const envFile = findEnvFile();
if (envFile) {
  process.loadEnvFile(envFile);
}

/** Relative paths in `.env` resolve against the repository root, not the cwd. */
const projectRoot = envFile ? dirname(envFile) : process.cwd();

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  API_PORT: z.coerce.number().int().positive().default(4000),
  CLIENT_ORIGIN: z.string().url().default("http://localhost:3001"),
  BETTER_AUTH_URL: z.string().url().default("http://localhost:4000"),
  BETTER_AUTH_SECRET: z.string().min(32, "BETTER_AUTH_SECRET must be at least 32 characters"),
  CAREEROS_PG_PORT: z.coerce.number().int().positive().default(5432),
  CAREEROS_DB_NAME: z.string().default("careeros"),
  CAREEROS_APP_PASSWORD: z.string().min(1, "CAREEROS_APP_PASSWORD is required"),
  CAREEROS_JOBS_PASSWORD: z.string().default(""),
  RUN_JOBS: z.enum(["true", "false"]).default("true"),
  JOBS_SCHEMA: z.string().default("pgboss"),
  MAIL_DIR: z.string().default("var/mail"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
});

export interface AppConfig {
  nodeEnv: "development" | "test" | "production";
  apiPort: number;
  clientOrigin: string;
  authBaseUrl: string;
  authSecret: string;
  databaseUrl: string;
  jobsDatabaseUrl: string;
  runJobs: boolean;
  jobsSchema: string;
  mailDir: string;
  logLevel: string;
}

export function loadConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  const parsed = schema.parse(process.env);
  const databaseUrl = `postgresql://careeros_app:${encodeURIComponent(
    parsed.CAREEROS_APP_PASSWORD,
  )}@127.0.0.1:${parsed.CAREEROS_PG_PORT}/${parsed.CAREEROS_DB_NAME}`;

  // The queue owns only its own schema; it is never the migration role.
  const jobsDatabaseUrl = parsed.CAREEROS_JOBS_PASSWORD
    ? `postgresql://careeros_jobs:${encodeURIComponent(
        parsed.CAREEROS_JOBS_PASSWORD,
      )}@127.0.0.1:${parsed.CAREEROS_PG_PORT}/${parsed.CAREEROS_DB_NAME}`
    : "";

  return {
    nodeEnv: parsed.NODE_ENV,
    apiPort: parsed.API_PORT,
    clientOrigin: parsed.CLIENT_ORIGIN,
    authBaseUrl: parsed.BETTER_AUTH_URL,
    authSecret: parsed.BETTER_AUTH_SECRET,
    databaseUrl,
    jobsDatabaseUrl,
    runJobs: parsed.RUN_JOBS === "true",
    jobsSchema: parsed.JOBS_SCHEMA,
    mailDir: resolve(projectRoot, parsed.MAIL_DIR),
    logLevel: parsed.LOG_LEVEL,
    ...overrides,
  };
}
