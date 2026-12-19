import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { toFieldIssues, updateProfileSchema } from "@careeros/validation";
import {
  getProfileForWorkspace,
  updateProfileForWorkspace,
  withTenantTx,
  type ProfilePatch,
} from "@careeros/database/drizzle";
import type { Auth } from "../auth";
import { ApiError } from "../errors";
import { resolveContext } from "../services/context";

export function registerProfileRoutes(app: FastifyInstance, pool: Pool, auth: Auth): void {
  app.get("/api/v1/profile", async (request, reply) => {
    const context = await resolveContext(pool, auth, request.headers);

    const profile = await withTenantTx(pool, context.userId, (db) =>
      getProfileForWorkspace(db, context.workspaceId),
    );

    if (!profile) {
      throw ApiError.notFound("Career profile not found");
    }

    return reply.send({ profile });
  });

  app.patch("/api/v1/profile", async (request, reply) => {
    const context = await resolveContext(pool, auth, request.headers);

    const parsed = updateProfileSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      throw ApiError.validation(toFieldIssues(parsed.error));
    }

    if (Object.keys(parsed.data).length === 0) {
      throw ApiError.validation([{ path: [], message: "No profile fields supplied" }]);
    }

    // `country` is NOT NULL in the database, so a null must not reach the update.
    const { country, ...rest } = parsed.data;
    const patch: ProfilePatch = country === null ? rest : { ...rest, country };

    const profile = await withTenantTx(pool, context.userId, (db) =>
      updateProfileForWorkspace(db, context.workspaceId, patch),
    );

    if (!profile) {
      throw ApiError.notFound("Career profile not found");
    }

    return reply.send({ profile });
  });
}
