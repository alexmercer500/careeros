import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import {
  appPool,
  ownerPool,
  resetData,
  seedAccount,
  sqlState,
  withTenantTx,
  type SeededAccount,
} from "./helpers";

describe("tenant isolation on the real schema", () => {
  let owner: Pool;
  let app: Pool;
  let alice: SeededAccount;
  let bob: SeededAccount;

  beforeAll(async () => {
    owner = ownerPool();
    app = appPool();
    await resetData(owner);
    alice = await seedAccount(owner, "alice@example.test");
    bob = await seedAccount(owner, "bob@example.test");
  });

  afterAll(async () => {
    await owner.end();
    await app.end();
  });

  it("shows only the caller's workspace", async () => {
    const rows = await withTenantTx(app, alice.userId, async (client) => {
      const result = await client.query<{ id: string }>("select id from public.workspaces");
      return result.rows.map((row) => row.id);
    });

    expect(rows).toEqual([alice.workspaceId]);
  });

  it("filters every tenant table without an application-level WHERE clause", async () => {
    const count = await withTenantTx(app, alice.userId, async (client) => {
      const result = await client.query<{ n: number }>(
        "select count(*)::int as n from public.career_profiles",
      );
      return result.rows[0]?.n ?? 0;
    });

    expect(count).toBe(1);
  });

  it("rejects an insert into another workspace", async () => {
    const error = await withTenantTx(app, alice.userId, async (client) => {
      await client.query(
        `insert into public.career_profiles (workspace_id, user_id) values ($1, $2)`,
        [bob.workspaceId, alice.userId],
      );
    }).catch((caught: unknown) => caught);

    expect(sqlState(error)).toBe("42501");
  });

  it("ignores an update targeting another workspace", async () => {
    const affected = await withTenantTx(app, alice.userId, async (client) => {
      const result = await client.query(
        "update public.career_profiles set headline = 'compromised' where workspace_id = $1",
        [bob.workspaceId],
      );
      return result.rowCount;
    });

    expect(affected).toBe(0);

    const check = await owner.query<{ headline: string | null }>(
      "select headline from public.career_profiles where workspace_id = $1",
      [bob.workspaceId],
    );
    expect(check.rows[0]?.headline).toBeNull();
  });

  it("fails closed for the runtime role outside a tenant transaction", async () => {
    const error = await app
      .query("select id from public.workspaces")
      .catch((caught: unknown) => caught);

    expect(sqlState(error)).toBe("42501");
  });

  it("hides integration secrets from the policy role entirely", async () => {
    const error = await withTenantTx(app, alice.userId, async (client) => {
      await client.query("select * from public.integration_tokens");
    }).catch((caught: unknown) => caught);

    expect(sqlState(error)).toBe("42501");
  });

  it("exposes system document templates but not another tenant's", async () => {
    await owner.query(
      `insert into public.document_templates (id, key, name, kind, engine, is_system)
       values ($1, 'system-default', 'System default', 'resume', 'docx', true)`,
      [randomUUID()],
    );
    await owner.query(
      `insert into public.document_templates (id, workspace_id, key, name, kind, engine, is_system)
       values ($1, $2, 'bob-private', 'Bob private', 'resume', 'docx', false)`,
      [randomUUID(), bob.workspaceId],
    );

    const keys = await withTenantTx(app, alice.userId, async (client) => {
      const result = await client.query<{ key: string }>(
        "select key from public.document_templates order by key",
      );
      return result.rows.map((row) => row.key);
    });

    expect(keys).toEqual(["system-default"]);
  });

  it("blocks updates to append-only tables at the database level", async () => {
    const jobId = randomUUID();
    await owner.query(
      `insert into public.jobs
         (id, workspace_id, title, company, description, description_hash, source)
       values ($1, $2, 'Engineer', 'Acme', 'Build things', $3, 'manual')`,
      [jobId, alice.workspaceId, `hash-${jobId}`],
    );

    const assessmentId = randomUUID();
    await owner.query(
      `insert into public.match_assessments
         (id, workspace_id, job_id, profile_snapshot_hash, overall_score, band,
          weights_version, prompt_version, model_provider, model_name, input_hash)
       values ($1, $2, $3, 'snapshot', 80, 'strong', 'v1', 'v1', 'mock', 'mock', 'input')`,
      [assessmentId, alice.workspaceId, jobId],
    );

    const error = await owner
      .query("update public.match_assessments set overall_score = 10 where id = $1", [
        assessmentId,
      ])
      .catch((caught: unknown) => caught);

    expect(sqlState(error)).toBe("42501");
  });
});
