import { PgBoss, type Job } from "pg-boss";
import type { Pool } from "pg";
import { withTenantTx } from "@careeros/database/drizzle";
import { auditLogs } from "@careeros/database/schema";
import type { AppConfig } from "../config/env";
import type { FetchLike } from "../job-sources/http";
import { syncFeed, type FeedTarget } from "../services/job-sync";
import { dailyCron, type FeedQueue } from "./feed-queue";

export const QUEUES = {
  systemHeartbeat: "system.heartbeat",
  jobFeedSync: "jobs.feed-sync",
} as const;

export interface HeartbeatPayload {
  userId: string;
  workspaceId: string;
  note?: string;
}

export interface JobsHandle {
  boss: PgBoss;
  feedQueue: FeedQueue;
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

function createFeedQueue(boss: PgBoss): FeedQueue {
  return {
    async requestSync(target) {
      // The "short" policy keeps one waiting job per feed, however often asked.
      await boss.send(QUEUES.jobFeedSync, target, { singletonKey: target.feedId });
    },
    async schedule(target) {
      await boss.schedule(QUEUES.jobFeedSync, dailyCron(target.feedId), target, {
        key: target.feedId,
        tz: "UTC",
        // The app is not always running: one missed check is made up on start.
        missed: "once",
      });
    },
    async unschedule(feedId) {
      await boss.unschedule(QUEUES.jobFeedSync, feedId);
    },
  };
}

/**
 * Starts pg-boss on the same PostgreSQL server, in its own schema and under its
 * own least-privilege role. The queue role can only manage `pgboss`; job
 * handlers reach application data through the runtime pool and `withTenantTx`,
 * re-establishing tenant context from the payload on every execution.
 *
 * With `work: false` this process only adds jobs, for a separate worker to run.
 */
export async function startJobs(
  config: AppConfig,
  deps: { pool: Pool; work?: boolean; fetchImpl?: FetchLike },
): Promise<JobsHandle> {
  const work = deps.work ?? true;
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
    supervise: work,
    schedule: work,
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

  await ensureQueue(boss, QUEUES.jobFeedSync, {
    policy: "short",
    retryLimit: 2,
    retryDelay: 60,
    retryBackoff: true,
    expireInSeconds: 900,
  });

  const feedQueue = createFeedQueue(boss);
  const handle: JobsHandle = {
    boss,
    feedQueue,
    async stop() {
      await boss.stop({ graceful: true });
    },
  };
  if (!work) return handle;

  await boss.work<FeedTarget>(QUEUES.jobFeedSync, async (jobs: Job<FeedTarget>[]) => {
    for (const job of jobs) {
      const outcome = await syncFeed(deps.pool, job.data, deps.fetchImpl);
      if (outcome.status === "gone") {
        // Unfollowed, or no longer visible to this user: stop checking it.
        await feedQueue.unschedule(job.data.feedId);
      } else if (outcome.status === "failed" && outcome.retryable) {
        throw new Error("The job board could not be reached");
      } else if (outcome.status === "synced" && outcome.remaining > 0 && outcome.added > 0) {
        await feedQueue.requestSync(job.data);
      }
    }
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

  return handle;
}
