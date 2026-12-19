import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Pool } from "pg";
import { ownerPool } from "./helpers";

describe("schema foundation", () => {
  let pool: Pool;

  beforeAll(() => {
    pool = ownerPool();
  });

  afterAll(async () => {
    await pool.end();
  });

  it("creates the full 36-table application schema plus Better Auth tables", async () => {
    const result = await pool.query<{ table_schema: string; n: number }>(
      `select table_schema, count(*)::int as n
       from information_schema.tables
       where table_schema in ('public','auth') and table_type = 'BASE TABLE'
       group by table_schema order by table_schema`,
    );

    const counts = Object.fromEntries(result.rows.map((row) => [row.table_schema, row.n]));
    expect(counts.public).toBe(36);
    expect(counts.auth).toBe(4);
  });

  it("enables RLS on every public table", async () => {
    const result = await pool.query<{ relname: string }>(
      `select c.relname
       from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity
       order by c.relname`,
    );
    expect(result.rows).toEqual([]);
  });

  it("defines the expected policy surface", async () => {
    const policies = await pool.query<{ n: number }>(
      "select count(*)::int as n from pg_policies where schemaname = 'public'",
    );
    expect(policies.rows[0]?.n).toBeGreaterThanOrEqual(120);

    const tokens = await pool.query<{ n: number }>(
      "select count(*)::int as n from pg_policies where tablename = 'integration_tokens'",
    );
    expect(tokens.rows[0]?.n).toBe(0);
  });

  it("never clears workspace_id when a referenced row is deleted", async () => {
    const setNull = await pool.query<{ conname: string; clears_workspace: boolean }>(
      `select c.conname,
              exists (
                select 1 from pg_attribute a
                where a.attrelid = c.conrelid
                  and a.attname = 'workspace_id'
                  and a.attnum = any (coalesce(c.confdelsetcols, c.conkey))
              ) as clears_workspace
       from pg_constraint c
       join pg_namespace n on n.oid = c.connamespace
       where n.nspname = 'public' and c.contype = 'f' and c.confdeltype = 'n'
         and array_length(c.conkey, 1) > 1
       order by c.conname`,
    );
    expect(setNull.rows).toHaveLength(10);
    expect(setNull.rows.filter((row) => row.clears_workspace)).toEqual([]);
  });

  it("creates all domain enums", async () => {
    const result = await pool.query<{ n: number }>(
      `select count(*)::int as n
       from pg_type t join pg_namespace n on n.oid = t.typnamespace
       where n.nspname = 'public' and t.typtype = 'e'`,
    );
    expect(result.rows[0]?.n).toBe(26);
  });

  it("uses char(3) for currency columns", async () => {
    const result = await pool.query<{ column_name: string; character_maximum_length: number }>(
      `select column_name, character_maximum_length
       from information_schema.columns
       where table_schema = 'public'
         and column_name in ('default_currency','currency','compensation_currency')
       order by column_name`,
    );
    expect(result.rows.length).toBe(3);
    for (const row of result.rows) {
      expect(row.character_maximum_length, row.column_name).toBe(3);
    }
  });

  it("keeps the data-integrity constraints in the database", async () => {
    const result = await pool.query<{ conname: string }>(
      `select conname from pg_constraint
       where contype = 'c' and connamespace = 'public'::regnamespace
       order by conname`,
    );
    const names = result.rows.map((row) => row.conname);

    expect(names).toEqual(
      expect.arrayContaining([
        "achievements_approval_chk",
        "achievements_metric_chk",
        "match_assessments_hard_gate_chk",
        "approvals_expiry_chk",
        "approvals_payload_hash_chk",
        "submission_attempts_payload_hash_chk",
        "document_versions_version_chk",
      ]),
    );
  });

  it("does not let the runtime role own any relation", async () => {
    const result = await pool.query<{ n: number }>(
      `select count(*)::int as n from pg_class c
       join pg_roles r on r.oid = c.relowner
       where r.rolname = 'careeros_app'`,
    );
    expect(result.rows[0]?.n).toBe(0);
  });
});
