import { randomUUID } from "node:crypto";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Pool } from "pg";
import type { Job, PgBoss } from "pg-boss";
import { startJobs, QUEUES } from "../../apps/api/src/jobs/boss";
import type { FeedQueue } from "../../apps/api/src/jobs/feed-queue";
import type { AppConfig } from "../../apps/api/src/config/env";
import { FakeBoards } from "../api/job-fixtures";
import {
  appPool,
  loadEnv,
  ownerPool,
  resetData,
  seedAccount,
  TEST_DB,
  type SeededAccount,
} from "../database/helpers";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(check: () => Promise<boolean>, timeoutMs = 20_000): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await check()) return true;
    await sleep(300);
  }
  return false;
}

describe("pg-boss job runtime", () => {
  let owner: Pool;
  let app: Pool;
  let boss: PgBoss;
  let feedQueue: FeedQueue;
  let stop: () => Promise<void>;
  let alice: SeededAccount;
  let bob: SeededAccount;

  const env = loadEnv();
  const boards = new FakeBoards();
  const singletonQueue = "test.singleton";
  const retryQueue = "test.retry";

  beforeAll(async () => {
    owner = ownerPool();
    app = appPool();
    await resetData(owner);
    alice = await seedAccount(owner, "jobs-alice@example.test");
    bob = await seedAccount(owner, "jobs-bob@example.test");

    const mailDir = await mkdtemp(join(tmpdir(), "careeros-jobs-mail-"));
    const config: AppConfig = {
      nodeEnv: "test",
      apiPort: 0,
      clientOrigin: "http://localhost:3001",
      authBaseUrl: "http://localhost:4000",
      authSecret: env.authSecret,
      databaseUrl: `postgresql://careeros_app:${encodeURIComponent(env.appPassword)}@127.0.0.1:${env.port}/${TEST_DB}`,
      jobsDatabaseUrl: `postgresql://careeros_jobs:${encodeURIComponent(env.jobsPassword)}@127.0.0.1:${env.port}/${TEST_DB}`,
      runJobs: true,
      jobsSchema: "pgboss",
      mailDir,
      logLevel: "silent",
    };

    const handle = await startJobs(config, { pool: app, fetchImpl: boards.fetch });
    feedQueue = handle.feedQueue;
    boss = handle.boss;
    stop = handle.stop;

    for (const [name, options] of [
      [singletonQueue, { policy: "short" as const, retryLimit: 0 }],
      [retryQueue, { retryLimit: 1, retryDelay: 1 }],
    ] as const) {
      // Recreate so the queue policy is always the one under test.
      await boss.deleteQueue(name).catch(() => undefined);
      await boss.createQueue(name, options);
    }
  });

  afterAll(async () => {
    if (boss) {
      await boss.deleteQueue(singletonQueue).catch(() => undefined);
      await boss.deleteQueue(retryQueue).catch(() => undefined);
      await stop?.();
    }
    await owner.end();
    await app.end();
  });

  it("executes a job and writes tenant-scoped audit evidence", async () => {
    const jobId = await boss.send(QUEUES.systemHeartbeat, {
      userId: alice.userId,
      workspaceId: alice.workspaceId,
      note: "stage9",
    });

    expect(jobId).toBeTruthy();

    const found = await waitFor(async () => {
      const result = await owner.query(
        "select 1 from public.audit_logs where entity_id = $1 and action = 'system.heartbeat'",
        [jobId],
      );
      return (result.rowCount ?? 0) > 0;
    });

    expect(found).toBe(true);
  });

  it("checks a followed company, then stops once it is unfollowed", async () => {
    boards.boards = { acme: [{ id: "q1", title: "Frontend Engineer" }] };
    const feed = await owner.query<{ id: string }>(
      `insert into job_feeds (workspace_id, provider, board_token, company_name)
       values ($1, 'lever', 'acme', 'Acme') returning id`,
      [alice.workspaceId],
    );
    const feedId = feed.rows[0]!.id;
    const target = { userId: alice.userId, workspaceId: alice.workspaceId, feedId };
    const scheduled = async () =>
      (await boss.getSchedules(QUEUES.jobFeedSync)).find((row) => row.key === feedId);

    await feedQueue.schedule(target);
    expect(await scheduled()).toMatchObject({ data: target, options: { missed: "once" } });

    await feedQueue.requestSync(target);
    expect(
      await waitFor(async () => {
        const stored = await owner.query("select 1 from jobs where feed_id = $1", [feedId]);
        return stored.rowCount === 1;
      }),
    ).toBe(true);

    await owner.query("delete from job_feeds where id = $1", [feedId]);
    await feedQueue.requestSync(target);
    expect(await waitFor(async () => (await scheduled()) === undefined)).toBe(true);
  });

  it("cannot write outside the job's tenant, because RLS blocks it", async () => {
    // Alice's identity with Bob's workspace: provisioning/context resolution is
    // not involved here — the handler goes straight through withTenantTx.
    const jobId = await boss.send(QUEUES.systemHeartbeat, {
      userId: alice.userId,
      workspaceId: bob.workspaceId,
      note: "cross-tenant",
    });

    expect(jobId).toBeTruthy();

    const job = await waitFor(async () => {
      const current = await boss.getJobById(QUEUES.systemHeartbeat, jobId!);
      return current?.state === "failed";
    });

    expect(job).toBe(true);

    const leaked = await owner.query(
      "select 1 from public.audit_logs where workspace_id = $1 and action = 'system.heartbeat'",
      [bob.workspaceId],
    );
    expect(leaked.rowCount).toBe(0);
  });

  it("deduplicates by singletonKey on a short queue", async () => {
    let executions = 0;
    await boss.work(singletonQueue, async () => {
      executions += 1;
    });

    const [first, second] = await Promise.all([
      boss.send(singletonQueue, { run: 1 }, { singletonKey: "one-at-a-time" }),
      boss.send(singletonQueue, { run: 2 }, { singletonKey: "one-at-a-time" }),
    ]);

    expect([first, second].filter(Boolean)).toHaveLength(1);

    const ran = await waitFor(async () => executions >= 1, 10_000);
    expect(ran).toBe(true);
    await sleep(2_000);
    expect(executions).toBe(1);
  });

  it("retries a failing job before giving up", async () => {
    let attempts = 0;
    await boss.work(retryQueue, async (jobs: Job[]) => {
      for (const _job of jobs) {
        attempts += 1;
        if (attempts === 1) {
          throw new Error("stage9: first attempt fails");
        }
      }
    });

    const jobId = await boss.send(retryQueue, { run: randomUUID() });
    expect(jobId).toBeTruthy();

    const settled = await waitFor(async () => {
      const current = await boss.getJobById(retryQueue, jobId!);
      return current?.state === "completed";
    }, 25_000);

    expect(settled).toBe(true);
    expect(attempts).toBeGreaterThanOrEqual(2);
  });
});
