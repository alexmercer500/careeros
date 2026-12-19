import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import type { Auth } from "../auth";
import { ApiError } from "../errors";
import { resolveContext } from "../services/context";
import {
  addJob,
  listInbox,
  readJob,
  readPreferences,
  removeJob,
  setJobStatus,
  writePreferences,
} from "../services/jobs";
import { parseUuid } from "./params";

const NOT_FOUND = "Job not found";

export function registerJobRoutes(app: FastifyInstance, pool: Pool, auth: Auth): void {
  app.get("/api/v1/job-preferences", async (request, reply) => {
    const context = await resolveContext(pool, auth, request.headers);
    return reply.send({ preferences: await readPreferences(pool, context) });
  });

  app.put("/api/v1/job-preferences", async (request, reply) => {
    const context = await resolveContext(pool, auth, request.headers);
    return reply.send({ preferences: await writePreferences(pool, context, request.body ?? {}) });
  });

  app.get("/api/v1/jobs", async (request, reply) => {
    const context = await resolveContext(pool, auth, request.headers);
    return reply.send(await listInbox(pool, context, request.query));
  });

  app.post("/api/v1/jobs", async (request, reply) => {
    const context = await resolveContext(pool, auth, request.headers);
    const result = await addJob(pool, context, request.body ?? {});
    return reply.status(result.duplicate ? 200 : 201).send(result);
  });

  app.get("/api/v1/jobs/:id", async (request, reply) => {
    const context = await resolveContext(pool, auth, request.headers);
    const { id } = request.params as { id: string };
    const job = await readJob(pool, context, parseUuid(id, NOT_FOUND));
    if (!job) throw ApiError.notFound(NOT_FOUND);
    return reply.send({ job });
  });

  app.patch("/api/v1/jobs/:id", async (request, reply) => {
    const context = await resolveContext(pool, auth, request.headers);
    const { id } = request.params as { id: string };
    const job = await setJobStatus(pool, context, parseUuid(id, NOT_FOUND), request.body ?? {});
    if (!job) throw ApiError.notFound(NOT_FOUND);
    return reply.send({ job });
  });

  app.delete("/api/v1/jobs/:id", async (request, reply) => {
    const context = await resolveContext(pool, auth, request.headers);
    const { id } = request.params as { id: string };
    const deleted = await removeJob(pool, context, parseUuid(id, NOT_FOUND));
    if (!deleted) throw ApiError.notFound(NOT_FOUND);
    return reply.status(204).send();
  });
}
