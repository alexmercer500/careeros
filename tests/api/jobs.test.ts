import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { appPool, ownerPool, resetData } from "../database/helpers";
import { createHarness, ORIGIN, signIn, type ApiHarness } from "./helpers";
import { FakeBoards } from "./job-fixtures";

interface Job {
  id: string;
  title: string;
  status: string;
  closedAt: string | null;
  feedId: string | null;
  source: string;
  addedByYou: boolean;
  skills: { matched: string[]; missing: string[] };
}

describe("job inbox", () => {
  const owner = ownerPool();
  const boards = new FakeBoards();
  let api: ApiHarness;
  let alice = "";
  let bob = "";

  const call = async (
    cookie: string,
    method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
    path: string,
    payload?: object,
  ) => {
    const response = await api.app.inject({
      method,
      url: `/api/v1${path}`,
      headers: { cookie, origin: ORIGIN },
      ...(payload ? { payload } : {}),
    });
    return { status: response.statusCode, body: response.body ? response.json() : null };
  };
  const inbox = async (query = "", cookie = alice) =>
    (await call(cookie, "GET", `/jobs?view=all${query}`)).body as {
      jobs: Job[];
      total: number;
      pages: number;
      counts: Record<string, number>;
    };
  const titles = async (query = "") => (await inbox(query)).jobs.map((job) => job.title).sort();
  const follow = async (boardToken: string, companyName = "Acme", cookie = alice) => {
    const result = await call(cookie, "POST", "/job-feeds", {
      provider: "lever",
      boardToken,
      companyName,
    });
    expect(result.status).toBe(201);
    return result.body.feed as { id: string; openJobs: number; lastError: string | null };
  };
  const sync = (feedId: string) => call(alice, "POST", `/job-feeds/${feedId}/sync`);

  beforeAll(async () => {
    await resetData(owner);
    api = await createHarness({}, { fetchImpl: boards.fetch });
    // Sign-in is rate limited, so one session serves every test.
    alice = (await signIn(api, "alice@example.test")).cookie;
    bob = (await signIn(api, "bob@example.test")).cookie;
  });

  beforeEach(async () => {
    await owner.query("truncate jobs, job_feeds, job_preferences, skills cascade");
    await owner.query("update career_profiles set total_experience_months = null");
    boards.down = false;
    boards.boards = {
      acme: [
        { id: "a1", title: "Frontend Engineer", description: "React and Go. 3+ years experience." },
        { id: "a2", title: "Account Executive", location: "London" },
      ],
    };
  });

  afterAll(async () => {
    await api.close();
    await owner.end();
  });

  it("requires a session", async () => {
    for (const path of ["/jobs", "/job-feeds", "/job-preferences"]) {
      expect((await call("", "GET", path)).status).toBe(401);
    }
  });

  it("finds a company by name or link and marks the ones already followed", async () => {
    const byName = await call(alice, "POST", "/job-feeds/lookup", { query: "Acme" });
    expect(byName.body.candidates).toEqual([
      expect.objectContaining({
        provider: "lever",
        boardToken: "acme",
        jobCount: 2,
        followed: false,
        sampleTitles: ["Frontend Engineer", "Account Executive"],
      }),
    ]);

    await follow("acme");
    const byLink = await call(alice, "POST", "/job-feeds/lookup", {
      query: "https://jobs.lever.co/acme/a1",
    });
    expect(byLink.body.candidates[0].followed).toBe(true);

    const unknown = await call(alice, "POST", "/job-feeds/lookup", { query: "nobody" });
    expect(unknown.body.candidates).toEqual([]);
    boards.down = true;
    expect((await call(alice, "POST", "/job-feeds/lookup", { query: "Acme" })).status).toBe(502);
  });

  it("collects a followed company's jobs once, however often it is checked", async () => {
    const feed = await follow("acme");
    expect(feed).toMatchObject({ openJobs: 2, lastError: null, checking: false });
    await sync(feed.id);
    const { jobs } = await inbox();
    expect(jobs).toHaveLength(2);
    expect(jobs.find((job) => job.title === "Frontend Engineer")).toMatchObject({
      source: "lever",
      experienceMinYears: 3,
      addedByYou: false,
      skillTags: ["React", "Go"],
    });

    const again = await call(alice, "POST", "/job-feeds", {
      provider: "lever",
      boardToken: "ACME",
      companyName: "Acme",
    });
    expect([again.status, again.body.error.code]).toEqual([409, "already_following"]);
  });

  it("closes jobs the company removed, reopens them, and keeps the user's decision", async () => {
    const feed = await follow("acme");
    const job = (await inbox()).jobs.find((row) => row.title === "Frontend Engineer")!;
    await call(alice, "PATCH", `/jobs/${job.id}`, { status: "shortlisted" });

    const all = boards.boards.acme!;
    boards.boards.acme = [];
    await sync(feed.id);
    expect((await inbox()).total).toBe(0);
    expect((await inbox("&status=shortlisted")).jobs[0]?.closedAt).not.toBeNull();

    boards.boards.acme = all.map((row) => ({ ...row, title: row.title.replace("Frontend", "Senior Frontend") }));
    await sync(feed.id);
    expect((await inbox("&status=shortlisted")).jobs[0]).toMatchObject({
      id: job.id,
      title: "Senior Frontend Engineer",
      status: "shortlisted",
      closedAt: null,
    });
  });

  it("keeps every job when a check fails, and says so", async () => {
    const feed = await follow("acme");
    boards.down = true;
    const result = await sync(feed.id);
    expect(result.body.feed.lastError).toMatch(/could not be reached/);
    expect((await inbox()).total).toBe(2);

    boards.down = false;
    boards.boards = {};
    expect((await sync(feed.id)).body.feed.lastError).toMatch(/no longer exists/);
    expect((await inbox()).total).toBe(2);
  });

  it("filters by role, place, work mode and experience from the profile", async () => {
    boards.boards.acme = [
      { id: "1", title: "Frontend Developer", description: "2+ years experience" },
      { id: "2", title: "Frontend Developer, Staff", description: "9+ years of experience" },
      { id: "3", title: "Frontend Developer, Berlin", location: "Berlin" },
      { id: "4", title: "Frontend Developer, Office", mode: "onsite" },
      { id: "5", title: "Recruiter" },
    ];
    await follow("acme");
    await call(alice, "PATCH", "/profile", { totalExperienceMonths: 48 });
    const saved = await call(alice, "PUT", "/job-preferences", {
      targetTitles: ["Front-end Engineer", "front-end engineer"],
      locations: ["Bangalore"],
      workModes: ["hybrid", "remote"],
    });
    expect(saved.body.preferences).toEqual({
      targetTitles: ["front-end engineer"],
      locations: ["Bangalore"],
      workModes: ["hybrid", "remote"],
      experienceYears: 4,
    });

    const matches = (await call(alice, "GET", "/jobs")).body;
    expect(matches.jobs.map((job: Job) => job.title)).toEqual(["Frontend Developer"]);
    expect(matches.counts).toEqual({ matches: 1, new: 5, shortlisted: 0, archived: 0 });
    expect(await titles("&q=berlin")).toEqual(["Frontend Developer, Berlin"]);
  });

  it("shows which listed skills the profile has, ignoring excluded ones", async () => {
    await call(alice, "POST", "/skills", { name: "ReactJS" });
    const go = await call(alice, "POST", "/skills", { name: "Golang" });
    await call(alice, "PATCH", `/skills/${go.body.skill.id}`, { verification: "excluded" });
    await follow("acme");

    const { jobs } = await inbox("&sort=skills");
    expect(jobs.map((job) => [job.title, job.skills])).toEqual([
      ["Account Executive", { matched: ["React"], missing: [] }],
      ["Frontend Engineer", { matched: ["React"], missing: ["Go"] }],
    ]);
  });

  it("saves a pasted job and recognises repeats", async () => {
    const pasted = {
      title: "Product Engineer",
      company: "Globex Pvt Ltd",
      description: "TypeScript. Minimum 2 years.",
      sourceUrl: "https://www.linkedin.com/jobs/view/42?trk=mail",
      locationText: "Pune",
    };
    const first = await call(alice, "POST", "/jobs", pasted);
    expect(first.status).toBe(201);
    expect(first.body.job).toMatchObject({
      source: "linkedin",
      sourceUrl: "https://www.linkedin.com/jobs/view/42",
      addedByYou: true,
      experienceMinYears: 2,
    });

    const sameLink = await call(alice, "POST", "/jobs", { ...pasted, title: "Other" });
    expect([sameLink.status, sameLink.body.duplicate, sameLink.body.exact]).toEqual([200, true, true]);

    const similar = { ...pasted, company: "GLOBEX", sourceUrl: "" };
    const repeat = await call(alice, "POST", "/jobs", similar);
    expect(repeat.body).toMatchObject({ duplicate: true, exact: false, job: { id: first.body.job.id } });
    expect((await call(alice, "POST", "/jobs", { ...similar, allowDuplicate: true })).status).toBe(201);
    expect((await call(alice, "POST", "/jobs", { ...similar, locationText: "Mumbai" })).status).toBe(201);
    expect((await call(alice, "POST", "/jobs", { ...pasted, sourceUrl: "javascript:x" })).status).toBe(400);
  });

  it("links a pasted job to the same posting in a feed instead of adding it twice", async () => {
    const pasted = await call(alice, "POST", "/jobs", {
      title: "Frontend Engineer",
      company: "Acme",
      description: "Copied",
      sourceUrl: "https://jobs.lever.co/acme/a1/apply",
    });
    await follow("acme");
    const { jobs } = await inbox();
    expect(jobs).toHaveLength(2);
    expect(jobs.find((job) => job.title === "Frontend Engineer")).toMatchObject({
      id: pasted.body.job.id,
      addedByYou: true,
    });
  });

  it("hides a feed posting that repeats a job saved from another site", async () => {
    await call(alice, "POST", "/jobs", {
      title: "Frontend Engineer",
      company: "Acme",
      description: "From Naukri",
      sourceUrl: "https://www.naukri.com/job-listings-1",
      locationText: "Bangalore",
    });
    boards.boards.acme!.push({ id: "a3", title: "Frontend Engineer" });
    await follow("acme");

    const { jobs } = await inbox();
    // Two openings share the title: only one can be the job already saved.
    expect(jobs.filter((job) => job.title === "Frontend Engineer").map((job) => job.source).sort()).toEqual(
      ["lever", "naukri"],
    );
    const original = jobs.find((job) => job.source === "naukri")!;
    const detail = await call(alice, "GET", `/jobs/${original.id}`);
    expect(detail.body.job.copies).toEqual([expect.objectContaining({ source: "lever" })]);
  });

  it("unfollows a company but keeps what the user decided on", async () => {
    boards.boards.acme!.push({ id: "a3", title: "Designer" }, { id: "a4", title: "Analyst" });
    const feed = await follow("acme");
    const byTitle = new Map((await inbox()).jobs.map((job) => [job.title, job.id]));
    await call(alice, "PATCH", `/jobs/${byTitle.get("Designer")}`, { status: "shortlisted" });
    await call(alice, "PATCH", `/jobs/${byTitle.get("Analyst")}`, { status: "archived" });
    const applied = byTitle.get("Frontend Engineer")!;
    await owner.query(
      `insert into applications (workspace_id, career_profile_id, job_id)
       select j.workspace_id, p.id, j.id from jobs j
       join career_profiles p on p.workspace_id = j.workspace_id where j.id = $1`,
      [applied],
    );

    expect((await call(alice, "DELETE", `/job-feeds/${feed.id}`)).status).toBe(204);
    expect(await titles()).toEqual(["Frontend Engineer"]);
    expect(await titles("&status=shortlisted")).toEqual(["Designer"]);
    expect(await titles("&status=archived")).toEqual(["Analyst"]);
    expect((await call(alice, "DELETE", `/jobs/${applied}`)).body.error.code).toBe("job_has_application");

    // Following again picks the kept jobs back up rather than copying them.
    await follow("acme");
    expect(await titles("&status=shortlisted")).toEqual(["Designer"]);
    expect(await titles()).toEqual(["Account Executive", "Frontend Engineer"]);
  });

  it("deletes a pasted job but not one that a feed would bring back", async () => {
    const pasted = await call(alice, "POST", "/jobs", { title: "X", company: "Y", description: "Z" });
    expect((await call(alice, "DELETE", `/jobs/${pasted.body.job.id}`)).status).toBe(204);

    await follow("acme");
    const [job] = (await inbox()).jobs;
    const refused = await call(alice, "DELETE", `/jobs/${job!.id}`);
    expect([refused.status, refused.body.error.code]).toEqual([409, "job_from_feed"]);
  });

  it("keeps each user's companies, jobs and preferences private", async () => {
    const feed = await follow("acme");
    const [job] = (await inbox()).jobs;
    await call(alice, "PUT", "/job-preferences", { targetTitles: ["A"], locations: [], workModes: [] });

    expect((await inbox("", bob)).total).toBe(0);
    expect((await call(bob, "GET", "/job-feeds")).body.feeds).toEqual([]);
    expect((await call(bob, "GET", "/job-preferences")).body.preferences.targetTitles).toEqual([]);
    for (const [method, path, body] of [
      ["GET", `/jobs/${job!.id}`, undefined],
      ["PATCH", `/jobs/${job!.id}`, { status: "archived" }],
      ["DELETE", `/jobs/${job!.id}`, undefined],
      ["POST", `/job-feeds/${feed.id}/sync`, undefined],
      ["DELETE", `/job-feeds/${feed.id}`, undefined],
    ] as const) {
      expect((await call(bob, method, path, body)).status, `${method} ${path}`).toBe(404);
    }
    // Both can follow the same company independently.
    await follow("acme", "Acme", bob);
    expect((await inbox("", bob)).total).toBe(2);
    expect((await inbox()).total).toBe(2);
  });

  it("enforces isolation in the database, not only in the API", async () => {
    await follow("acme");
    const app = appPool();
    const client = await app.connect();
    try {
      await client.query("begin");
      await client.query("set local role careeros_authenticated");
      const { rows } = await owner.query("select user_id from workspace_members");
      const feedOwner = await owner.query("select created_by from job_feeds");
      const stranger = rows.find((row) => row.user_id !== feedOwner.rows[0].created_by);
      await client.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub: stranger.user_id, role: "authenticated" }),
      ]);
      expect((await client.query("select 1 from job_feeds")).rowCount).toBe(0);
    } finally {
      await client.query("rollback");
      client.release();
      await app.end();
    }
  });

  it("stays quick right after a large company is added", async () => {
    boards.boards.acme = Array.from({ length: 800 }, (_, i) => ({ id: `n${i}`, title: `Role ${i}` }));
    await follow("acme");
    const started = Date.now();
    expect((await inbox()).total).toBe(800);
    expect((await call(alice, "GET", "/job-feeds")).body.feeds[0].openJobs).toBe(800);
    // Joining jobs to themselves under row-level security took over 20 seconds here.
    expect(Date.now() - started).toBeLessThan(3_000);
  });

  it("pages long lists and rejects a bad query", async () => {
    boards.boards.acme = Array.from({ length: 60 }, (_, i) => ({ id: `n${i}`, title: `Role ${i}` }));
    await follow("acme");
    const last = await inbox("&page=99");
    expect([last.total, last.pages, last.jobs.length]).toEqual([60, 3, 10]);
    expect((await call(alice, "GET", "/jobs?status=closed")).status).toBe(400);
    expect((await call(alice, "GET", "/jobs?feed=abc")).status).toBe(400);
  });
});
