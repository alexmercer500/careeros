import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createHarness,
  ORIGIN,
  signIn,
  type ApiHarness,
} from "./helpers";

function uniqueEmail(label: string): string {
  return `${label}-${randomUUID()}@example.test`;
}

interface Json {
  [key: string]: unknown;
}

describe("career records API", () => {
  let harness: ApiHarness;
  let alice: string;
  let bob: string;

  beforeAll(async () => {
    harness = await createHarness();
    alice = (await signIn(harness, uniqueEmail("career-alice"))).cookie;
    bob = (await signIn(harness, uniqueEmail("career-bob"))).cookie;
  });

  afterAll(async () => {
    await harness.close();
  });

  function call(
    cookie: string,
    method: "GET" | "POST" | "PATCH" | "DELETE",
    url: string,
    payload?: Json,
  ) {
    const headers: Record<string, string> = { cookie, origin: ORIGIN };
    if (payload) headers["content-type"] = "application/json";

    return harness.app.inject({
      method,
      url,
      headers,
      ...(payload ? { payload } : {}),
    });
  }

  async function createExperience(overrides: Json = {}) {
    const response = await call(alice, "POST", "/api/v1/experiences", {
      company: "Acme",
      designation: "Full Stack Developer",
      startDate: "2022-01-01",
      endDate: "2023-06-30",
      responsibilities: ["Built the checkout flow"],
      technologies: ["React", "Node.js"],
      ownershipScope: ["implementation", "technical_decisions"],
      ...overrides,
    });

    expect(response.statusCode).toBe(201);
    const body = response.json() as { experience: { id: string } };
    return body.experience;
  }

  it("creates an experience and lists it with defaults applied", async () => {
    const experience = await createExperience();

    expect(experience).toMatchObject({
      company: "Acme",
      designation: "Full Stack Developer",
      verification: "needs_evidence",
      isCurrent: false,
      employmentType: "full_time",
      workMode: "unspecified",
    });

    const list = await call(alice, "GET", "/api/v1/experiences");
    expect(list.statusCode).toBe(200);
    const body = list.json() as { experiences: { id: string }[] };
    expect(body.experiences.map((row) => row.id)).toContain(experience.id);
  });

  it("orders experiences by start date, most recent first", async () => {
    await createExperience({ company: "Older", startDate: "2018-01-01", endDate: "2019-01-01" });
    await createExperience({ company: "Newer", startDate: "2024-01-01", endDate: null, isCurrent: true });

    const list = await call(alice, "GET", "/api/v1/experiences");
    const companies = (list.json() as { experiences: { company: string }[] }).experiences.map(
      (row) => row.company,
    );

    expect(companies.indexOf("Newer")).toBeLessThan(companies.indexOf("Older"));
  });

  it("rejects a missing company with a field issue", async () => {
    const response = await call(alice, "POST", "/api/v1/experiences", {
      designation: "Engineer",
      startDate: "2022-01-01",
    });

    expect(response.statusCode).toBe(400);
    const body = response.json() as { error: { code: string; issues: { path: string[] }[] } };
    expect(body.error.code).toBe("validation_failed");
    expect(body.error.issues.map((issue) => issue.path[0])).toContain("company");
  });

  it("rejects an impossible calendar date", async () => {
    const response = await call(alice, "POST", "/api/v1/experiences", {
      company: "Acme",
      designation: "Engineer",
      startDate: "2023-02-31",
    });

    expect(response.statusCode).toBe(400);
    expect((response.json() as { error: { issues: { path: string[] }[] } }).error.issues[0]?.path[0]).toBe(
      "startDate",
    );
  });

  it("rejects an end date before the start date", async () => {
    const response = await call(alice, "POST", "/api/v1/experiences", {
      company: "Acme",
      designation: "Engineer",
      startDate: "2023-06-01",
      endDate: "2022-01-01",
    });

    expect(response.statusCode).toBe(400);
    expect((response.json() as { error: { issues: { path: string[] }[] } }).error.issues[0]?.path[0]).toBe(
      "endDate",
    );
  });

  it("rejects a current role that has an end date", async () => {
    const response = await call(alice, "POST", "/api/v1/experiences", {
      company: "Acme",
      designation: "Engineer",
      startDate: "2022-01-01",
      endDate: "2023-01-01",
      isCurrent: true,
    });

    expect(response.statusCode).toBe(400);
  });

  it("updates a record partially and enforces verification transitions", async () => {
    const experience = await createExperience();

    const renamed = await call(alice, "PATCH", `/api/v1/experiences/${experience.id}`, {
      designation: "Senior Full Stack Developer",
    });
    expect(renamed.statusCode).toBe(200);
    expect((renamed.json() as { experience: { designation: string } }).experience.designation).toBe(
      "Senior Full Stack Developer",
    );

    const confirmed = await call(alice, "PATCH", `/api/v1/experiences/${experience.id}`, {
      verification: "user_confirmed",
    });
    expect(confirmed.statusCode).toBe(200);

    const skipped = await call(alice, "PATCH", `/api/v1/experiences/${experience.id}`, {
      verification: "verified",
    });
    expect(skipped.statusCode).toBe(200);
  });

  it("refuses to skip a verification step", async () => {
    const experience = await createExperience();

    const response = await call(alice, "PATCH", `/api/v1/experiences/${experience.id}`, {
      verification: "verified",
    });

    expect(response.statusCode).toBe(400);
    expect(
      (response.json() as { error: { issues: { path: string[]; message: string }[] } }).error.issues[0]
        ?.path[0],
    ).toBe("verification");
  });

  it("does not expose another workspace's records", async () => {
    const experience = await createExperience();

    const list = await call(bob, "GET", "/api/v1/experiences");
    expect((list.json() as { experiences: unknown[] }).experiences).toEqual([]);

    const patch = await call(bob, "PATCH", `/api/v1/experiences/${experience.id}`, {
      designation: "Hijacked",
    });
    expect(patch.statusCode).toBe(404);

    const remove = await call(bob, "DELETE", `/api/v1/experiences/${experience.id}`);
    expect(remove.statusCode).toBe(404);
  });

  it("deletes an experience", async () => {
    const experience = await createExperience();

    const response = await call(alice, "DELETE", `/api/v1/experiences/${experience.id}`);
    expect(response.statusCode, response.body).toBe(204);

    const list = await call(alice, "GET", "/api/v1/experiences");
    const ids = (list.json() as { experiences: { id: string }[] }).experiences.map((row) => row.id);
    expect(ids).not.toContain(experience.id);
  });

  it("creates, updates and deletes a project", async () => {
    const created = await call(alice, "POST", "/api/v1/projects", {
      name: "Marketplace rebuild",
      role: "Lead developer",
      startDate: "2023-01-01",
      endDate: "2023-09-30",
      technologies: ["Next.js", "PostgreSQL"],
      metrics: [{ label: "Load time", value: "-30%" }],
    });
    expect(created.statusCode).toBe(201);
    const project = (created.json() as { project: { id: string; metrics: { label: string }[] } })
      .project;
    expect(project.metrics[0]?.label).toBe("Load time");

    const updated = await call(alice, "PATCH", `/api/v1/projects/${project.id}`, {
      summary: "Rebuilt the storefront",
    });
    expect(updated.statusCode).toBe(200);

    const list = await call(alice, "GET", "/api/v1/projects");
    expect((list.json() as { projects: unknown[] }).projects.length).toBeGreaterThan(0);

    const removed = await call(alice, "DELETE", `/api/v1/projects/${project.id}`);
    expect(removed.statusCode).toBe(204);
  });

  it("rejects a project with inverted dates", async () => {
    const response = await call(alice, "POST", "/api/v1/projects", {
      name: "Bad dates",
      startDate: "2023-06-01",
      endDate: "2023-01-01",
    });

    expect(response.statusCode).toBe(400);
    expect((response.json() as { error: { issues: { path: string[] }[] } }).error.issues[0]?.path[0]).toBe(
      "endDate",
    );
  });

  it("rejects a project linked to an unknown experience", async () => {
    const response = await call(alice, "POST", "/api/v1/projects", {
      name: "Orphan",
      experienceId: randomUUID(),
    });

    expect(response.statusCode).toBe(409);
    expect((response.json() as { error: { code: string } }).error.code).toBe(
      "foreign_key_violation",
    );
  });
});
