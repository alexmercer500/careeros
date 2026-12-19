import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "**/node_modules/**",
      "**/.next/**",
      "**/dist/**",
      "**/coverage/**",
      "**/*.d.ts",
      "supabase/**",
      "**/next-env.d.ts",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" },
      ],
      "@typescript-eslint/consistent-type-imports": [
        "error",
        { prefer: "type-imports", fixStyle: "inline-type-imports" },
      ],
      "no-console": ["warn", { allow: ["warn", "error"] }],
    },
  },
  {
    // Node scripts (not TypeScript): provide the runtime globals they actually use.
    files: ["**/*.{js,mjs,cjs}"],
    languageOptions: {
      globals: {
        process: "readonly",
        console: "readonly",
        URL: "readonly",
        fetch: "readonly",
        Response: "readonly",
        AbortSignal: "readonly",
        setTimeout: "readonly",
        clearTimeout: "readonly",
      },
    },
    rules: {
      "no-console": "off",
    },
  },
  {
    // The web app must never touch the database. All data access goes through
    // the versioned API, which owns authorization and tenant scoping.
    files: ["apps/web/src/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@careeros/database", "@careeros/database/*"],
              message:
                "The web app must not import the database package. Call the Fastify API instead.",
            },
            {
              group: ["pg", "drizzle-orm", "drizzle-orm/*"],
              message: "Database drivers belong in the API process, not the web app.",
            },
            {
              group: ["@careeros/api", "@careeros/api/*"],
              message: "The web app talks to the API over HTTP, never by importing it.",
            },
          ],
        },
      ],
    },
  },
);
