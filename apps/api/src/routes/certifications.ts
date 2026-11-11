import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import type { Auth } from "../auth";
import { ApiError } from "../errors";
import {
  createCertificationRecord,
  deleteCertificationRecord,
  listCertificationRecords,
  updateCertificationRecord,
} from "../services/career-details";
import { resolveContext } from "../services/context";
import { parseUuid } from "./params";

export function registerCertificationRoutes(
  app: FastifyInstance,
  pool: Pool,
  auth: Auth,
): void {
  app.get("/api/v1/certifications", async (request, reply) => {
    const context = await resolveContext(pool, auth, request.headers);
    return reply.send({ certifications: await listCertificationRecords(pool, context) });
  });

  app.post("/api/v1/certifications", async (request, reply) => {
    const context = await resolveContext(pool, auth, request.headers);
    const certification = await createCertificationRecord(pool, context, request.body ?? {});
    return reply.status(201).send({ certification });
  });

  app.patch("/api/v1/certifications/:id", async (request, reply) => {
    const context = await resolveContext(pool, auth, request.headers);
    const { id } = request.params as { id: string };
    const certification = await updateCertificationRecord(
      pool,
      context,
      parseUuid(id, "Certification not found"),
      request.body ?? {},
    );
    if (!certification) throw ApiError.notFound("Certification not found");
    return reply.send({ certification });
  });

  app.delete("/api/v1/certifications/:id", async (request, reply) => {
    const context = await resolveContext(pool, auth, request.headers);
    const { id } = request.params as { id: string };
    const deleted = await deleteCertificationRecord(
      pool,
      context,
      parseUuid(id, "Certification not found"),
    );
    if (!deleted) throw ApiError.notFound("Certification not found");
    return reply.status(204).send();
  });
}
