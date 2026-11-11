import { PgBoss, type Job } from "pg-boss";
import type { Pool } from "pg";
import { withTenantTx } from "@careeros/database/drizzle";
import { auditLogs } from "@careeros/database/schema";
import type { AppConfig } from "../config/env";

export const QUEUES = {
  systemHeartbeat: "system.heartbeat",
} as const;

export interface HeartbeatPayload {
  userId: string;
  workspaceId: string;
  note?: string;
}

export interface JobsHandle {
  boss: PgBoss;
  stop(): Promise<void>;
}

async function ensureQueue(
  boss: PgBoss,
  name: string,
  options: Parameters<PgBoss["createQueue"]>[1],
): Promise<void> {
  const existing = await boss.getQueue(name);
  if (!existing) {
    await boss.createQueue(name, options);
  }
}

/**
 * Starts pg-boss on the same PostgreSQL server, in its own schema and under its
 * own least-privilege role. The queue role can only manage `pgboss`; job
 * handlers reach application data through the runtime pool and `withTenantTx`,
 * re-establishing tenant context from the payload on every execution.
 */
export async function startJobs(
  config: AppConfig,
  deps: { pool: Pool },
): Promise<JobsHandle> {
  if (!config.jobsDatabaseUrl) {
    throw new Error("CAREEROS_JOBS_PASSWORD is required when RUN_JOBS is true");
  }

  const boss = new PgBoss({
    connectionString: config.jobsDatabaseUrl,
    schema: config.jobsSchema,
    // The schema is created by the role bootstrap (db-init), owned by the queue
    // role. pg-boss must not attempt DDL on the database itself.
    createSchema: false,
    max: 5,
    supervise: true,
    schedule: true,
  });

  boss.on("error", (error: unknown) => {
    console.error("pg-boss error", error);
  });

  await boss.start();

  await ensureQueue(boss, QUEUES.systemHeartbeat, {
    retryLimit: 2,
    retryDelay: 2,
    expireInSeconds: 60,
  });

  await boss.work<HeartbeatPayload>(QUEUES.systemHeartbeat, async (jobs: Job<HeartbeatPayload>[]) => {
    for (const job of jobs) {
      // Tenant context is rebuilt from the payload — never inherited from a
      // previous job or from the queue schema.
      await withTenantTx(deps.pool, job.data.userId, async (db) => {
        await db.insert(auditLogs).values({
          workspaceId: job.data.workspaceId,
          actorUserId: job.data.userId,
          actorType: "system",
          action: "system.heartbeat",
          entityType: "job",
          entityId: job.id,
          after: { note: job.data.note ?? null },
        });
      });
    }
  });

  return {
    boss,
    async stop() {
      await boss.stop({ graceful: true });
    },
  };
}
