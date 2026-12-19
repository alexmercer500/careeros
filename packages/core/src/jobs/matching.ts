export type JobWorkMode = "onsite" | "hybrid" | "remote" | "unspecified";

export interface JobPreferenceRules {
  targetTitles: string[];
  locations: string[];
  workModes: JobWorkMode[];
  /** From the career profile; null when the user has not entered it. */
  experienceYears: number | null;
}

export interface JobFacts {
  title: string;
  locationText: string | null;
  workMode: JobWorkMode;
  experienceMinYears: number | null;
}

// --------------------------------------------------------------------- titles

const TITLE_SPELLINGS: [RegExp, string][] = [
  [/\bfront[\s-]*end\b/g, "frontend"],
  [/\bback[\s-]*end\b/g, "backend"],
  [/\bfull[\s-]*stack\b/g, "fullstack"],
  [/\b(?:sde|swe)\b/g, "software engineer"],
  [/\breact\.?js\b/g, "react"],
  [/\bnode(?:\.?js)?\b/g, "nodejs"],
  [/\b(?:developers?|programmers?|engineers)\b/g, "engineer"],
  [/\bui\b(?!\s*\/?\s*ux)/g, "frontend"],
];

/** Seniority is judged by required experience, not by title wording. */
const TITLE_NOISE = new Set([
  "senior", "sr", "junior", "jr", "lead", "staff", "principal", "associate", "mid", "level",
  "i", "ii", "iii", "iv", "v", "1", "2", "3", "4", "the", "a", "and", "of", "for", "in", "with",
]);

