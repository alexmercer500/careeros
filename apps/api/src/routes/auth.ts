import type { FastifyInstance } from "fastify";
import { fromNodeHeaders } from "better-auth/node";
import type { Auth } from "../auth";

/**
 * Mounts Better Auth as a catch-all. The Fetch handler is the source of truth;
 * this adapter only translates between Fastify and Fetch primitives.
 */
export function registerAuthRoutes(app: FastifyInstance, auth: Auth): void {
  app.route({
    method: ["GET", "POST"],
    url: "/api/auth/*",
    config: {
      rateLimit: { max: 40, timeWindow: "1 minute" },
    },
    async handler(request, reply) {
      const url = new URL(request.url, `http://${request.headers.host ?? "localhost"}`);
      const headers = fromNodeHeaders(request.headers);

      const init: RequestInit = { method: request.method, headers };
      if (request.body !== undefined && request.method !== "GET" && request.method !== "HEAD") {
        init.body = JSON.stringify(request.body);
      }

      const authResponse = await auth.handler(new Request(url.toString(), init));

      reply.status(authResponse.status);
      authResponse.headers.forEach((value, key) => {
        if (key.toLowerCase() === "set-cookie") return;
        reply.header(key, value);
      });

      // Multiple cookies must be forwarded as an array, otherwise they collapse.
      const setCookies = authResponse.headers.getSetCookie?.() ?? [];
      if (setCookies.length > 0) {
        reply.header("set-cookie", setCookies);
      }

      const text = await authResponse.text();
      return reply.send(text.length > 0 ? text : null);
    },
  });
}
