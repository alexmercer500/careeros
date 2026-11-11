import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";

export function registerHealthRoutes(app: FastifyInstance, pool: Pool): void {
  app.get("/api/v1/health", async (_request, reply) => {
    const startedAt = Date.now();
    await pool.query("select 1");
    return reply.send({
      status: "ok",
      database: "reachable",
      latencyMs: Date.now() - startedAt,
    });
  });
}
