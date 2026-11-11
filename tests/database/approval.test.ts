import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Pool } from "pg";
import {
  ownerPool,
  resetData,
  seedAccount,
  seedApplication,
  sqlState,
  type SeededAccount,
  type SeededApplication,
} from "./helpers";

const HASH = "a".repeat(64);

describe("approval and submission invariants", () => {
  let pool: Pool;
  let account: SeededAccount;
  let seeded: SeededApplication;

  beforeAll(async () => {
    pool = ownerPool();
    await resetData(pool);
    account = await seedAccount(pool, "approval@example.test");
    seeded = await seedApplication(pool, account);
  });

  afterAll(async () => {
    await pool.end();
  });

  /** A fresh job + application, so partial unique indexes do not collide across tests. */
  async function newApplication(): Promise<string> {
    const jobId = randomUUID();
    await pool.query(
      `insert into public.jobs
         (id, workspace_id, title, company, description, description_hash, source)
       values ($1, $2, 'Engineer', 'Acme', 'Build things', $3, 'manual')`,
      [jobId, account.workspaceId, `hash-${jobId}`],
    );

    const applicationId = randomUUID();
    await pool.query(
      `insert into public.applications (id, workspace_id, career_profile_id, job_id)
       values ($1, $2, $3, $4)`,
      [applicationId, account.workspaceId, account.profileId, jobId],
    );
    return applicationId;
  }

  async function createApproval(
    applicationId: string,
    overrides: Record<string, unknown> = {},
  ): Promise<string> {
    const id = randomUUID();
    const values: Record<string, unknown> = {
      id,
      workspace_id: account.workspaceId,
      application_id: applicationId,
      approval_type: "application_submission",
      approved_by: account.userId,
      payload_hash: HASH,
      payload: JSON.stringify({ documents: [seeded.versionId] }),
      expires_at: new Date(Date.now() + 3_600_000).toISOString(),
      ...overrides,
    };

    const columns = Object.keys(values);
    const placeholders = columns.map((_, index) => `$${index + 1}`);
    await pool.query(
      `insert into public.approvals (${columns.join(", ")}) values (${placeholders.join(", ")})`,
      Object.values(values),
    );
    return id;
  }

  it("requires a 64-character payload hash", async () => {
    const applicationId = await newApplication();
    const error = await createApproval(applicationId, { payload_hash: "a".repeat(63) }).catch(
      (caught: unknown) => caught,
    );
    expect(sqlState(error)).toBe("23514");
  });

  it("requires the approval to expire after it was created", async () => {
    const applicationId = await newApplication();
    const error = await createApproval(applicationId, {
      created_at: new Date(Date.now() - 3_600_000).toISOString(),
      expires_at: new Date(Date.now() - 7_200_000).toISOString(),
    }).catch((caught: unknown) => caught);

    expect(sqlState(error)).toBe("23514");
  });

  it("allows only one live approval per application and type", async () => {
    const applicationId = await newApplication();
    const first = await createApproval(applicationId);

    const duplicate = await createApproval(applicationId).catch((caught: unknown) => caught);
    expect(sqlState(duplicate)).toBe("23505");

    await pool.query("update public.approvals set consumed_at = now() where id = $1", [first]);
    await expect(createApproval(applicationId)).resolves.toBeTruthy();
  });

  it("prevents deleting an approval that a submission references", async () => {
    const applicationId = await newApplication();
    const approvalId = await createApproval(applicationId);

    await pool.query(
      `insert into public.submission_attempts
         (id, workspace_id, application_id, approval_id, idempotency_key, request_payload_hash)
       values ($1, $2, $3, $4, $5, $6)`,
      [randomUUID(), account.workspaceId, applicationId, approvalId, `idem-${approvalId}`, HASH],
    );

    const error = await pool
      .query("delete from public.approvals where id = $1", [approvalId])
      .catch((caught: unknown) => caught);

    expect(sqlState(error)).toBe("23503");
  });

  it("enforces submission idempotency by key and by approval", async () => {
    const applicationId = await newApplication();
    const approvalId = await createApproval(applicationId);
    const key = `idem-${randomUUID()}`;

    await pool.query(
      `insert into public.submission_attempts
         (id, workspace_id, application_id, approval_id, idempotency_key, request_payload_hash)
       values ($1, $2, $3, $4, $5, $6)`,
      [randomUUID(), account.workspaceId, applicationId, approvalId, key, HASH],
    );

    const duplicateKey = await pool
      .query(
        `insert into public.submission_attempts
           (id, workspace_id, application_id, approval_id, idempotency_key, request_payload_hash)
         values ($1, $2, $3, null, $4, $5)`,
        [randomUUID(), account.workspaceId, applicationId, key, HASH],
      )
      .catch((caught: unknown) => caught);
    expect(sqlState(duplicateKey)).toBe("23505");

    const duplicateApproval = await pool
      .query(
        `insert into public.submission_attempts
           (id, workspace_id, application_id, approval_id, idempotency_key, request_payload_hash)
         values ($1, $2, $3, $4, $5, $6)`,
        [
          randomUUID(),
          account.workspaceId,
          applicationId,
          approvalId,
          `other-${randomUUID()}`,
          HASH,
        ],
      )
      .catch((caught: unknown) => caught);
    expect(sqlState(duplicateApproval)).toBe("23505");
  });

  it("makes a submitted document version immutable", async () => {
    const applicationId = await newApplication();
    const versionId = randomUUID();

    await pool.query(
      `insert into public.document_versions
         (id, workspace_id, document_id, version_no, content, content_hash)
       values ($1, $2, $3, 2, '{"sections":[]}'::jsonb, 'hash')`,
      [versionId, account.workspaceId, seeded.documentId],
    );
    await pool.query(
      `insert into public.application_documents
         (id, workspace_id, application_id, document_version_id, role, content_hash, is_submitted, submitted_at)
       values ($1, $2, $3, $4, 'resume', 'hash', true, now())`,
      [randomUUID(), account.workspaceId, applicationId, versionId],
    );

    const update = await pool
      .query("update public.document_versions set content = '{\"x\":1}'::jsonb where id = $1", [
        versionId,
      ])
      .catch((caught: unknown) => caught);
    expect(sqlState(update)).toBe("42501");

    const remove = await pool
      .query("delete from public.document_versions where id = $1", [versionId])
      .catch((caught: unknown) => caught);
    expect(sqlState(remove)).toBe("42501");
  });

  it("records document claims that trace a version back to facts", async () => {
    const claimId = randomUUID();
    await pool.query(
      `insert into public.document_claims
         (id, workspace_id, document_version_id, claim_text, fact_type, fact_id)
       values ($1, $2, $3, 'Built the thing', 'experience', $4)`,
      [claimId, account.workspaceId, seeded.versionId, randomUUID()],
    );

    const claim = await pool.query<{ claim_text: string }>(
      "select claim_text from public.document_claims where id = $1",
      [claimId],
    );
    expect(claim.rows[0]?.claim_text).toBe("Built the thing");
  });

  it("never lets a hard requirement mismatch hide behind a high score", async () => {
    const insert = (band: string) => {
      const id = randomUUID();
      return pool.query(
        `insert into public.match_assessments
           (id, workspace_id, job_id, profile_snapshot_hash, overall_score, band,
            hard_requirement_failures, weights_version, prompt_version,
            model_provider, model_name, input_hash)
         values ($1, $2, $3, 'snapshot', 95, $4, '["requires 10 years"]'::jsonb,
                 'v1', 'v1', 'mock', 'mock', 'input')`,
        [id, account.workspaceId, seeded.jobId, band],
      );
    };

    const rejected = await insert("excellent").catch((caught: unknown) => caught);
    expect(sqlState(rejected)).toBe("23514");
    await expect(insert("possible")).resolves.toBeTruthy();
  });

  it("never approves an achievement that lacks evidence", async () => {
    const insert = (verification: string, resumeApproved: boolean) =>
      pool.query(
        `insert into public.achievements
           (id, workspace_id, career_profile_id, description, verification, resume_approved)
         values ($1, $2, $3, 'Improved performance by 27%', $4, $5)`,
        [randomUUID(), account.workspaceId, account.profileId, verification, resumeApproved],
      );

    const rejected = await insert("needs_evidence", true).catch((caught: unknown) => caught);
    expect(sqlState(rejected)).toBe("23514");
    await expect(insert("verified", true)).resolves.toBeTruthy();
  });

  it("allows at most one active application per job", async () => {
    const jobId = randomUUID();
    await pool.query(
      `insert into public.jobs
         (id, workspace_id, title, company, description, description_hash, source)
       values ($1, $2, 'Engineer', 'Acme', 'Build things', $3, 'manual')`,
      [jobId, account.workspaceId, `hash-${jobId}`],
    );

    const firstId = randomUUID();
    await pool.query(
      `insert into public.applications (id, workspace_id, career_profile_id, job_id)
       values ($1, $2, $3, $4)`,
      [firstId, account.workspaceId, account.profileId, jobId],
    );

    const second = await pool
      .query(
        `insert into public.applications (id, workspace_id, career_profile_id, job_id)
         values ($1, $2, $3, $4)`,
        [randomUUID(), account.workspaceId, account.profileId, jobId],
      )
      .catch((caught: unknown) => caught);
    expect(sqlState(second)).toBe("23505");

    await pool.query("update public.applications set status = 'rejected' where id = $1", [firstId]);

    await expect(
      pool.query(
        `insert into public.applications (id, workspace_id, career_profile_id, job_id)
         values ($1, $2, $3, $4)`,
        [randomUUID(), account.workspaceId, account.profileId, jobId],
      ),
    ).resolves.toBeTruthy();
  });
});
