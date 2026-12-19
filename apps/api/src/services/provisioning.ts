import type { Pool } from "pg";

export interface ProvisionableUser {
  id: string;
  email: string;
  name?: string | null;
}

/**
 * Calls the SECURITY DEFINER provisioning function. Idempotent: it returns the
 * existing workspace when one already exists, so it is safe to call on every
 * sign-in as a repair path.
 */
export async function ensureProvisioned(pool: Pool, user: ProvisionableUser): Promise<void> {
  await pool.query("select public.provision_account($1, $2, $3)", [
    user.id,
    user.email,
    user.name ?? null,
  ]);
}
