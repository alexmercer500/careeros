import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHarness, ORIGIN, signIn, type ApiHarness } from "./helpers";

function uniqueEmail(label: string): string {
  return `${label}-${randomUUID()}@example.test`;
}

interface Json {
  [key: string]: unknown;
}

interface Achievement {
  id: string;
  verification: string;
  resumeApproved: boolean;
  approvedBy: string | null;
  approvedAt: string | null;
  metricValue: number | null;
}

describe("achievements API", () => {
  let harness: ApiHarness;
  let alice: string;
  let bob: string;

  beforeAll(async () => {
    harness = await createHarness();
    alice = (await signIn(harness, uniqueEmail("achievements-alice"))).cookie;
    bob = (await signIn(harness, uniqueEmail("achievements-bob"))).cookie;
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

  async function create(overrides: Json = {}): Promise<Achievement> {
    const response = await call(alice, "POST", "/api/v1/achievements", {
      description: "Reduced checkout latency by 40%",
      ...overrides,
    });
    expect(response.statusCode, response.body).toBe(201);
    return (response.json() as { achievement: Achievement }).achievement;
  }

  async function patch(id: string, payload: Json) {
    return call(alice, "PATCH", `/api/v1/achievements/${id}`, payload);
  }

  it("creates an achievement unverified and unapproved", async () => {
    const achievement = await create({ metricValue: 40, metricUnit: "%" });

    expect(achievement).toMatchObject({
      verification: "needs_evidence",
      resumeApproved: false,
      approvedBy: null,
      approvedAt: null,
      metricValue: 40,
    });
  });

  it("blocks approval until the achievement is verified", async () => {
    const achievement = await create();

    const response = await patch(achievement.id, { resumeApproved: true });

    expect(response.statusCode).toBe(400);
    const body = response.json() as { error: { issues: { path: string[]; message: string }[] } };
    expect(body.error.issues[0]?.path[0]).toBe("resumeApproved");
    expect(body.error.issues[0]?.message).toContain("Verify the achievement");
  });

  it("blocks approval of an excluded achievement", async () => {
    const achievement = await create({ verification: "excluded" });

    const response = await patch(achievement.id, { resumeApproved: true });

    expect(response.statusCode).toBe(400);
  });

  it("approves a confirmed achievement and records who approved it", async () => {
    const achievement = await create();
    await patch(achievement.id, { verification: "user_confirmed" });

    const response = await patch(achievement.id, { resumeApproved: true });

    expect(response.statusCode, response.body).toBe(200);
    const approved = (response.json() as { achievement: Achievement }).achievement;
    expect(approved.resumeApproved).toBe(true);
    expect(approved.approvedBy).toBeTruthy();
    expect(approved.approvedAt).toBeTruthy();
  });

  it("blocks approval of a metric that has no evidence", async () => {
    const achievement = await create({ metricValue: 25, metricUnit: "%" });
    await patch(achievement.id, { verification: "user_confirmed" });

    const blocked = await patch(achievement.id, { resumeApproved: true });
    expect(blocked.statusCode).toBe(400);
    expect(
      (blocked.json() as { error: { issues: { path: string[] }[] } }).error.issues[0]?.path[0],
    ).toBe("evidenceNote");

    const withEvidence = await patch(achievement.id, {
      evidenceNote: "Manager confirmed in review",
    });
    expect(withEvidence.statusCode).toBe(200);

    const approved = await patch(achievement.id, { resumeApproved: true });
    expect(approved.statusCode, approved.body).toBe(200);
  });

  it("clears approval metadata when approval is removed", async () => {
    const achievement = await create();
    await patch(achievement.id, { verification: "user_confirmed" });
    await patch(achievement.id, { resumeApproved: true });

    const response = await patch(achievement.id, { resumeApproved: false });
    const cleared = (response.json() as { achievement: Achievement }).achievement;

    expect(cleared.resumeApproved).toBe(false);
    expect(cleared.approvedBy).toBeNull();
    expect(cleared.approvedAt).toBeNull();
  });

  it("refuses to move an approved achievement back to needs_evidence", async () => {
    const achievement = await create();
    await patch(achievement.id, { verification: "user_confirmed" });
    await patch(achievement.id, { resumeApproved: true });

    const response = await patch(achievement.id, { verification: "needs_evidence" });

    expect(response.statusCode).toBe(400);
    expect(
      (response.json() as { error: { issues: { path: string[] }[] } }).error.issues[0]?.path[0],
    ).toBe("verification");
  });

  it("allows un-verifying in the same request that removes approval", async () => {
    const achievement = await create();
    await patch(achievement.id, { verification: "user_confirmed" });
    await patch(achievement.id, { resumeApproved: true });

    const response = await patch(achievement.id, {
      resumeApproved: false,
      verification: "needs_evidence",
    });

    expect(response.statusCode, response.body).toBe(200);
  });

  it("rejects an invalid evidence URL", async () => {
    const response = await call(alice, "POST", "/api/v1/achievements", {
      description: "Bad evidence",
      evidenceUrl: "not-a-url",
    });

    expect(response.statusCode).toBe(400);
    expect(
      (response.json() as { error: { issues: { path: string[] }[] } }).error.issues[0]?.path[0],
    ).toBe("evidenceUrl");
  });

  it("rejects a link to an experience in another workspace", async () => {
    const response = await call(alice, "POST", "/api/v1/achievements", {
      description: "Orphan",
      experienceId: randomUUID(),
    });

    expect(response.statusCode).toBe(409);
  });

  it("lists approved achievements first", async () => {
    const plain = await create({ description: "Unapproved achievement" });
    const approved = await create({ description: "Approved achievement" });
    await patch(approved.id, { verification: "user_confirmed" });
    await patch(approved.id, { resumeApproved: true });

    const list = await call(alice, "GET", "/api/v1/achievements");
    const rows = (list.json() as { achievements: Achievement[] }).achievements;
    const approvedIndex = rows.findIndex((row) => row.id === approved.id);
    const plainIndex = rows.findIndex((row) => row.id === plain.id);

    expect(approvedIndex).toBeGreaterThanOrEqual(0);
    expect(approvedIndex).toBeLessThan(plainIndex);
  });

  it("keeps achievements inside their workspace", async () => {
    const achievement = await create();

    const list = await call(bob, "GET", "/api/v1/achievements");
    expect((list.json() as { achievements: unknown[] }).achievements).toEqual([]);

    const patchResponse = await call(bob, "PATCH", `/api/v1/achievements/${achievement.id}`, {
      resumeApproved: false,
    });
    expect(patchResponse.statusCode).toBe(404);

    const removed = await call(bob, "DELETE", `/api/v1/achievements/${achievement.id}`);
    expect(removed.statusCode).toBe(404);
  });

  it("deletes an achievement", async () => {
    const achievement = await create();

    const removed = await call(alice, "DELETE", `/api/v1/achievements/${achievement.id}`);
    expect(removed.statusCode, removed.body).toBe(204);

    const list = await call(alice, "GET", "/api/v1/achievements");
    const ids = (list.json() as { achievements: { id: string }[] }).achievements.map(
      (row) => row.id,
    );
    expect(ids).not.toContain(achievement.id);
  });
});
