import { betterAuth } from "better-auth";
import { magicLink } from "better-auth/plugins";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import type { Pool } from "pg";
import type { Database } from "@careeros/database/drizzle";
import { authSchemaObject } from "@careeros/database/schema";
import type { AppConfig } from "./config/env";
import type { FileMailbox } from "./email/mailbox";
import { ensureProvisioned } from "./services/provisioning";

export interface CreateAuthOptions {
  db: Database;
  pool: Pool;
  mailbox: FileMailbox;
  config: AppConfig;
}

/**
 * Passwordless Better Auth on the `auth` schema with UUID identifiers.
 * Provisioning runs in a database hook (and again as a repair path in the
 * session resolver, because the hook is not transactional with user creation).
 */
export function createAuth(options: CreateAuthOptions) {
  return betterAuth({
    database: drizzleAdapter(options.db, {
      provider: "pg",
      schema: authSchemaObject,
      schemaName: "auth",
    }),
    secret: options.config.authSecret,
    baseURL: options.config.authBaseUrl,
    basePath: "/api/auth",
    trustedOrigins: [options.config.clientOrigin, options.config.authBaseUrl],
    advanced: {
      database: {
        generateId: "uuid",
      },
    },
    plugins: [
      magicLink({
        expiresIn: 300,
        sendMagicLink: async ({ email, url }) => {
          await options.mailbox.deliver({ email, url });
        },
      }),
    ],
    databaseHooks: {
      user: {
        create: {
          after: async (user) => {
            await ensureProvisioned(options.pool, {
              id: user.id,
              email: user.email,
              name: user.name,
            });
          },
        },
      },
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;
