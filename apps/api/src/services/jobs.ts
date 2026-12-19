import type { Pool } from "pg";
import {
  canonicalJobUrl,
  cleanText,
  compareSkills,
  jobDedupeKey,
  matchesPreferences,
  sameJobLocation,
  skillOverlap,
  sourceFromUrl,
  type JobPreferenceRules,
} from "@careeros/core";
import {
  createJob,
  deleteJob,
  findJobByUrl,
  getJob,
  getJobPreferences,
  getProfileForWorkspace,
  jobHasApplication,
  listDuplicateCandidates,
  listJobCopies,
  listJobSummaries,
  listSkills,
  saveJobPreferences,
  updateJob,
  withTenantTx,
  type Database,
} from "@careeros/database/drizzle";
import {
  jobCreateSchema,
  jobListQuerySchema,
  jobPreferencesSchema,
  jobStatusSchema,
  toFieldIssues,
} from "@careeros/validation";
import { ApiError } from "../errors";
import type { AuthContext } from "./context";
import { mapDbError } from "./db-errors";
import { describeJob } from "./job-sync";

const PAGE_SIZE = 25;

const toNumber = (value: string | null) => (value === null ? null : Number(value));

async function loadPreferences(db: Database, workspaceId: string) {
  const profile = await getProfileForWorkspace(db, workspaceId);
  if (!profile) throw new ApiError(409, "profile_missing", "Career profile is not provisioned");
  const saved = await getJobPreferences(db, workspaceId, profile.id);
  const months = profile.totalExperienceMonths;
  const rules: JobPreferenceRules = {
    targetTitles: saved?.targetTitles ?? [],
    locations: saved?.locations ?? [],
    workModes: saved?.workModes ?? [],
    experienceYears: months === null ? null : Math.round((months / 12) * 10) / 10,
  };
  return { profileId: profile.id, rules };
}

/** Skills the user marked "excluded" must not be claimed, so they do not count. */
async function loadSkillNames(db: Database, workspaceId: string): Promise<string[]> {
  const rows = await listSkills(db, workspaceId);
  return rows.filter((skill) => skill.verification !== "excluded").map((skill) => skill.name);
}

// --------------------------------------------------------------- preferences

export async function readPreferences(pool: Pool, context: AuthContext) {
  return withTenantTx(
    pool,
    context.userId,
    async (db) => (await loadPreferences(db, context.workspaceId)).rules,
  );
}

export async function writePreferences(pool: Pool, context: AuthContext, input: unknown) {
  const parsed = jobPreferencesSchema.safeParse(input);
  if (!parsed.success) throw ApiError.validation(toFieldIssues(parsed.error));
  return withTenantTx(pool, context.userId, async (db) => {
    const { profileId } = await loadPreferences(db, context.workspaceId);
    await saveJobPreferences(db, context.workspaceId, profileId, parsed.data);
    return (await loadPreferences(db, context.workspaceId)).rules;
  });
}

// --------------------------------------------------------------------- inbox

export async function listInbox(pool: Pool, context: AuthContext, rawQuery: unknown) {
  const parsed = jobListQuerySchema.safeParse(rawQuery);
  if (!parsed.success) throw ApiError.validation(toFieldIssues(parsed.error));
  const query = parsed.data;

  const { rows, rules, skillNames } = await withTenantTx(pool, context.userId, async (db) => ({
    rows: await listJobSummaries(db, context.workspaceId),
    rules: (await loadPreferences(db, context.workspaceId)).rules,
    skillNames: await loadSkillNames(db, context.workspaceId),
  }));

  // New jobs leave the inbox when they close or repeat another open job. Ones the
  // user already sorted stay where they were put.
  const groups = { new: [] as typeof rows, shortlisted: [] as typeof rows, archived: [] as typeof rows };
  const open = new Set(rows.flatMap((job) => (job.closedAt === null ? [job.id] : [])));
  for (const job of rows) {
    if (job.status === "new") {
      const repeats = job.duplicateOfJobId !== null && open.has(job.duplicateOfJobId);
      if (job.closedAt === null && !repeats) groups.new.push(job);
    } else if (job.status === "shortlisted" || job.status === "archived") {
      groups[job.status].push(job);
    }
  }
  const matches = groups.new.filter(
    (job) =>
      // A job the user added by hand was chosen already.
      job.createdBy !== null ||
      matchesPreferences({ ...job, experienceMinYears: toNumber(job.experienceMinYears) }, rules),
  );

  const words = query.q.toLowerCase().split(/\s+/).filter(Boolean);
  const group = query.status === "new" && query.view === "matches" ? matches : groups[query.status];
  const found = group
    .filter((job) => query.feed === undefined || job.feedId === query.feed)
    .filter((job) => {
      if (words.length === 0) return true;
      const text =
        `${job.title} ${job.company} ${job.locationText ?? ""} ${job.skillTags.join(" ")}`.toLowerCase();
      return words.every((word) => text.includes(word));
    })
    .map(({ createdBy, duplicateOfJobId: _original, ...job }) => ({
      ...job,
      experienceMinYears: toNumber(job.experienceMinYears),
      experienceMaxYears: toNumber(job.experienceMaxYears),
      addedByYou: createdBy !== null,
      skills: compareSkills(job.skillTags, skillNames),
    }));

  if (query.sort === "skills") {
    // The sort is stable, so equal jobs stay newest first.
    found.sort((a, b) => skillOverlap(b.skills) - skillOverlap(a.skills));
  }

  const pages = Math.max(1, Math.ceil(found.length / PAGE_SIZE));
  const page = Math.min(query.page, pages);
  return {
    jobs: found.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    total: found.length,
    page,
    pages,
    counts: {
      matches: matches.length,
      new: groups.new.length,
      shortlisted: groups.shortlisted.length,
      archived: groups.archived.length,
    },
  };
}

