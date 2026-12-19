import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Pool, type PoolClient } from "pg";

export const TEST_DB = "careeros_test";

export interface TestEnv {
  port: number;
  ownerPassword: string;
  appPassword: string;
  jobsPassword: string;
  authSecret: string;
}

export function loadEnv(): TestEnv {
  const path = resolve(process.cwd(), ".env");
  if (!existsSync(path)) throw new Error("Missing .env. Run `pnpm pg:up` first.");
  const env: Record<string, string> = {};
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const match = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (match) {
      const key = match[1];
      const value = match[2];
      if (key !== undefined && value !== undefined) env[key] = value;
    }
  }
  return {
    port: Number(env.CAREEROS_PG_PORT ?? 5432),
    ownerPassword: env.CAREEROS_OWNER_PASSWORD ?? "",
    appPassword: env.CAREEROS_APP_PASSWORD ?? "",
    jobsPassword: env.CAREEROS_JOBS_PASSWORD ?? "",
    authSecret: env.BETTER_AUTH_SECRET ?? "",
  };
}

const env = loadEnv();

export function ownerPool(): Pool {
  return new Pool({
    host: "127.0.0.1",
    port: env.port,
    user: "careeros_owner",
    password: env.ownerPassword,
    database: TEST_DB,
    max: 4,
  });
}

export function appPool(): Pool {
  return new Pool({
    host: "127.0.0.1",
    port: env.port,
    user: "careeros_app",
    password: env.appPassword,
    database: TEST_DB,
    max: 4,
  });
}

/**
 * Executes as the policy role inside a transaction, with the request claim set.
 * This mirrors `withTenantTx` in the API.
 */
export async function withTenantTx<T>(
  pool: Pool,
  userId: string,
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("set local role careeros_authenticated");
    await client.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ sub: userId, role: "authenticated" }),
    ]);
    const result = await fn(client);
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export async function resetData(pool: Pool): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query(`
      do $$
      declare t text;
      begin
        for t in select tablename from pg_tables where schemaname = 'public' loop
          execute format('truncate table public.%I cascade', t);
        end loop;
      end $$;
    `);
    await client.query("truncate table auth.user cascade");
  } finally {
    client.release();
  }
}

export interface SeededAccount {
  userId: string;
  workspaceId: string;
  profileId: string;
  email: string;
}

export async function seedAccount(
  pool: Pool,
  email = `user-${randomUUID()}@example.test`,
): Promise<SeededAccount> {
  const userId = randomUUID();
  const workspaceId = randomUUID();
  const profileId = randomUUID();

  await pool.query(
    "insert into auth.user (id, name, email, email_verified) values ($1, $2, $3, true)",
    [userId, "Test Person", email],
  );
  await pool.query("insert into public.users (id, email) values ($1, $2)", [userId, email]);
  await pool.query(
    "insert into public.workspaces (id, name, slug, owner_id) values ($1, $2, $3, $4)",
    [workspaceId, "Personal workspace", `ws-${workspaceId.replace(/-/g, "")}`, userId],
  );
  await pool.query(
    "insert into public.workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner')",
    [workspaceId, userId],
  );
  await pool.query(
    "insert into public.career_profiles (id, workspace_id, user_id) values ($1, $2, $3)",
    [profileId, workspaceId, userId],
  );

  return { userId, workspaceId, profileId, email };
}

export interface SeededApplication {
  jobId: string;
  documentId: string;
  versionId: string;
  applicationId: string;
}

export async function seedApplication(
  pool: Pool,
  account: SeededAccount,
): Promise<SeededApplication> {
  const jobId = randomUUID();
  const documentId = randomUUID();
  const versionId = randomUUID();
  const applicationId = randomUUID();

  await pool.query(
    `insert into public.jobs
       (id, workspace_id, title, company, description, description_hash, source)
     values ($1, $2, 'Senior Engineer', 'Acme', 'Build things', $3, 'manual')`,
    [jobId, account.workspaceId, `hash-${jobId}`],
  );
  await pool.query(
    `insert into public.documents (id, workspace_id, career_profile_id, kind, title)
     values ($1, $2, $3, 'resume', 'Resume')`,
    [documentId, account.workspaceId, account.profileId],
  );
  await pool.query(
    `insert into public.document_versions
       (id, workspace_id, document_id, version_no, content, content_hash)
     values ($1, $2, $3, 1, '{"sections":[]}'::jsonb, $4)`,
    [versionId, account.workspaceId, documentId, `content-${versionId}`],
  );
  await pool.query(
    `insert into public.applications
       (id, workspace_id, career_profile_id, job_id)
     values ($1, $2, $3, $4)`,
    [applicationId, account.workspaceId, account.profileId, jobId],
  );

  return { jobId, documentId, versionId, applicationId };
}

/** PostgreSQL errors may be wrapped; walk the cause chain for the SQLSTATE. */
export function sqlState(error: unknown): string | undefined {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && current; depth += 1) {
    const candidate = current as { code?: unknown; cause?: unknown };
    if (typeof candidate.code === "string") return candidate.code;
    current = candidate.cause;
  }
  return undefined;
}
