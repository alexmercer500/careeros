import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import type { Auth } from "../auth";
import { ApiError } from "../errors";
import {
  createExperienceRecord,
  deleteExperienceRecord,
  listExperienceRecords,
  updateExperienceRecord,
} from "../services/career-records";
import { resolveContext } from "../services/context";
import { parseUuid } from "./params";

export function registerExperienceRoutes(
  app: FastifyInstance,
  pool: Pool,
  auth: Auth,
): void {
  app.get("/api/v1/experiences", async (request, reply) => {
    const context = await resolveContext(pool, auth, request.headers);
    const experiences = await listExperienceRecords(pool, context);
    return reply.send({ experiences });
  });

  app.post("/api/v1/experiences", async (request, reply) => {
    const context = await resolveContext(pool, auth, request.headers);
    const experience = await createExperienceRecord(pool, context, request.body ?? {});
    return reply.status(201).send({ experience });
  });

  app.patch("/api/v1/experiences/:id", async (request, reply) => {
    const context = await resolveContext(pool, auth, request.headers);
    const { id } = request.params as { id: string };
    const experience = await updateExperienceRecord(
      pool,
      context,
      parseUuid(id, "Experience not found"),
      request.body ?? {},
    );
    if (!experience) throw ApiError.notFound("Experience not found");
    return reply.send({ experience });
  });

  app.delete("/api/v1/experiences/:id", async (request, reply) => {
    const context = await resolveContext(pool, auth, request.headers);
    const { id } = request.params as { id: string };
    const deleted = await deleteExperienceRecord(
      pool,
      context,
      parseUuid(id, "Experience not found"),
    );
    if (!deleted) throw ApiError.notFound("Experience not found");
    return reply.status(204).send();
  });
}
