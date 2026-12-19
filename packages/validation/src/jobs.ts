import { z } from "zod";
import { optionalHttpUrl } from "./common";

export const JOB_FEED_PROVIDERS = ["greenhouse", "lever", "ashby", "smartrecruiters"] as const;
export const JOB_WORK_MODES = ["onsite", "hybrid", "remote"] as const;
/** The states a person can put a job in; "expired" and "closed" are not choices. */
export const JOB_TRIAGE_STATUSES = ["new", "shortlisted", "archived"] as const;

export const jobFeedLookupSchema = z
  .object({ query: z.string().trim().min(2, "Enter a company name or careers link").max(500) })
  .strict();

export const jobFeedCreateSchema = z
  .object({
    provider: z.enum(JOB_FEED_PROVIDERS),
    boardToken: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/, "Not a valid job board name"),
    companyName: z.string().trim().min(1, "Enter the company name").max(160),
  })
  .strict();

const shortList = (label: string) =>
  z
    .array(z.string().trim().min(1).max(120))
    .max(20, `Add at most 20 ${label}`)
    .transform((values) => {
      const seen = new Map(values.map((value) => [value.toLowerCase(), value]));
      return [...seen.values()];
    });

export const jobPreferencesSchema = z
  .object({
    targetTitles: shortList("roles"),
    locations: shortList("locations"),
    workModes: z.array(z.enum(JOB_WORK_MODES)).max(3),
  })
  .strict();

export const jobCreateSchema = z
  .object({
    title: z.string().trim().min(1, "Enter the job title").max(300),
    company: z.string().trim().min(1, "Enter the company").max(160),
    description: z
      .string()
      .trim()
      .min(1, "Paste the job description")
      .max(50_000, "The description is too long"),
    sourceUrl: optionalHttpUrl.optional(),
    locationText: z.string().trim().max(300).optional(),
    workMode: z.enum(["unspecified", ...JOB_WORK_MODES]).default("unspecified"),
    /** Save it even though a similar job is already in the inbox. */
    allowDuplicate: z.boolean().default(false),
  })
  .strict();

export const jobStatusSchema = z.object({ status: z.enum(JOB_TRIAGE_STATUSES) }).strict();

export const jobListQuerySchema = z.object({
  status: z.enum(JOB_TRIAGE_STATUSES).default("new"),
  /** "matches" applies the saved preferences; only new jobs are filtered by them. */
  view: z.enum(["matches", "all"]).default("matches"),
  q: z.string().trim().max(200).default(""),
  feed: z.uuid().optional(),
  sort: z.enum(["newest", "skills"]).default("newest"),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});
export type JobListQuery = z.infer<typeof jobListQuerySchema>;
