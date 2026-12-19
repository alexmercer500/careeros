import { fromNodeHeaders } from "better-auth/node";
import type { IncomingHttpHeaders } from "node:http";
import type { Pool } from "pg";
import { findMembership, withTenantTx } from "@careeros/database/drizzle";
import type { Auth } from "../auth";
import { ApiError } from "../errors";
import { ensureProvisioned } from "./provisioning";

export interface AuthContext {
  userId: string;
  email: string;
  workspaceId: string;
  workspaceName: string;
  role: "owner" | "admin" | "member";
}

/**
 * Resolves identity from the session and the workspace from membership rows.
 *
 * The workspace id is never taken from the request. When a session exists but
 * provisioning never completed (Better Auth's `after` hook is not transactional
 * with user creation), it is repaired here before returning.
 */
export async function resolveContext(
  pool: Pool,
  auth: Auth,
  headers: IncomingHttpHeaders,
): Promise<AuthContext> {
  const session = await auth.api.getSession({ headers: fromNodeHeaders(headers) });
  if (!session) {
    throw ApiError.unauthorized();
  }

  const load = () =>
    withTenantTx(pool, session.user.id, (db) => findMembership(db, session.user.id));

  let membership = await load();

  if (!membership) {
    await ensureProvisioned(pool, {
      id: session.user.id,
      email: session.user.email,
      name: session.user.name,
    });
    membership = await load();
  }

  if (!membership) {
    throw new ApiError(409, "workspace_not_provisioned", "Account has no workspace");
  }

  return {
    userId: session.user.id,
    email: session.user.email,
    workspaceId: membership.workspaceId,
    workspaceName: membership.workspaceName,
    role: membership.role,
  };
}
