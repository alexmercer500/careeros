import { z } from "zod";
import {
  canonicalJobUrl,
  cleanText,
  decodeEntities,
  htmlToText,
  type FeedProvider,
  type FeedReference,
  type JobWorkMode,
} from "@careeros/core";
import { FeedError, fetchJson, type FetchLike } from "./http";

export type EmploymentType =
  | "full_time"
  | "part_time"
  | "contract"
  | "internship"
  | "freelance"
  | "unspecified";

export interface Posting {
  externalId: string;
  title: string;
  url: string | null;
  locationText: string | null;
  workMode: JobWorkMode;
  employmentType: EmploymentType;
  postedAt: Date | null;
  /** Null when the posting is already stored and its text was not fetched again. */
  description: string | null;
}

export interface BoardResult {
  /** The company name, when the board states it. */
  companyName: string | null;
  postings: Posting[];
  /** Every id the board lists, including any whose details could not be read. */
  listedIds: Set<string>;
  /** Listed jobs left for the next run. */
  remaining: number;
}

export interface FetchBoardOptions {
  fetchImpl: FetchLike;
  /** Ids already stored, whose descriptions need no second request. */
  knownIds?: ReadonlySet<string>;
}

const MAX_DESCRIPTION = 50_000;
const text = z.string().nullish();

// ------------------------------------------------------------------- mapping

function parseList<T>(schema: z.ZodType<T>, items: unknown[]): T[] {
  const parsed = items.map((item) => schema.safeParse(item));
  const valid = parsed.flatMap((result) => (result.success ? [result.data] : []));
  // One odd posting is skipped; a board where nothing parses has changed format.
  if (items.length > 0 && valid.length === 0) throw new FeedError("invalid_response");
  return valid;
}

function parseOrThrow<T>(schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new FeedError("invalid_response", { cause: parsed.error });
  return parsed.data;
}

