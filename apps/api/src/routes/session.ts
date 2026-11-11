import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import type { Auth } from "../auth";
import { resolveContext } from "../services/context";

export function registerSessionRoutes(app: FastifyInstance, pool: Pool, auth: Auth): void {
  app.get("/api/v1/session", async (request, reply) => {
    const context = await resolveContext(pool, auth, request.headers);

    return reply.send({
      user: { id: context.userId, email: context.email },
      workspace: {
        id: context.workspaceId,
        name: context.workspaceName,
        role: context.role,
      },
    });
  });
}
