import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHarness, ORIGIN, signIn, type ApiHarness } from "./helpers";

type Json = Record<string, unknown>;

interface Row extends Json {
  id: string;
  verification: string;
  resumeApproved?: boolean;
}

/** One entry per record type: what to create, and an edit that changes a fact. */
const COLLECTIONS = [
  {
    path: "experiences",
    key: "experience",
    create: {
      company: "Acme",
      designation: "Developer",
      startDate: "2022-01-01",
      technologies: ["React"],
      ownershipScope: ["implementation"],
    },
    edit: { designation: "CTO" },
    afterEdit: "needs_evidence",
  },
  {
    path: "projects",
    key: "project",
    create: { name: "Shop", metrics: [{ label: "Users", value: "100" }], startDate: "2022-01-01" },
    edit: { metrics: [{ label: "Users", value: "100000" }] },
    afterEdit: "needs_evidence",
  },
  {
    path: "achievements",
    key: "achievement",
    create: { description: "Cut load time", metricValue: 30.5, evidenceNote: "Report" },
    edit: { metricValue: 95 },
    afterEdit: "needs_evidence",
  },
  {
    path: "skills",
    key: "skill",
    create: { name: "React", yearsExperience: 2.5, verification: "needs_evidence" },
    edit: { yearsExperience: 12 },
    afterEdit: "user_confirmed",
  },
  {
    path: "educations",
    key: "education",
    create: { institution: "University", degree: "BSc", verification: "needs_evidence" },
    edit: { degree: "PhD" },
    afterEdit: "user_confirmed",
  },
  {
    path: "certifications",
    key: "certification",
    create: { name: "Cloud Basics", issuedOn: "2023-01-01", verification: "needs_evidence" },
    edit: { name: "Cloud Professional" },
    afterEdit: "user_confirmed",
  },
] as const;

