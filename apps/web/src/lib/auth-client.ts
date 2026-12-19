"use client";

import { createAuthClient } from "better-auth/react";
import { magicLinkClient } from "better-auth/client/plugins";

/**
 * Browser auth client. Requests go to the same origin and are rewritten to the
 * API, so the session cookie is first-party and no CORS applies.
 */
export const authClient = createAuthClient({
  baseURL: typeof window === "undefined" ? "http://localhost:3001" : window.location.origin,
  plugins: [magicLinkClient()],
});
