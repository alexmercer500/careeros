import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import type { Pool, PoolClient } from "pg";
import * as schema from "./schema";

export * from "./repositories/drizzle/identity";
export * from "./repositories/drizzle/career";
export * from "./repositories/drizzle/jobs";

export type Database = NodePgDatabase<typeof schema>;

export function createDb(pool: Pool): Database {
  return drizzle(pool, { schema });
}

/**
 * Runs a unit of work with Postgres RLS active for one user.
 *
 * `SET LOCAL` scopes both the role and the request claim to this transaction,
 * so a pooled connection cannot leak tenant identity into the next request.
 * The runtime role is NOINHERIT, so every tenant query must go through here.
 */
export async function withTenantTx<T>(
  pool: Pool,
  userId: string,
  fn: (db: Database) => Promise<T>,
): Promise<T> {
  const client: PoolClient = await pool.connect();
  try {
    await client.query("begin");
    await client.query("set local role careeros_authenticated");
    await client.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ sub: userId, role: "authenticated" }),
    ]);

    const result = await fn(drizzle(client, { schema }) as unknown as Database);
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
