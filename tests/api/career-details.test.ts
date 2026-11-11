import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHarness, ORIGIN, signIn, type ApiHarness } from "./helpers";

function uniqueEmail(label: string): string {
  return `${label}-${randomUUID()}@example.test`;
}

interface Json {
  [key: string]: unknown;
}

describe("career details API", () => {
  let harness: ApiHarness;
  let alice: string;
  let bob: string;

  beforeAll(async () => {
    harness = await createHarness();
    alice = (await signIn(harness, uniqueEmail("details-alice"))).cookie;
    bob = (await signIn(harness, uniqueEmail("details-bob"))).cookie;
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

  it("creates a skill with defaults and returns years as a number", async () => {
    const response = await call(alice, "POST", "/api/v1/skills", {
      name: "TypeScript",
      proficiency: 5,
      yearsExperience: 4.5,
      isPriority: true,
    });

    expect(response.statusCode, response.body).toBe(201);
    const skill = (response.json() as { skill: Record<string, unknown> }).skill;
    expect(skill).toMatchObject({
      name: "TypeScript",
      proficiency: 5,
      yearsExperience: 4.5,
      isPriority: true,
      verification: "user_confirmed",
    });
  });

  it("rejects a duplicate skill name regardless of case", async () => {
    const response = await call(alice, "POST", "/api/v1/skills", { name: "typescript" });

    expect(response.statusCode).toBe(409);
    expect((response.json() as { error: { code: string } }).error.code).toBe("duplicate_record");
  });

  it("rejects an out-of-range proficiency", async () => {
    const response = await call(alice, "POST", "/api/v1/skills", {
      name: "Rust",
      proficiency: 6,
    });

    expect(response.statusCode).toBe(400);
    expect((response.json() as { error: { issues: { path: string[] }[] } }).error.issues[0]?.path[0]).toBe(
      "proficiency",
    );
  });

  it("orders priority skills first", async () => {
    await call(alice, "POST", "/api/v1/skills", { name: "Zebra" });
    await call(alice, "POST", "/api/v1/skills", { name: "Alpha", isPriority: true });

    const list = await call(alice, "GET", "/api/v1/skills");
    const names = (list.json() as { skills: { name: string }[] }).skills.map((row) => row.name);
    expect(names[0]).toBe("Alpha");
    expect(names.indexOf("Zebra")).toBeGreaterThan(names.indexOf("Alpha"));
  });

  it("enforces verification transitions on skills", async () => {
    const created = await call(alice, "POST", "/api/v1/skills", {
      name: "GraphQL",
      verification: "needs_evidence",
    });
    const id = (created.json() as { skill: { id: string } }).skill.id;

    const skipped = await call(alice, "PATCH", `/api/v1/skills/${id}`, {
      verification: "verified",
    });
    expect(skipped.statusCode).toBe(400);

    const confirmed = await call(alice, "PATCH", `/api/v1/skills/${id}`, {
      verification: "user_confirmed",
    });
    expect(confirmed.statusCode).toBe(200);
  });

  it("creates, updates and deletes an education record", async () => {
    const created = await call(alice, "POST", "/api/v1/educations", {
      institution: "State University",
      degree: "B.Tech",
      fieldOfStudy: "Computer Science",
      startDate: "2014-08-01",
      endDate: "2018-06-30",
    });
    expect(created.statusCode, created.body).toBe(201);
    const education = (created.json() as { education: { id: string; verification: string } })
      .education;
    expect(education.verification).toBe("user_confirmed");

    const updated = await call(alice, "PATCH", `/api/v1/educations/${education.id}`, {
      grade: "8.4 CGPA",
    });
    expect(updated.statusCode).toBe(200);
    expect((updated.json() as { education: { grade: string } }).education.grade).toBe("8.4 CGPA");

    const removed = await call(alice, "DELETE", `/api/v1/educations/${education.id}`);
    expect(removed.statusCode, removed.body).toBe(204);
  });

  it("rejects education dates that end before they start", async () => {
    const response = await call(alice, "POST", "/api/v1/educations", {
      institution: "State University",
      startDate: "2018-08-01",
      endDate: "2014-08-01",
    });

    expect(response.statusCode).toBe(400);
    expect((response.json() as { error: { issues: { path: string[] }[] } }).error.issues[0]?.path[0]).toBe(
      "endDate",
    );
  });

  it("creates and deletes a certification", async () => {
    const created = await call(alice, "POST", "/api/v1/certifications", {
      name: "AWS Solutions Architect",
      issuer: "Amazon Web Services",
      issuedOn: "2023-03-01",
      expiresOn: "2026-03-01",
      credentialUrl: "https://example.com/credential",
    });
    expect(created.statusCode, created.body).toBe(201);
    const certification = (created.json() as { certification: { id: string } }).certification;

    const removed = await call(alice, "DELETE", `/api/v1/certifications/${certification.id}`);
    expect(removed.statusCode, removed.body).toBe(204);
  });

  it("rejects a certification that expires before it was issued", async () => {
    const response = await call(alice, "POST", "/api/v1/certifications", {
      name: "Backwards cert",
      issuedOn: "2023-06-01",
      expiresOn: "2022-06-01",
    });

    expect(response.statusCode).toBe(400);
    expect((response.json() as { error: { issues: { path: string[] }[] } }).error.issues[0]?.path[0]).toBe(
      "expiresOn",
    );
  });

  it("keeps records inside their workspace", async () => {
    const created = await call(alice, "POST", "/api/v1/skills", { name: "Docker" });
    const id = (created.json() as { skill: { id: string } }).skill.id;

    for (const path of ["/api/v1/skills", "/api/v1/educations", "/api/v1/certifications"]) {
      const list = await call(bob, "GET", path);
      const key = path.split("/").pop() as string;
      expect((list.json() as Record<string, unknown[]>)[key]).toEqual([]);
    }

    const patch = await call(bob, "PATCH", `/api/v1/skills/${id}`, { isPriority: true });
    expect(patch.statusCode).toBe(404);

    const remove = await call(bob, "DELETE", `/api/v1/skills/${id}`);
    expect(remove.statusCode).toBe(404);
  });
});
