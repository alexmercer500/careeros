import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import type { Auth } from "../auth";
import { ApiError } from "../errors";
import {
  createSkillRecord,
  deleteSkillRecord,
  listSkillRecords,
  updateSkillRecord,
} from "../services/career-details";
import { resolveContext } from "../services/context";
import { parseUuid } from "./params";

export function registerSkillRoutes(app: FastifyInstance, pool: Pool, auth: Auth): void {
  app.get("/api/v1/skills", async (request, reply) => {
    const context = await resolveContext(pool, auth, request.headers);
    return reply.send({ skills: await listSkillRecords(pool, context) });
  });

  app.post("/api/v1/skills", async (request, reply) => {
    const context = await resolveContext(pool, auth, request.headers);
    const skill = await createSkillRecord(pool, context, request.body ?? {});
    return reply.status(201).send({ skill });
  });

  app.patch("/api/v1/skills/:id", async (request, reply) => {
    const context = await resolveContext(pool, auth, request.headers);
    const { id } = request.params as { id: string };
    const skill = await updateSkillRecord(
      pool,
      context,
      parseUuid(id, "Skill not found"),
      request.body ?? {},
    );
    if (!skill) throw ApiError.notFound("Skill not found");
    return reply.send({ skill });
  });

  app.delete("/api/v1/skills/:id", async (request, reply) => {
    const context = await resolveContext(pool, auth, request.headers);
    const { id } = request.params as { id: string };
    const deleted = await deleteSkillRecord(pool, context, parseUuid(id, "Skill not found"));
    if (!deleted) throw ApiError.notFound("Skill not found");
    return reply.status(204).send();
  });
}