function toDate(value: string | number | null | undefined): Date | null {
  if (value === null || value === undefined || value === "") return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function toEmploymentType(label: string | null | undefined): EmploymentType {
  const value = (label ?? "").toLowerCase();
  if (/intern/.test(value)) return "internship";
  if (/freelance/.test(value)) return "freelance";
  if (/contract|temporary|fixed[\s-]?term/.test(value)) return "contract";
  if (/part[\s-]?time/.test(value)) return "part_time";
  if (/full[\s-]?time|permanent|regular/.test(value)) return "full_time";
  return "unspecified";
}

function toWorkMode(label: string | null | undefined): JobWorkMode {
  const value = (label ?? "").toLowerCase();
  if (value === "remote") return "remote";
  if (value === "hybrid") return "hybrid";
  return /^on-?site$/.test(value) ? "onsite" : "unspecified";
}

/** Boards without a work-mode field often say it in the location. */
function workModeFromLocation(location: string | null): JobWorkMode {
  // "Dublin or Remote" offers a choice, so no single mode is right.
  if (!location || /;|\bor\b/i.test(location)) return "unspecified";
  if (/\bhybrid\b/i.test(location)) return "hybrid";
  return /\bremote\b/i.test(location) ? "remote" : "unspecified";
}

const regionNames = new Intl.DisplayNames(["en"], { type: "region" });

function countryName(code: string | null | undefined): string | null {
  if (!code || !/^[a-z]{2}$/i.test(code)) return null;
  return regionNames.of(code.toUpperCase()) ?? null;
}

/** "Chennai, , India" is how some boards write a missing region. */
function tidyPlace(place: string | null | undefined): string {
  return cleanText(place ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .join(", ");
}

function joinLocations(places: (string | null | undefined)[], country?: string | null) {
  const unique = [...new Set(places.map(tidyPlace).filter(Boolean))];
  const joined = unique.join("; ");
  if (!country) return joined.slice(0, 500) || null;
  if (joined.toLowerCase().includes(country.toLowerCase())) return joined.slice(0, 500);
  return (joined ? `${joined}, ${country}` : country).slice(0, 500);
}

function httpsUrl(raw: string | null | undefined): string | null {
  const url = raw ? canonicalJobUrl(raw) : null;
  return url?.startsWith("https://") ? url : null;
}

function describe(value: string): string {
  return cleanText(value).slice(0, MAX_DESCRIPTION);
}

function complete(companyName: string | null, postings: Posting[], listed: string[]): BoardResult {
  return { companyName, postings, listedIds: new Set(listed), remaining: 0 };
}

// ---------------------------------------------------------------- Greenhouse

const greenhouseJob = z.object({
  id: z.number(),
  title: z.string().min(1),
  company_name: text,
  absolute_url: text,
  location: z.object({ name: text }).nullish(),
  content: text,
  first_published: text,
  updated_at: text,
});

async function fetchGreenhouse(token: string, { fetchImpl }: FetchBoardOptions) {
  const body = parseOrThrow(
    z.object({ jobs: z.array(z.unknown()) }),
    await fetchJson(
      fetchImpl,
      `https://boards-api.greenhouse.io/v1/boards/${token}/jobs?content=true`,
    ),
  );
  const jobs = parseList(greenhouseJob, body.jobs);
  const postings = jobs.map((job): Posting => {
    const locationText = joinLocations([job.location?.name]);
    return {
      externalId: String(job.id),
      title: cleanText(job.title),
      url: httpsUrl(job.absolute_url),
      locationText,
      workMode: workModeFromLocation(locationText),
      employmentType: "unspecified",
      postedAt: toDate(job.first_published ?? job.updated_at),
      // Greenhouse escapes the HTML itself, so it is decoded once before parsing.
      description: describe(htmlToText(decodeEntities(job.content ?? ""))),
    };
  });
  return complete(jobs[0]?.company_name ?? null, postings, listedIds(body.jobs));
}

// --------------------------------------------------------------------- Lever

const leverJob = z.object({
  id: z.string().min(1),
  text: z.string().min(1),
  categories: z
    .object({ commitment: text, location: text, allLocations: z.array(z.string()).nullish() })
    .nullish(),
  country: text,
  workplaceType: text,
  createdAt: z.number().nullish(),
  descriptionPlain: text,
  additionalPlain: text,
  lists: z.array(z.object({ text: text, content: text })).nullish(),
  hostedUrl: text,
});

async function fetchLever(token: string, { fetchImpl }: FetchBoardOptions) {
  const body = parseOrThrow(
    z.array(z.unknown()),
    await fetchJson(fetchImpl, `https://api.lever.co/v0/postings/${token}?mode=json`),
  );
  const postings = parseList(leverJob, body).map(
    (job): Posting => ({
      externalId: job.id,
      title: cleanText(job.text),
      url: httpsUrl(job.hostedUrl),
      locationText: joinLocations(
        [job.categories?.location, ...(job.categories?.allLocations ?? [])],
        countryName(job.country),
      ),
      workMode: toWorkMode(job.workplaceType),
      employmentType: toEmploymentType(job.categories?.commitment),
      postedAt: toDate(job.createdAt),
      description: describe(
        [
          job.descriptionPlain ?? "",
          ...(job.lists ?? []).map((list) => `${list.text ?? ""}\n${htmlToText(list.content ?? "")}`),
          job.additionalPlain ?? "",
        ].join("\n\n"),
      ),
    }),
  );
  return complete(null, postings, listedIds(body));
}

// --------------------------------------------------------------------- Ashby

const ashbyJob = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  employmentType: text,
  location: text,
  secondaryLocations: z.array(z.object({ location: text })).nullish(),
  publishedAt: text,
  isListed: z.boolean().nullish(),
  isRemote: z.boolean().nullish(),
  workplaceType: text,
  address: z.object({ postalAddress: z.object({ addressCountry: text }).nullish() }).nullish(),
  jobUrl: text,
  descriptionPlain: text,
});

