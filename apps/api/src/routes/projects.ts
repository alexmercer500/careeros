import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import type { Auth } from "../auth";
import { ApiError } from "../errors";
import {
  createProjectRecord,
  deleteProjectRecord,
  listProjectRecords,
  updateProjectRecord,
} from "../services/career-records";
import { resolveContext } from "../services/context";
import { parseUuid } from "./params";

export function registerProjectRoutes(app: FastifyInstance, pool: Pool, auth: Auth): void {
  app.get("/api/v1/projects", async (request, reply) => {
    const context = await resolveContext(pool, auth, request.headers);
    const projects = await listProjectRecords(pool, context);
    return reply.send({ projects });
  });

  app.post("/api/v1/projects", async (request, reply) => {
    const context = await resolveContext(pool, auth, request.headers);
    const project = await createProjectRecord(pool, context, request.body ?? {});
    return reply.status(201).send({ project });
  });

  app.patch("/api/v1/projects/:id", async (request, reply) => {
    const context = await resolveContext(pool, auth, request.headers);
    const { id } = request.params as { id: string };
    const project = await updateProjectRecord(
      pool,
      context,
      parseUuid(id, "Project not found"),
      request.body ?? {},
    );
    if (!project) throw ApiError.notFound("Project not found");
    return reply.send({ project });
  });

  app.delete("/api/v1/projects/:id", async (request, reply) => {
    const context = await resolveContext(pool, auth, request.headers);
    const { id } = request.params as { id: string };
    const deleted = await deleteProjectRecord(pool, context, parseUuid(id, "Project not found"));
    if (!deleted) throw ApiError.notFound("Project not found");
    return reply.status(204).send();
  });
}
