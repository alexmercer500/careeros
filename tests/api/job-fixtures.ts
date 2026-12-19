import type { FetchLike } from "../../apps/api/src/job-sources/http";

type Handler = (url: URL) => Response;

export function json(body: unknown): Handler {
  return () => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
}

/** Answers by "host/path" prefix, longest first; everything else is a 404. */
export function routes(table: Record<string, Handler>): FetchLike {
  const entries = Object.entries(table).sort(([a], [b]) => b.length - a.length);
  return async (raw) => {
    const url = new URL(raw);
    const address = `${url.host}${url.pathname}`;
    const match = entries.find(([prefix]) => address.startsWith(prefix));
    return match ? match[1](url) : new Response("Not found", { status: 404 });
  };
}

export interface FakePosting {
  id: string;
  title: string;
  location?: string;
  description?: string;
  mode?: string;
}

/** Lever boards that a test can change between syncs. */
export class FakeBoards {
  boards: Record<string, FakePosting[]> = {};
  down = false;

  readonly fetch: FetchLike = async (raw) => {
    if (this.down) return new Response("", { status: 503 });
    const url = new URL(raw);
    const jobs = url.host === "api.lever.co" ? this.boards[url.pathname.split("/").at(-1)!] : undefined;
    if (!jobs) {
      return url.host === "api.smartrecruiters.com"
        ? json({ totalFound: 0, content: [] })(url)
        : new Response("Not found", { status: 404 });
    }
    const board = url.pathname.split("/").at(-1)!;
    return json(
      jobs.map((job) => ({
        id: job.id,
        text: job.title,
        categories: { location: job.location ?? "Bengaluru", commitment: "Full-time" },
        workplaceType: job.mode ?? "hybrid",
        createdAt: Date.UTC(2026, 10, 1),
        descriptionPlain: job.description ?? "Work with React.",
        hostedUrl: `https://jobs.lever.co/${board}/${job.id}`,
      })),
    )(url);
  };
}