async function fetchAshby(token: string, { fetchImpl }: FetchBoardOptions) {
  const body = parseOrThrow(
    z.object({ jobs: z.array(z.unknown()) }),
    await fetchJson(fetchImpl, `https://api.ashbyhq.com/posting-api/job-board/${token}`),
  );
  const jobs = parseList(ashbyJob, body.jobs).filter((job) => job.isListed !== false);
  const postings = jobs.map((job): Posting => {
    const stated = toWorkMode(job.workplaceType);
    return {
      externalId: job.id,
      title: cleanText(job.title),
      url: httpsUrl(job.jobUrl),
      locationText: joinLocations(
        [job.location, ...(job.secondaryLocations ?? []).map((place) => place.location)],
        job.address?.postalAddress?.addressCountry,
      ),
      workMode: stated === "unspecified" && job.isRemote ? "remote" : stated,
      employmentType: toEmploymentType(job.employmentType),
      postedAt: toDate(job.publishedAt),
      description: describe(job.descriptionPlain ?? ""),
    };
  });
  return complete(
    null,
    postings,
    jobs.map((job) => job.id),
  );
}

// ----------------------------------------------------------- SmartRecruiters

const smartRecruitersJob = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  company: z.object({ name: text }).nullish(),
  releasedDate: text,
  location: z
    .object({
      city: text,
      country: text,
      remote: z.boolean().nullish(),
      hybrid: z.boolean().nullish(),
      fullLocation: text,
    })
    .nullish(),
  typeOfEmployment: z.object({ label: text }).nullish(),
});

const smartRecruitersDetail = z.object({
  postingUrl: text,
  jobAd: z
    .object({ sections: z.record(z.string(), z.object({ title: text, text: text }).nullish()) })
    .nullish(),
});

const SR_PAGE = 100;
const SR_MAX_PAGES = 60;
const SR_CONCURRENCY = 4;
/** Each new posting needs its own request; the rest follow in the next run. */
export const SR_DETAILS_PER_RUN = 300;

async function mapConcurrently<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>) {
  const results = new Array<R>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const index = next;
        next += 1;
        results[index] = await fn(items[index]!);
      }
    }),
  );
  return results;
}

async function fetchSmartRecruiters(token: string, options: FetchBoardOptions) {
  const { fetchImpl, knownIds } = options;
  const base = `https://api.smartrecruiters.com/v1/companies/${token}/postings`;
  const pageSchema = z.object({ totalFound: z.number(), content: z.array(z.unknown()) });

  const raw: unknown[] = [];
  let totalFound = 0;
  for (let page = 0; page < SR_MAX_PAGES; page += 1) {
    const body = parseOrThrow(
      pageSchema,
      await fetchJson(fetchImpl, `${base}?limit=${SR_PAGE}&offset=${page * SR_PAGE}`),
    );
    raw.push(...body.content);
    totalFound = body.totalFound;
    if (body.content.length === 0 || raw.length >= totalFound) break;
  }
  const jobs = parseList(smartRecruitersJob, raw);

  const summarise = (job: z.infer<typeof smartRecruitersJob>): Posting => ({
    externalId: job.id,
    title: cleanText(job.name),
    url: null,
    locationText: joinLocations(
      [job.location?.fullLocation ?? job.location?.city],
      countryName(job.location?.country),
    ),
    workMode: job.location?.remote ? "remote" : job.location?.hybrid ? "hybrid" : "unspecified",
    employmentType: toEmploymentType(job.typeOfEmployment?.label),
    postedAt: toDate(job.releasedDate),
    description: null,
  });

  const unseen = jobs.filter((job) => !knownIds?.has(job.id));
  const batch = unseen.slice(0, SR_DETAILS_PER_RUN);
  const detailed = await mapConcurrently(batch, SR_CONCURRENCY, async (job) => {
    try {
      const detail = parseOrThrow(
        smartRecruitersDetail,
        await fetchJson(fetchImpl, `${base}/${encodeURIComponent(job.id)}`, 30_000),
      );
      const sections = Object.values(detail.jobAd?.sections ?? {}).flatMap((section) =>
        section?.text ? [`${section.title ?? ""}\n${htmlToText(section.text)}`] : [],
      );
      return {
        ...summarise(job),
        url: httpsUrl(detail.postingUrl),
        description: describe(sections.join("\n\n")),
      };
    } catch (error) {
      // Withdrawn between the two requests, or a hiccup: the next run retries it.
      if (error instanceof FeedError) return null;
      throw error;
    }
  });
  if (batch.length > 0 && detailed.every((posting) => posting === null)) {
    throw new FeedError("unavailable");
  }

  return {
    companyName: jobs[0]?.company?.name ?? null,
    postings: [
      ...detailed.filter((posting) => posting !== null),
      ...jobs.filter((job) => knownIds?.has(job.id)).map(summarise),
    ],
    // A list that came back short cannot show that a stored job is gone.
    listedIds: new Set([...listedIds(raw), ...(raw.length < totalFound ? (knownIds ?? []) : [])]),
    remaining: unseen.length - batch.length,
  };
}

