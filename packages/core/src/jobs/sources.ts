export type FeedProvider = "greenhouse" | "lever" | "ashby" | "smartrecruiters";

export interface FeedReference {
  provider: FeedProvider;
  boardToken: string;
}

/** Board identifiers are put into fixed API URLs, so the alphabet is strict. */
export const BOARD_TOKEN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;

const BOARD_HOSTS: Record<string, FeedProvider> = {
  "boards.greenhouse.io": "greenhouse",
  "job-boards.greenhouse.io": "greenhouse",
  "jobs.lever.co": "lever",
  "jobs.ashbyhq.com": "ashby",
  "careers.smartrecruiters.com": "smartrecruiters",
  "jobs.smartrecruiters.com": "smartrecruiters",
};

function parseUrl(raw: string): URL | null {
  const text = raw.trim();
  if (/^[a-z][a-z0-9+.-]*:/i.test(text) && !/^https?:\/\//i.test(text)) return null;
  try {
    return new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
}

/** Reads the company board out of a careers-page or job link. */
export function parseFeedReference(raw: string): FeedReference | null {
  const url = parseUrl(raw);
  const provider = url ? BOARD_HOSTS[url.hostname.toLowerCase()] : undefined;
  if (!url || !provider) return null;

  const first = url.pathname.split("/").filter(Boolean)[0];
  const token = first === "embed" ? url.searchParams.get("for") : first;
  return token && BOARD_TOKEN.test(token) ? { provider, boardToken: token } : null;
}

export function boardUrl({ provider, boardToken }: FeedReference): string {
  const token = encodeURIComponent(boardToken);
  switch (provider) {
    case "greenhouse":
      return `https://job-boards.greenhouse.io/${token}`;
    case "lever":
      return `https://jobs.lever.co/${token}`;
    case "ashby":
      return `https://jobs.ashbyhq.com/${token}`;
    case "smartrecruiters":
      return `https://careers.smartrecruiters.com/${token}`;
  }
}

const GENERIC_HOST_LABELS = new Set([
  "www", "careers", "career", "jobs", "job", "apply", "boards", "com", "co", "org", "net", "in", "io",
]);

/** Likely board identifiers for a company typed by name or website. */
export function boardTokenGuesses(query: string): string[] {
  const site = /^(?:https?:\/\/)?((?:[a-z0-9-]+\.)+[a-z]{2,})(?:[/?#:]|$)/i.exec(query.trim())?.[1];
  const name = site
    ? (site
        .toLowerCase()
        .split(".")
        .slice(0, -1)
        .filter((label) => !GENERIC_HOST_LABELS.has(label))
        .at(-1) ?? "")
    : query;
  const parts = name
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .split(/[\s-]+/)
    .filter(Boolean);
  if (parts.length === 0) return [];
  return [...new Set([parts.join(""), parts.join("-")])].filter((token) => BOARD_TOKEN.test(token));
}

const SOURCE_DOMAINS = [
  ["linkedin.com", "linkedin"],
  ["naukri.com", "naukri"],
  ["wellfound.com", "wellfound"],
  ["instahyre.com", "instahyre"],
  ["foundit.in", "foundit"],
  ["indeed.com", "indeed"],
  ["myworkdayjobs.com", "workday"],
  ["greenhouse.io", "greenhouse"],
  ["lever.co", "lever"],
  ["ashbyhq.com", "ashby"],
  ["smartrecruiters.com", "smartrecruiters"],
] as const;

export type PastedJobSource = (typeof SOURCE_DOMAINS)[number][1] | "manual" | "other";

export function sourceFromUrl(raw: string | null): PastedJobSource {
  const host = raw ? parseUrl(raw)?.hostname.toLowerCase() : undefined;
  if (!host) return "manual";
  return (
    SOURCE_DOMAINS.find(([domain]) => host === domain || host.endsWith(`.${domain}`))?.[1] ?? "other"
  );
}

const TRACKING =
  /^(?:utm_.*|gh_src|lever-.*|trk|trackingid|refid|ref|src|source|fbclid|gclid|ebp|lipi|eid|oga)$/i;

/** Removes tracking parameters so the same posting always has the same URL. */
export function canonicalJobUrl(raw: string): string | null {
  const url = parseUrl(raw);
  if (!url) return null;
  url.hash = "";
  const host = url.hostname.toLowerCase();

  const linkedInJob = url.searchParams.get("currentJobId");
  if ((host === "linkedin.com" || host.endsWith(".linkedin.com")) && /^\d+$/.test(linkedInJob ?? "")) {
    return `https://www.linkedin.com/jobs/view/${linkedInJob}`;
  }
  if (host === "jobs.lever.co" || host === "jobs.ashbyhq.com") {
    url.pathname = url.pathname.replace(/\/(?:apply|application)\/?$/, "");
  }
  for (const key of [...url.searchParams.keys()]) {
    if (TRACKING.test(key)) url.searchParams.delete(key);
  }
  return url.toString();
}
