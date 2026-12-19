import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import type { Auth } from "../auth";
import { ApiError } from "../errors";
import type { FetchLike } from "../job-sources/http";
import type { FeedQueue } from "../jobs/feed-queue";
import { resolveContext } from "../services/context";
import {
  followCompany,
  listFeeds,
  lookupFeeds,
  requestFeedSync,
  unfollowCompany,
} from "../services/job-feeds";
import { parseUuid } from "./params";

/** These routes call other companies' servers, so they are limited further. */
const outbound = { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } };
const NOT_FOUND = "Company not found";

export function registerJobFeedRoutes(
  app: FastifyInstance,
  pool: Pool,
  auth: Auth,
  deps: { feedQueue: FeedQueue; fetchImpl: FetchLike },
): void {
  app.get("/api/v1/job-feeds", async (request, reply) => {
    const context = await resolveContext(pool, auth, request.headers);
    return reply.send({ feeds: await listFeeds(pool, context) });
  });

  app.post("/api/v1/job-feeds/lookup", outbound, async (request, reply) => {
    const context = await resolveContext(pool, auth, request.headers);
    const candidates = await lookupFeeds(pool, context, request.body ?? {}, deps.fetchImpl);
    return reply.send({ candidates });
  });

  app.post("/api/v1/job-feeds", outbound, async (request, reply) => {
    const context = await resolveContext(pool, auth, request.headers);
    const feed = await followCompany(pool, context, request.body ?? {}, deps.feedQueue);
    return reply.status(201).send({ feed });
  });

  app.post("/api/v1/job-feeds/:id/sync", outbound, async (request, reply) => {
    const context = await resolveContext(pool, auth, request.headers);
    const { id } = request.params as { id: string };
    const feed = await requestFeedSync(pool, context, parseUuid(id, NOT_FOUND), deps.feedQueue);
    if (!feed) throw ApiError.notFound(NOT_FOUND);
    return reply.status(202).send({ feed });
  });

  app.delete("/api/v1/job-feeds/:id", async (request, reply) => {
    const context = await resolveContext(pool, auth, request.headers);
    const { id } = request.params as { id: string };
    const deleted = await unfollowCompany(pool, context, parseUuid(id, NOT_FOUND), deps.feedQueue);
    if (!deleted) throw ApiError.notFound(NOT_FOUND);
    return reply.status(204).send();
  });
}