// -------------------------------------------------------------------- public

/** Reads ids before validation, so a skipped posting is not mistaken for closed. */
function listedIds(items: unknown[]): string[] {
  return items.flatMap((item) => {
    const id = (item as { id?: unknown } | null)?.id;
    return typeof id === "string" || typeof id === "number" ? [String(id)] : [];
  });
}

const FETCHERS: Record<
  FeedProvider,
  (token: string, options: FetchBoardOptions) => Promise<BoardResult>
> = {
  greenhouse: fetchGreenhouse,
  lever: fetchLever,
  ashby: fetchAshby,
  smartrecruiters: fetchSmartRecruiters,
};

export function fetchBoard(
  { provider, boardToken }: FeedReference,
  options: FetchBoardOptions,
): Promise<BoardResult> {
  return FETCHERS[provider](encodeURIComponent(boardToken), options);
}

export interface BoardPreview {
  companyName: string | null;
  jobCount: number;
  sampleTitles: string[];
}

const titled = z.object({ title: text, name: text, text: text, isListed: z.boolean().nullish() });

/** A light look at a board, or null when it does not exist. */
export async function previewBoard(
  { provider, boardToken }: FeedReference,
  fetchImpl: FetchLike,
): Promise<BoardPreview | null> {
  const token = encodeURIComponent(boardToken);
  const get = (url: string) => fetchJson(fetchImpl, url, 25_000);
  const jobsIn = (body: unknown, key: "jobs" | "content") =>
    parseOrThrow(z.record(z.string(), z.unknown()), body)[key];

  try {
    let companyName: string | null = null;
    let items: unknown;
    let total: number | null = null;

    switch (provider) {
      case "greenhouse": {
        const root = `https://boards-api.greenhouse.io/v1/boards/${token}`;
        const [board, jobs] = await Promise.all([get(root), get(`${root}/jobs`)]);
        companyName = parseOrThrow(z.object({ name: text }), board).name ?? null;
        items = jobsIn(jobs, "jobs");
        break;
      }
      case "lever":
        items = await get(`https://api.lever.co/v0/postings/${token}?mode=json`);
        break;
      case "ashby":
        items = jobsIn(
          await get(`https://api.ashbyhq.com/posting-api/job-board/${token}`),
          "jobs",
        );
        break;
      case "smartrecruiters": {
        const body = await get(
          `https://api.smartrecruiters.com/v1/companies/${token}/postings?limit=5`,
        );
        const page = parseOrThrow(
          z.object({ totalFound: z.number(), content: z.array(z.unknown()) }),
          body,
        );
        // An unknown company gets an empty list here rather than a 404.
        if (page.totalFound === 0) return null;
        const first = smartRecruitersJob.safeParse(page.content[0]);
        companyName = first.success ? (first.data.company?.name ?? null) : null;
        items = page.content;
        total = page.totalFound;
        break;
      }
    }

    const listed = parseOrThrow(z.array(titled), items).filter((job) => job.isListed !== false);
    return {
      // Some boards are titled "Acme Job Board"; the name is also used to spot repeats.
      companyName: companyName?.replace(/\s+(?:job board|careers|jobs)\s*$/i, "").trim() || null,
      jobCount: total ?? listed.length,
      sampleTitles: listed
        .map((job) => cleanText(job.title ?? job.name ?? job.text ?? ""))
        .filter(Boolean)
        .slice(0, 3),
    };
  } catch (error) {
    if (error instanceof FeedError && error.kind === "not_found") return null;
    throw error;
  }
}