type JobRow = NonNullable<Awaited<ReturnType<typeof getJob>>>;

async function jobView(db: Database, job: JobRow) {
  const { rawPayload: _raw, descriptionHash: _hash, dedupeKey: _key, createdBy, ...rest } = job;
  return {
    ...rest,
    experienceMinYears: toNumber(job.experienceMinYears),
    experienceMaxYears: toNumber(job.experienceMaxYears),
    addedByYou: createdBy !== null,
    skills: compareSkills(job.skillTags, await loadSkillNames(db, job.workspaceId)),
    copies: await listJobCopies(db, job.workspaceId, job.id),
  };
}

export async function readJob(pool: Pool, context: AuthContext, id: string) {
  return withTenantTx(pool, context.userId, async (db) => {
    const job = await getJob(db, context.workspaceId, id);
    return job && jobView(db, job);
  });
}

/** Saves a pasted job, or returns the one already stored that it repeats. */
export async function addJob(pool: Pool, context: AuthContext, input: unknown) {
  const parsed = jobCreateSchema.safeParse(input);
  if (!parsed.success) throw ApiError.validation(toFieldIssues(parsed.error));
  const { allowDuplicate, sourceUrl, locationText, workMode } = parsed.data;
  const { workspaceId, userId } = context;

  const title = cleanText(parsed.data.title);
  const company = cleanText(parsed.data.company);
  const url = sourceUrl ? canonicalJobUrl(sourceUrl) : null;
  const place = locationText ? cleanText(locationText) : null;
  const dedupeKey = jobDedupeKey(company, title);

  return withTenantTx(pool, userId, async (db) => {
    const sameUrl = url ? await findJobByUrl(db, workspaceId, url) : null;
    if (sameUrl) return { duplicate: true as const, exact: true, job: await jobView(db, sameUrl) };

    if (!allowDuplicate) {
      const similar = (await listDuplicateCandidates(db, workspaceId, [dedupeKey], null)).find(
        (candidate) => sameJobLocation(candidate.locationText, place),
      );
      const original = similar && (await getJob(db, workspaceId, similar.id));
      if (original) {
        return { duplicate: true as const, exact: false, job: await jobView(db, original) };
      }
    }

    const job = await createJob(db, {
      workspaceId,
      createdBy: userId,
      title,
      company,
      source: sourceFromUrl(url),
      sourceUrl: url,
      locationText: place,
      workMode,
      dedupeKey,
      ...describeJob(title, cleanText(parsed.data.description)),
    });
    if (!job) throw new ApiError(500, "internal_error", "The job could not be saved");
    return { duplicate: false as const, job: await jobView(db, job) };
  }).catch(mapDbError);
}

export async function setJobStatus(pool: Pool, context: AuthContext, id: string, input: unknown) {
  const parsed = jobStatusSchema.safeParse(input);
  if (!parsed.success) throw ApiError.validation(toFieldIssues(parsed.error));
  return withTenantTx(pool, context.userId, async (db) => {
    const job = await updateJob(db, context.workspaceId, id, parsed.data);
    return job && jobView(db, job);
  });
}

export async function removeJob(pool: Pool, context: AuthContext, id: string): Promise<boolean> {
  return withTenantTx(pool, context.userId, async (db) => {
    const job = await getJob(db, context.workspaceId, id);
    if (!job) return false;
    if (job.feedId !== null) {
      throw new ApiError(
        409,
        "job_from_feed",
        "This job comes from a company you follow and would return. Mark it not interested instead.",
      );
    }
    // Deleting the job would take the application record with it.
    if (await jobHasApplication(db, context.workspaceId, id)) {
      throw new ApiError(409, "job_has_application", "This job has an application and is kept");
    }
    return deleteJob(db, context.workspaceId, id);
  });
}
