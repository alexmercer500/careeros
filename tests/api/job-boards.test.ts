import { describe, expect, it } from "vitest";
import { fetchBoard, previewBoard } from "../../apps/api/src/job-sources/boards";
import { FeedError } from "../../apps/api/src/job-sources/http";
import { json, routes } from "./job-fixtures";

/** The connectors, against recorded response shapes. No database or network. */
describe("job boards", () => {
  it("reads Greenhouse, whose HTML arrives escaped", async () => {
    const board = await fetchBoard(
      { provider: "greenhouse", boardToken: "acme" },
      {
        fetchImpl: routes({
          "boards-api.greenhouse.io/v1/boards/acme/jobs": json({
            jobs: [
              {
                id: 7,
                title: "Frontend Engineer ",
                company_name: "Acme",
                absolute_url: "https://acme.example/jobs?gh_jid=7&utm_source=x",
                location: { name: "Bengaluru" },
                content: "&lt;p&gt;Use React &amp;amp; CSS&lt;/p&gt;&lt;ul&gt;&lt;li&gt;3+ years experience&lt;/li&gt;&lt;/ul&gt;",
                first_published: "2026-11-18T04:13:12-05:00",
              },
              { id: 8, title: null },
            ],
          }),
        }),
      },
    );
    expect(board.companyName).toBe("Acme");
    expect(board.postings).toEqual([
      {
        externalId: "7",
        title: "Frontend Engineer",
        url: "https://acme.example/jobs?gh_jid=7",
        locationText: "Bengaluru",
        workMode: "unspecified",
        employmentType: "unspecified",
        postedAt: new Date("2026-11-18T09:13:12Z"),
        description: "Use React & CSS\n• 3+ years experience",
      },
    ]);
    // The unreadable posting is still listed, so a stored copy is not closed.
    expect([...board.listedIds]).toEqual(["7", "8"]);
  });

  it("reads Lever and Ashby", async () => {
    const fetchImpl = routes({
      "api.lever.co/v0/postings/acme": json([
        {
          id: "lv-1",
          text: "Backend Engineer",
          categories: { commitment: "Full Time Employee", location: "Pune", allLocations: ["Pune"] },
          country: "IN",
          workplaceType: "onsite",
          createdAt: 1757916149833,
          descriptionPlain: "About the team",
          lists: [{ text: "You need", content: "<li>Node.js</li>" }],
          hostedUrl: "https://jobs.lever.co/acme/lv-1",
        },
      ]),
      "api.ashbyhq.com/posting-api/job-board/acme": json({
        jobs: [
          {
            id: "as-1",
            title: "Product Engineer",
            employmentType: "FullTime",
            location: "Remote",
            isRemote: true,
            isListed: true,
            jobUrl: "javascript:alert(1)",
            descriptionPlain: "Hello",
          },
          { id: "as-2", title: "Hidden", isListed: false },
        ],
      }),
    });
    const lever = await fetchBoard({ provider: "lever", boardToken: "acme" }, { fetchImpl });
    expect(lever.postings[0]).toMatchObject({
      locationText: "Pune, India",
      workMode: "onsite",
      employmentType: "full_time",
      description: "About the team\n\nYou need\n• Node.js",
    });
    const ashby = await fetchBoard({ provider: "ashby", boardToken: "acme" }, { fetchImpl });
    expect(ashby.postings).toHaveLength(1);
    expect(ashby.postings[0]).toMatchObject({ workMode: "remote", url: null });
  });

  it("pages through SmartRecruiters and only opens postings it has not stored", async () => {
    const summary = (id: string) => ({
      id,
      name: `Role ${id}`,
      company: { name: "Acme" },
      location: { fullLocation: "Chennai, , India", country: "in", hybrid: true },
    });
    const opened: string[] = [];
    const base = "api.smartrecruiters.com/v1/companies/Acme/postings";
    const fetchImpl = routes({
      [`${base}/`]: (url) => {
        const id = url.pathname.split("/").at(-1)!;
        opened.push(id);
        if (id === "3") return new Response("gone", { status: 404 });
        return json({
          postingUrl: `https://jobs.smartrecruiters.com/Acme/${id}`,
          jobAd: { sections: { jobDescription: { title: "About", text: "<p>Text</p>" } } },
        })(url);
      },
      [base]: (url) =>
        json({
          totalFound: 3,
          content: url.searchParams.get("offset") === "0" ? [summary("1"), summary("2")] : [summary("3")],
        })(url),
    });

    const board = await fetchBoard(
      { provider: "smartrecruiters", boardToken: "Acme" },
      { fetchImpl, knownIds: new Set(["1"]) },
    );
    expect(opened.sort()).toEqual(["2", "3"]);
    expect([...board.listedIds].sort()).toEqual(["1", "2", "3"]);
    expect(board.postings.map((job) => [job.externalId, job.description])).toEqual([
      ["2", "About\nText"],
      ["1", null],
    ]);
    expect(board.postings[0]?.locationText).toBe("Chennai, India");
  });

  it("never reports a stored job as gone when the list came back short", async () => {
    const board = await fetchBoard(
      { provider: "smartrecruiters", boardToken: "Acme" },
      {
        knownIds: new Set(["old"]),
        fetchImpl: routes({
          "api.smartrecruiters.com/v1/companies/Acme/postings": (url) =>
            json({
              totalFound: 5,
              content: url.searchParams.get("offset") === "0" ? [{ id: "old", name: "Role" }] : [],
            })(url),
        }),
      },
    );
    expect(board.listedIds.has("old")).toBe(true);
  });

  it("separates a missing board, an outage and an unreadable reply", async () => {
    const kindOf = async (response: () => Response | Promise<Response>) => {
      try {
        await fetchBoard(
          { provider: "lever", boardToken: "acme" },
          { fetchImpl: async () => response() },
        );
        return "ok";
      } catch (error) {
        return error instanceof FeedError ? error.kind : "unexpected";
      }
    };
    expect(await kindOf(() => new Response("", { status: 404 }))).toBe("not_found");
    expect(await kindOf(() => new Response("", { status: 503 }))).toBe("unavailable");
    expect(await kindOf(() => Promise.reject(new TypeError("offline")))).toBe("unavailable");
    expect(await kindOf(() => new Response("<html>"))).toBe("invalid_response");
    expect(await kindOf(() => new Response('[{"renamed":1}]'))).toBe("invalid_response");
  });

  it("refuses redirects and stays on the provider's host", async () => {
    const calls: [string, RequestInit | undefined][] = [];
    await fetchBoard(
      { provider: "lever", boardToken: "acme" },
      {
        fetchImpl: async (url, init) => {
          calls.push([url, init]);
          return new Response("[]");
        },
      },
    );
    expect(calls[0]?.[0]).toBe("https://api.lever.co/v0/postings/acme?mode=json");
    expect(calls[0]?.[1]?.redirect).toBe("error");
  });

  it("treats an empty SmartRecruiters company as not found", async () => {
    const fetchImpl = routes({
      "api.smartrecruiters.com/v1/companies/nope/postings": json({ totalFound: 0, content: [] }),
    });
    expect(
      await previewBoard({ provider: "smartrecruiters", boardToken: "nope" }, fetchImpl),
    ).toBeNull();
  });
});
