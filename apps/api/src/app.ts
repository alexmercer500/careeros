import { randomUUID } from "node:crypto";
import Fastify, { type FastifyInstance } from "fastify";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import { Pool } from "pg";
import { createDb } from "@careeros/database/drizzle";
import { createAuth } from "./auth";
import type { AppConfig } from "./config/env";
import { FileMailbox } from "./email/mailbox";
import { ApiError } from "./errors";
import { registerAchievementRoutes } from "./routes/achievements";
import { registerAuthRoutes } from "./routes/auth";
import { registerCertificationRoutes } from "./routes/certifications";
import { registerEducationRoutes } from "./routes/educations";
import { registerExperienceRoutes } from "./routes/experiences";
import { registerHealthRoutes } from "./routes/health";
import { registerJobFeedRoutes } from "./routes/job-feeds";
import { registerJobRoutes } from "./routes/jobs";
import { registerProfileRoutes } from "./routes/profile";
import { registerProjectRoutes } from "./routes/projects";
import { registerSessionRoutes } from "./routes/session";
import { registerSkillRoutes } from "./routes/skills";
import type { FetchLike } from "./job-sources/http";
import { inlineFeedQueue, type FeedQueue } from "./jobs/feed-queue";

export interface AppHandle {
  app: FastifyInstance;
  mailbox: FileMailbox;
  pool: Pool;
}

export interface AppDependencies {
  /** Defaults to running each check inside the request, without a queue. */
  feedQueue?: FeedQueue;
  /** Reaches the public job boards; replaced in tests. */
  fetchImpl?: FetchLike;
}

/**
 * Builds the API in isolation from process concerns, so tests can `inject`
 * requests and point at a disposable database.
 */
export async function buildApp(
  config: AppConfig,
  dependencies: AppDependencies = {},
): Promise<AppHandle> {
  const isTest = config.nodeEnv === "test";

  const app = Fastify({
    logger: isTest
      ? false
      : {
          level: config.logLevel,
          redact: {
            paths: [
              "req.headers.cookie",
              "req.headers.authorization",
              "res.headers.set-cookie",
              "*.token",
              "*.password",
            ],
            censor: "[redacted]",
          },
        },
    genReqId: () => randomUUID(),
  });

  const pool = new Pool({ connectionString: config.databaseUrl, max: 10 });
  const db = createDb(pool);
  const mailbox = new FileMailbox(config.mailDir);
  const auth = createAuth({ db, pool, mailbox, config });
  const fetchImpl = dependencies.fetchImpl ?? fetch;
  const feedQueue = dependencies.feedQueue ?? inlineFeedQueue(pool, fetchImpl);

  app.addHook("onClose", async () => {
    await pool.end();
  });

  await app.register(helmet, { contentSecurityPolicy: false });
  await app.register(rateLimit, {
    global: true,
    max: 300,
    timeWindow: "1 minute",
  });

  registerAuthRoutes(app, auth);
  registerHealthRoutes(app, pool);
  registerSessionRoutes(app, pool, auth);
  registerProfileRoutes(app, pool, auth);
  registerExperienceRoutes(app, pool, auth);
  registerProjectRoutes(app, pool, auth);
  registerSkillRoutes(app, pool, auth);
  registerEducationRoutes(app, pool, auth);
  registerCertificationRoutes(app, pool, auth);
  registerAchievementRoutes(app, pool, auth);
  registerJobFeedRoutes(app, pool, auth, { feedQueue, fetchImpl });
  registerJobRoutes(app, pool, auth);

  app.setNotFoundHandler(async (request, reply) => {
    return reply.status(404).send({
      error: { code: "not_found", message: "Route not found" },
      requestId: request.id,
    });
  });

  app.setErrorHandler(async (error, request, reply) => {
    if (error instanceof ApiError) {
      return reply.status(error.statusCode).send({
        error: {
          code: error.code,
          message: error.message,
          ...(error.issues ? { issues: error.issues } : {}),
        },
        requestId: request.id,
      });
    }

    const fastifyError = error as { statusCode?: number; validation?: unknown; message?: string };

    if (fastifyError.statusCode === 429) {
      return reply.status(429).send({
        error: { code: "rate_limited", message: "Too many requests" },
        requestId: request.id,
      });
    }

    if (fastifyError.validation) {
      return reply.status(400).send({
        error: { code: "invalid_request", message: fastifyError.message ?? "Invalid request" },
        requestId: request.id,
      });
    }

    request.log.error({ err: error }, "unhandled API error");
    return reply.status(500).send({
      error: {
        code: "internal_error",
        message:
          config.nodeEnv === "production"
            ? "Unexpected server error"
            : ((error as Error)?.message ?? "Unexpected server error"),
      },
      requestId: request.id,
    });
  });

  return { app, mailbox, pool };
}
