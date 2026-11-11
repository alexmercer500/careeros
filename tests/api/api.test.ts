import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHarness, getSession, ORIGIN, signIn, type ApiHarness } from "./helpers";
import { ownerPool } from "../database/helpers";

function uniqueEmail(label: string): string {
  return `${label}-${randomUUID()}@example.test`;
}

describe("Fastify API", () => {
  let harness: ApiHarness;

  beforeAll(async () => {
    harness = await createHarness();
  });

  afterAll(async () => {
    await harness.close();
  });

  it("reports health with database connectivity", async () => {
    const response = await harness.app.inject({ method: "GET", url: "/api/v1/health" });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ status: "ok", database: "reachable" });
  });

  it("rejects an unauthenticated session request", async () => {
    const response = await harness.app.inject({ method: "GET", url: "/api/v1/session" });

    expect(response.statusCode).toBe(401);
    const body = response.json() as { error: { code: string }; requestId: string };
    expect(body.error.code).toBe("unauthorized");
    expect(body.requestId).toBeTruthy();
  });

  it("signs in with a magic link, provisions an account, and reports context", async () => {
    const email = uniqueEmail("api-session");
    const { verify, cookie } = await signIn(harness, email);

    expect(verify.statusCode).toBe(302);
    expect(cookie).toMatch(/session_token/);

    const response = await getSession(harness, cookie);
    expect(response.statusCode).toBe(200);

    const body = response.json() as {
      user: { id: string; email: string };
      workspace: { id: string; name: string; role: string };
    };
    expect(body.user.email).toBe(email);
    expect(body.workspace.role).toBe("owner");
    expect(body.workspace.name).toBe("Personal workspace");
  });

  it("provisions exactly one workspace per account, even on repeated sign-in", async () => {
    const email = uniqueEmail("api-once");
    const first = await signIn(harness, email);
    const second = await signIn(harness, email);

    const session = await getSession(harness, second.cookie);
    const workspaceId = (session.json() as { workspace: { id: string } }).workspace.id;

    const pool = ownerPool();
    try {
      const counts = await pool.query<{ workspaces: number; profiles: number }>(
        `select
           (select count(*)::int from public.workspaces w
              join public.workspace_members m on m.workspace_id = w.id
             where m.user_id = $1) as workspaces,
           (select count(*)::int from public.career_profiles p
              join public.users u on u.id = p.user_id
             where u.email = $2) as profiles`,
        [(await getSession(harness, first.cookie)).json().user.id, email],
      );

      expect(counts.rows[0]).toEqual({ workspaces: 1, profiles: 1 });
      expect(workspaceId).toBeTruthy();
    } finally {
      await pool.end();
    }
  });

  it("reads and updates the caller's profile", async () => {
    const email = uniqueEmail("api-profile");
    const { cookie } = await signIn(harness, email);

    const before = await harness.app.inject({
      method: "GET",
      url: "/api/v1/profile",
      headers: { cookie, origin: ORIGIN },
    });
    expect(before.statusCode).toBe(200);
    expect((before.json() as { profile: unknown }).profile).toBeDefined();

    const patch = await harness.app.inject({
      method: "PATCH",
      url: "/api/v1/profile",
      headers: { cookie, origin: ORIGIN, "content-type": "application/json" },
      payload: {
        fullName: "Ratnesh Sahu",
        headline: "Product-Minded Full Stack Engineer",
        totalExperienceMonths: 48,
        linkedinUrl: "https://www.linkedin.com/in/example",
      },
    });

    expect(patch.statusCode).toBe(200);
    const updated = patch.json() as {
      profile: { fullName: string; headline: string; totalExperienceMonths: number };
    };

    // The API boundary is camelCase; database columns stay snake_case.
    expect(updated.profile.fullName).toBe("Ratnesh Sahu");
    expect(updated.profile.totalExperienceMonths).toBe(48);
    expect(updated.profile).not.toHaveProperty("full_name");

    const after = await harness.app.inject({
      method: "GET",
      url: "/api/v1/profile",
      headers: { cookie, origin: ORIGIN },
    });
    expect(after.statusCode).toBe(200);
    expect((after.json() as { profile: { headline: string } }).profile.headline).toBe(
      "Product-Minded Full Stack Engineer",
    );
  });

  it("rejects invalid profile input with field issues", async () => {
    const { cookie } = await signIn(harness, uniqueEmail("api-invalid"));

    const response = await harness.app.inject({
      method: "PATCH",
      url: "/api/v1/profile",
      headers: { cookie, origin: ORIGIN, "content-type": "application/json" },
      payload: { linkedinUrl: "not-a-url" },
    });

    expect(response.statusCode).toBe(400);
    const body = response.json() as {
      error: { code: string; issues: { path: (string | number)[]; message: string }[] };
    };
    expect(body.error.code).toBe("validation_failed");
    expect(body.error.issues?.[0]?.path).toEqual(["linkedinUrl"]);
  });

  it("ignores an attempt to address another workspace", async () => {
    const { cookie } = await signIn(harness, uniqueEmail("api-tenant"));

    const response = await harness.app.inject({
      method: "PATCH",
      url: "/api/v1/profile",
      headers: { cookie, origin: ORIGIN, "content-type": "application/json" },
      payload: { fullName: "Someone", workspaceId: randomUUID() },
    });

    // The strict schema rejects unknown keys, so a workspace id can never be smuggled in.
    expect(response.statusCode).toBe(400);
    expect((response.json() as { error: { code: string } }).error.code).toBe("validation_failed");
  });

  it("logs out and invalidates the session", async () => {
    const { cookie } = await signIn(harness, uniqueEmail("api-logout"));

    expect((await getSession(harness, cookie)).statusCode).toBe(200);

    const signOut = await harness.app.inject({
      method: "POST",
      url: "/api/auth/sign-out",
      headers: { cookie, origin: ORIGIN, "content-type": "application/json" },
      payload: {},
    });
    expect([200, 204]).toContain(signOut.statusCode);

    expect((await getSession(harness, cookie)).statusCode).toBe(401);
  });

  it("returns a structured 404 for unknown routes", async () => {
    const response = await harness.app.inject({ method: "GET", url: "/api/v1/does-not-exist" });

    expect(response.statusCode).toBe(404);
    const body = response.json() as { error: { code: string }; requestId: string };
    expect(body.error.code).toBe("not_found");
    expect(body.requestId).toBeTruthy();
  });
});
