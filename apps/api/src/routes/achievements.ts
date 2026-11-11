import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import type { Auth } from "../auth";
import { ApiError } from "../errors";
import {
  createAchievementRecord,
  deleteAchievementRecord,
  listAchievementRecords,
  updateAchievementRecord,
} from "../services/achievements";
import { resolveContext } from "../services/context";
import { parseUuid } from "./params";

export function registerAchievementRoutes(
  app: FastifyInstance,
  pool: Pool,
  auth: Auth,
): void {
  app.get("/api/v1/achievements", async (request, reply) => {
    const context = await resolveContext(pool, auth, request.headers);
    return reply.send({ achievements: await listAchievementRecords(pool, context) });
  });

  app.post("/api/v1/achievements", async (request, reply) => {
    const context = await resolveContext(pool, auth, request.headers);
    const achievement = await createAchievementRecord(pool, context, request.body ?? {});
    return reply.status(201).send({ achievement });
  });

  app.patch("/api/v1/achievements/:id", async (request, reply) => {
    const context = await resolveContext(pool, auth, request.headers);
    const { id } = request.params as { id: string };
    const achievement = await updateAchievementRecord(
      pool,
      context,
      parseUuid(id, "Achievement not found"),
      request.body ?? {},
    );
    if (!achievement) throw ApiError.notFound("Achievement not found");
    return reply.send({ achievement });
  });

  app.delete("/api/v1/achievements/:id", async (request, reply) => {
    const context = await resolveContext(pool, auth, request.headers);
    const { id } = request.params as { id: string };
    const deleted = await deleteAchievementRecord(
      pool,
      context,
      parseUuid(id, "Achievement not found"),
    );
    if (!deleted) throw ApiError.notFound("Achievement not found");
    return reply.status(204).send();
  });
}