describe("verification integrity", () => {
  let harness: ApiHarness;
  let cookie: string;

  beforeAll(async () => {
    harness = await createHarness();
    cookie = (await signIn(harness, `verification-${randomUUID()}@example.test`)).cookie;
  });

  afterAll(async () => {
    await harness.close();
  });

  function call(method: "POST" | "PATCH", url: string, payload: Json) {
    return harness.app.inject({
      method,
      url: `/api/v1/${url}`,
      headers: { cookie, origin: ORIGIN, "content-type": "application/json" },
      payload,
    });
  }

  async function ok(method: "POST" | "PATCH", url: string, key: string, payload: Json) {
    const response = await call(method, url, payload);
    expect(response.statusCode, response.body).toBe(method === "POST" ? 201 : 200);
    return (response.json() as Record<string, Row>)[key]!;
  }

  function issueField(body: Json): unknown {
    return (body as { error: { issues: { path: string[] }[] } }).error.issues[0]?.path[0];
  }

  describe.each(COLLECTIONS)("$path", ({ path, key, create, edit, afterEdit }) => {
    async function verifiedRecord() {
      const unique = "name" in create ? { name: `${create.name} ${randomUUID()}` } : {};
      const row = await ok("POST", path, key, { ...create, ...unique });
      await ok("PATCH", `${path}/${row.id}`, key, { verification: "user_confirmed" });
      return ok("PATCH", `${path}/${row.id}`, key, { verification: "verified" });
    }

    it("cannot be created as verified", async () => {
      const response = await call("POST", path, { ...create, verification: "verified" });
      expect(response.statusCode).toBe(400);
      expect(issueField(response.json() as Json)).toBe("verification");
    });

    it("loses its review when a fact changes", async () => {
      const row = await verifiedRecord();
      const edited = await ok("PATCH", `${path}/${row.id}`, key, edit);
      expect(edited).toMatchObject({ ...edit, verification: afterEdit });
    });

    it("keeps its review when the form is saved unchanged", async () => {
      const row = await verifiedRecord();
      const unchanged = Object.fromEntries(
        Object.keys(create)
          .filter((field) => field !== "verification")
          .map((field) => [field, row[field]]),
      );
      const saved = await ok("PATCH", `${path}/${row.id}`, key, unchanged);
      expect(saved.verification).toBe("verified");
    });

    it("cannot be changed and verified in one request", async () => {
      const row = await verifiedRecord();
      const response = await call("PATCH", `${path}/${row.id}`, {
        ...edit,
        verification: "verified",
      });
      expect(response.statusCode).toBe(400);
      expect(issueField(response.json() as Json)).toBe("verification");
    });
  });

  describe("resume approval", () => {
    async function approved() {
      const row = await ok("POST", "achievements", "achievement", {
        description: "Cut load time",
        metricValue: 30,
        evidenceNote: "Report",
      });
      await ok("PATCH", `achievements/${row.id}`, "achievement", { verification: "user_confirmed" });
      return ok("PATCH", `achievements/${row.id}`, "achievement", { resumeApproved: true });
    }

    it("is revoked when the approved claim changes", async () => {
      const row = await approved();
      const edited = await ok("PATCH", `achievements/${row.id}`, "achievement", { metricValue: 95 });
      expect(edited).toMatchObject({
        metricValue: 95,
        verification: "needs_evidence",
        resumeApproved: false,
        approvedBy: null,
        approvedAt: null,
      });
    });

    it("is revoked when the supporting evidence is removed", async () => {
      const row = await approved();
      const edited = await ok("PATCH", `achievements/${row.id}`, "achievement", {
        evidenceNote: null,
      });
      expect(edited).toMatchObject({ verification: "needs_evidence", resumeApproved: false });
    });

    it("cannot be granted in the request that changes the claim", async () => {
      const row = await approved();
      const response = await call("PATCH", `achievements/${row.id}`, {
        metricValue: 95,
        verification: "user_confirmed",
        resumeApproved: true,
      });
      expect(response.statusCode).toBe(400);
      expect(issueField(response.json() as Json)).toBe("resumeApproved");
    });

    it("survives an unchanged save", async () => {
      const row = await approved();
      const saved = await ok("PATCH", `achievements/${row.id}`, "achievement", {
        description: row.description,
        metricValue: row.metricValue,
        evidenceNote: row.evidenceNote,
      });
      expect(saved).toMatchObject({ verification: "user_confirmed", resumeApproved: true });
    });
  });

  describe("deleting a linked record", () => {
    async function list(path: string, id: string) {
      const response = await harness.app.inject({
        method: "GET",
        url: `/api/v1/${path}`,
        headers: { cookie, origin: ORIGIN },
      });
      return (response.json() as Record<string, Row[]>)[path]?.find((row) => row.id === id);
    }

    function remove(url: string) {
      return harness.app.inject({
        method: "DELETE",
        url: `/api/v1/${url}`,
        headers: { cookie, origin: ORIGIN },
      });
    }

    async function approvedAchievement(link: Json) {
      const row = await ok("POST", "achievements", "achievement", {
        description: "Cut load time",
        ...link,
      });
      await ok("PATCH", `achievements/${row.id}`, "achievement", { verification: "user_confirmed" });
      return ok("PATCH", `achievements/${row.id}`, "achievement", { resumeApproved: true });
    }

    it("keeps a job's projects and achievements, unlinked and unreviewed", async () => {
      const job = await ok("POST", "experiences", "experience", COLLECTIONS[0].create);
      const project = await ok("POST", "projects", "project", { name: "Shop", experienceId: job.id });
      await ok("PATCH", `projects/${project.id}`, "project", { verification: "user_confirmed" });
      const linked = await approvedAchievement({ experienceId: job.id });
      const unrelated = await approvedAchievement({});

      const response = await remove(`experiences/${job.id}`);
      expect(response.statusCode, response.body).toBe(204);

      expect(await list("projects", project.id)).toMatchObject({
        experienceId: null,
        verification: "needs_evidence",
      });
      expect(await list("achievements", linked.id)).toMatchObject({
        experienceId: null,
        verification: "needs_evidence",
        resumeApproved: false,
        approvedBy: null,
      });
      expect(await list("achievements", unrelated.id)).toMatchObject({
        verification: "user_confirmed",
        resumeApproved: true,
      });
    });

    it("keeps a project's achievements, and leaves excluded ones excluded", async () => {
      const project = await ok("POST", "projects", "project", { name: "Shop" });
      const linked = await approvedAchievement({ projectId: project.id });
      const excluded = await ok("POST", "achievements", "achievement", {
        description: "Not used",
        projectId: project.id,
        verification: "excluded",
      });

      const response = await remove(`projects/${project.id}`);
      expect(response.statusCode, response.body).toBe(204);

      expect(await list("achievements", linked.id)).toMatchObject({
        projectId: null,
        verification: "needs_evidence",
        resumeApproved: false,
      });
      expect(await list("achievements", excluded.id)).toMatchObject({
        projectId: null,
        verification: "excluded",
      });
    });
  });

  it("highlighting a skill does not affect its review", async () => {
    const row = await ok("POST", "skills", "skill", { name: `Go ${randomUUID()}` });
    await ok("PATCH", `skills/${row.id}`, "skill", { verification: "verified" });
    const saved = await ok("PATCH", `skills/${row.id}`, "skill", { isPriority: true });
    expect(saved.verification).toBe("verified");
  });
});
