import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import type { Auth } from "../auth";
import { ApiError } from "../errors";
import {
  createEducationRecord,
  deleteEducationRecord,
  listEducationRecords,
  updateEducationRecord,
} from "../services/career-details";
import { resolveContext } from "../services/context";
import { parseUuid } from "./params";

export function registerEducationRoutes(app: FastifyInstance, pool: Pool, auth: Auth): void {
  app.get("/api/v1/educations", async (request, reply) => {
    const context = await resolveContext(pool, auth, request.headers);
    return reply.send({ educations: await listEducationRecords(pool, context) });
  });

  app.post("/api/v1/educations", async (request, reply) => {
    const context = await resolveContext(pool, auth, request.headers);
    const education = await createEducationRecord(pool, context, request.body ?? {});
    return reply.status(201).send({ education });
  });

  app.patch("/api/v1/educations/:id", async (request, reply) => {
    const context = await resolveContext(pool, auth, request.headers);
    const { id } = request.params as { id: string };
    const education = await updateEducationRecord(
      pool,
      context,
      parseUuid(id, "Education record not found"),
      request.body ?? {},
    );
    if (!education) throw ApiError.notFound("Education record not found");
    return reply.send({ education });
  });

  app.delete("/api/v1/educations/:id", async (request, reply) => {
    const context = await resolveContext(pool, auth, request.headers);
    const { id } = request.params as { id: string };
    const deleted = await deleteEducationRecord(
      pool,
      context,
      parseUuid(id, "Education record not found"),
    );
    if (!deleted) throw ApiError.notFound("Education record not found");
    return reply.status(204).send();
  });
}