function titleWords(title: string): Set<string> {
  let text = title.toLowerCase();
  for (const [pattern, replacement] of TITLE_SPELLINGS) text = text.replace(pattern, replacement);
  return new Set(text.split(/[^a-z0-9+#]+/).filter((word) => word && !TITLE_NOISE.has(word)));
}

/** True when the job title contains every meaningful word of any target role. */
export function titleMatches(jobTitle: string, targetTitles: string[]): boolean {
  const targets = targetTitles.map(titleWords).filter((words) => words.size > 0);
  if (targets.length === 0) return true;
  const words = titleWords(jobTitle);
  return targets.some((target) => [...target].every((word) => words.has(word)));
}

// ------------------------------------------------------------------ locations

const INDIAN_CITIES: Record<string, string[]> = {
  bengaluru: ["bengaluru", "bangalore", "blr"],
  mumbai: ["mumbai", "bombay", "navi mumbai", "thane"],
  delhi: ["delhi", "new delhi"],
  gurugram: ["gurugram", "gurgaon"],
  noida: ["noida", "greater noida"],
  ghaziabad: ["ghaziabad"],
  faridabad: ["faridabad"],
  hyderabad: ["hyderabad", "secunderabad"],
  chennai: ["chennai", "madras"],
  pune: ["pune"],
  kolkata: ["kolkata", "calcutta"],
  ahmedabad: ["ahmedabad"],
  gandhinagar: ["gandhinagar"],
  jaipur: ["jaipur"],
  indore: ["indore"],
  bhopal: ["bhopal"],
  nagpur: ["nagpur"],
  surat: ["surat"],
  vadodara: ["vadodara", "baroda"],
  lucknow: ["lucknow"],
  chandigarh: ["chandigarh"],
  mohali: ["mohali"],
  kochi: ["kochi", "cochin"],
  thiruvananthapuram: ["thiruvananthapuram", "trivandrum"],
  coimbatore: ["coimbatore"],
  mysuru: ["mysuru", "mysore"],
  visakhapatnam: ["visakhapatnam", "vizag"],
  bhubaneswar: ["bhubaneswar"],
  raipur: ["raipur"],
  goa: ["goa"],
};

const NCR = ["delhi", "gurugram", "noida", "ghaziabad", "faridabad"];

const OPEN_REMOTE_WORDS = new Set([
  "remote", "anywhere", "worldwide", "global", "globally", "wfh", "work", "from", "home",
  "fully", "only", "ok", "friendly", "hybrid", "apac", "asia", "or", "and", "in", "the",
]);

/** Lower-cased words with a space on both sides, so whole words can be searched. */
function padWords(text: string): string {
  return ` ${text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
}

function indianCities(padded: string): Set<string> {
  const found = new Set<string>();
  for (const [city, aliases] of Object.entries(INDIAN_CITIES)) {
    if (aliases.some((alias) => padded.includes(` ${alias} `))) found.add(city);
  }
  if (padded.includes(" ncr ")) for (const city of NCR) found.add(city);
  return found;
}

/** A remote job that names no particular country or city. */
function isOpenRemote(padded: string, workMode: JobWorkMode): boolean {
  if (workMode !== "remote" && !padded.includes(" remote ")) return false;
  return padded
    .trim()
    .split(" ")
    .every((word) => word === "" || OPEN_REMOTE_WORDS.has(word));
}

export function locationMatches(
  job: Pick<JobFacts, "locationText" | "workMode">,
  locations: string[],
): boolean {
  const wanted = locations.map(padWords).filter((text) => text.trim().length > 0);
  if (wanted.length === 0 || !job.locationText?.trim()) return true;

  const where = padWords(job.locationText);
  if (isOpenRemote(where, job.workMode)) return true;

  const cities = indianCities(where);
  const inIndia = cities.size > 0 || where.includes(" india ");

  return wanted.some((want) => {
    if (want === " remote ") return false;
    if (want === " india ") return inIndia;
    const wantedCities = indianCities(want);
    if (wantedCities.size > 0) {
      // "India" without a city could be any of them, so it is not filtered out.
      return cities.size === 0 ? inIndia : [...wantedCities].some((city) => cities.has(city));
    }
    return where.includes(want);
  });
}

// ----------------------------------------------------------------- experience

export interface ExperienceRange {
  min: number | null;
  max: number | null;
}

const YEARS =
  /(?<![\d.])(\d{1,2})(?:\.\d)?\s*(?:\+|plus)?\s*(?:(?:-|–|—|to)\s*(\d{1,2})(?:\.\d)?\s*\+?\s*)?(?:years?|yrs?)\b/gi;

/**
 * Reads the first stated experience requirement. Mentions of years that are not
 * about the candidate ("founded 12 years ago") are skipped.
 */
export function parseExperience(text: string): ExperienceRange {
  for (const match of text.matchAll(YEARS)) {
    const first = Number(match[1]);
    const second = match[2] === undefined ? null : Number(match[2]);
    if (first > 25 || (second !== null && (second < first || second > 40))) continue;

    const end = match.index + match[0].length;
    const before = text.slice(Math.max(0, match.index - 60), match.index).toLowerCase();
    const after = text.slice(end, end + 90).toLowerCase();
    if (/^\s*(?:ago|old|in business|of history)\b/.test(after)) continue;
    if (/\b(?:we have|our|founded|for over|for more than|past|last|next)\s*(?:the\s*)?$/.test(before)) {
      continue;
    }

    const aboutCandidate =
      /^[^.\n]*\b(?:experience|exp)\b/.test(after) ||
      /\b(?:experience|exp|minimum|min|at least)\b[\s.:–-]*(?:required|of)?[\s.:–-]*(?:minimum|at least|of)?\s*$/.test(
        before,
      );
    if (aboutCandidate) return { min: first, max: second };
  }
  return { min: null, max: null };
}

// ------------------------------------------------------------------ decision

/** Postings often overstate this, so a job may ask for up to one year more. */
const EXPERIENCE_TOLERANCE_YEARS = 1;

export function matchesPreferences(job: JobFacts, preferences: JobPreferenceRules): boolean {
  if (!titleMatches(job.title, preferences.targetTitles)) return false;
  if (!locationMatches(job, preferences.locations)) return false;
  if (
    preferences.workModes.length > 0 &&
    job.workMode !== "unspecified" &&
    !preferences.workModes.includes(job.workMode)
  ) {
    return false;
  }
  return !(
    preferences.experienceYears !== null &&
    job.experienceMinYears !== null &&
    job.experienceMinYears > preferences.experienceYears + EXPERIENCE_TOLERANCE_YEARS
  );
}

// ---------------------------------------------------------------- duplicates

const COMPANY_SUFFIXES =
  /\b(?:private|pvt|limited|ltd|llp|llc|inc|incorporated|corp|corporation|gmbh|plc|co)\b/g;

function compact(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^\p{L}\p{N}+#]+/gu, " ")
    .trim();
}

/** Identifies the same role posted in two places: same company, same title. */
export function jobDedupeKey(company: string, title: string): string {
  const name = compact(compact(company).replace(COMPANY_SUFFIXES, " "));
  return `${name || compact(company)}|${compact(title)}`;
}

/** Whether two postings could be for the same place. Unknown counts as possible. */
export function sameJobLocation(a: string | null, b: string | null): boolean {
  if (!a?.trim() || !b?.trim()) return true;
  const left = padWords(a);
  const right = padWords(b);
  if (left === right) return true;
  const rightCities = indianCities(right);
  return [...indianCities(left)].some((city) => rightCities.has(city));
}
