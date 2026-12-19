import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildApp, type AppDependencies, type AppHandle } from "../../apps/api/src/app";
import type { AppConfig } from "../../apps/api/src/config/env";
import { loadEnv, TEST_DB } from "../database/helpers";

export const ORIGIN = "http://localhost:3001";

export interface ApiHarness extends AppHandle {
  close(): Promise<void>;
}

export async function createHarness(
  overrides: Partial<AppConfig> = {},
  dependencies: AppDependencies = {},
): Promise<ApiHarness> {
  const env = loadEnv();
  const mailDir = await mkdtemp(join(tmpdir(), "careeros-api-mail-"));

  const config: AppConfig = {
    nodeEnv: "test",
    apiPort: 0,
    clientOrigin: ORIGIN,
    authBaseUrl: "http://localhost:4000",
    authSecret: env.authSecret,
    databaseUrl: `postgresql://careeros_app:${encodeURIComponent(env.appPassword)}@127.0.0.1:${env.port}/${TEST_DB}`,
    jobsDatabaseUrl: "",
    runJobs: false,
    jobsSchema: "pgboss",
    mailDir,
    logLevel: "silent",
    ...overrides,
  };

  const handle = await buildApp(config, dependencies);
  return {
    ...handle,
    async close() {
      await handle.app.close();
    },
  };
}

export function cookieHeader(headers: Record<string, unknown>): string {
  const raw = headers["set-cookie"];
  const list = Array.isArray(raw) ? raw : raw ? [String(raw)] : [];
  return list
    .map((cookie) => cookie.split(";")[0])
    .filter(Boolean)
    .join("; ");
}

export async function requestMagicLink(harness: ApiHarness, email: string) {
  harness.mailbox.clear();
  const response = await harness.app.inject({
    method: "POST",
    url: "/api/auth/sign-in/magic-link",
    headers: { "content-type": "application/json", origin: ORIGIN },
    payload: { email, callbackURL: "/" },
  });
  return { response, message: harness.mailbox.last(email) };
}

export function pathOf(url: string): string {
  const parsed = new URL(url);
  return `${parsed.pathname}${parsed.search}`;
}

export async function signIn(harness: ApiHarness, email: string) {
  const { response: start, message } = await requestMagicLink(harness, email);
  if (!message) throw new Error(`no magic link captured for ${email}`);

  const verify = await harness.app.inject({
    method: "GET",
    url: pathOf(message.url),
    headers: { origin: ORIGIN },
  });

  return { start, verify, cookie: cookieHeader(verify.headers as Record<string, unknown>) };
}

export async function getSession(harness: ApiHarness, cookie: string) {
  return harness.app.inject({
    method: "GET",
    url: "/api/v1/session",
    headers: { cookie, origin: ORIGIN },
  });
}
