import { and, asc, count, desc, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import type { Database } from "../../drizzle";
import { applications, jobFeeds, jobPreferences, jobs } from "../../schema";

export type JobFeedInsert = typeof jobFeeds.$inferInsert;
export type JobFeedUpdate = Partial<
  Pick<
    JobFeedInsert,
    "companyName" | "syncRequestedAt" | "lastAttemptAt" | "lastSyncedAt" | "lastError"
  >
>;
export type JobInsert = typeof jobs.$inferInsert;
export type JobUpdate = Partial<Omit<JobInsert, "id" | "workspaceId" | "createdAt" | "updatedAt">>;
export type JobPreferenceValues = Pick<
  typeof jobPreferences.$inferInsert,
  "targetTitles" | "locations" | "workModes"
>;

// Jobs are never joined to jobs here. The access policy runs once per row read, and
// just after a large import the planner still expects a handful of rows, so a join
// becomes a nested loop that runs the policy for every pair: 20 s for 741 jobs.

// --------------------------------------------------------------------- feeds

export async function listJobFeeds(db: Database, workspaceId: string) {
  const feeds = await db
    .select({
      id: jobFeeds.id,
      provider: jobFeeds.provider,
      boardToken: jobFeeds.boardToken,
      companyName: jobFeeds.companyName,
      syncRequestedAt: jobFeeds.syncRequestedAt,
      lastAttemptAt: jobFeeds.lastAttemptAt,
      lastSyncedAt: jobFeeds.lastSyncedAt,
      lastError: jobFeeds.lastError,
    })
    .from(jobFeeds)
    .where(eq(jobFeeds.workspaceId, workspaceId))
    .orderBy(asc(sql`lower(${jobFeeds.companyName})`));

  const counts = await db
    .select({ feedId: jobs.feedId, openJobs: count() })
    .from(jobs)
    .where(
      and(eq(jobs.workspaceId, workspaceId), isNotNull(jobs.feedId), isNull(jobs.closedAt)),
    )
    .groupBy(jobs.feedId);
  const openJobs = new Map(counts.map((row) => [row.feedId, row.openJobs]));
  return feeds.map((feed) => ({ ...feed, openJobs: openJobs.get(feed.id) ?? 0 }));
}

export async function getJobFeed(db: Database, workspaceId: string, id: string) {
  const rows = await db
    .select()
    .from(jobFeeds)
    .where(and(eq(jobFeeds.workspaceId, workspaceId), eq(jobFeeds.id, id)))
    .limit(1);
  return rows[0] ?? null;
}

/** Locks the feed so two syncs of one company cannot interleave. */
export async function lockJobFeed(db: Database, workspaceId: string, id: string) {
  const rows = await db
    .select()
    .from(jobFeeds)
    .where(and(eq(jobFeeds.workspaceId, workspaceId), eq(jobFeeds.id, id)))
    .for("update");
  return rows[0] ?? null;
}

export async function createJobFeed(db: Database, values: JobFeedInsert) {
  const rows = await db.insert(jobFeeds).values(values).returning();
  return rows[0] ?? null;
}

export async function updateJobFeed(
  db: Database,
  workspaceId: string,
  id: string,
  patch: JobFeedUpdate,
) {
  const rows = await db
    .update(jobFeeds)
    .set(patch)
    .where(and(eq(jobFeeds.workspaceId, workspaceId), eq(jobFeeds.id, id)))
    .returning();
  return rows[0] ?? null;
}

/**
 * Stops following a company. Untouched jobs that came from its feed go with it;
 * anything shortlisted, dismissed, pasted or applied to is kept.
 */
export async function deleteJobFeed(
  db: Database,
  workspaceId: string,
  id: string,
): Promise<boolean> {
  await db.delete(jobs).where(
    and(
      eq(jobs.workspaceId, workspaceId),
      eq(jobs.feedId, id),
      eq(jobs.status, "new"),
      isNull(jobs.createdBy),
      sql`not exists (
        select 1 from ${applications} where ${applications.jobId} = ${jobs.id}
      )`,
    ),
  );
  const rows = await db
    .delete(jobFeeds)
    .where(and(eq(jobFeeds.workspaceId, workspaceId), eq(jobFeeds.id, id)))
    .returning({ id: jobFeeds.id });
  return rows.length > 0;
}

// ---------------------------------------------------------------------- sync

const syncColumns = {
  id: jobs.id,
  source: jobs.source,
  externalId: jobs.externalId,
  sourceUrl: jobs.sourceUrl,
  feedId: jobs.feedId,
  title: jobs.title,
  company: jobs.company,
  locationText: jobs.locationText,
  workMode: jobs.workMode,
  descriptionHash: jobs.descriptionHash,
  closedAt: jobs.closedAt,
};

/** Jobs already stored for this source, by its own id or by a pasted link. */
export async function listJobsForSync(
  db: Database,
  workspaceId: string,
  feedId: string,
  source: JobInsert["source"],
  externalIds: string[],
  urls: string[],
) {
  // The ids go through one array parameter; a board can list thousands.
  return db
    .select(syncColumns)
    .from(jobs)
    .where(
      and(
        eq(jobs.workspaceId, workspaceId),
        or(
          eq(jobs.feedId, feedId),
          and(
            eq(jobs.source, source),
            sql`${jobs.externalId} = any(${sql.param(externalIds)}::text[])`,
          ),
          sql`${jobs.sourceUrl} = any(${sql.param(urls)}::text[])`,
        ),
      ),
    );
}

export async function listFeedExternalIds(db: Database, workspaceId: string, feedId: string) {
  const rows = await db
    .select({ externalId: jobs.externalId })
    .from(jobs)
    .where(
      and(
        eq(jobs.workspaceId, workspaceId),
        eq(jobs.feedId, feedId),
        isNotNull(jobs.externalId),
      ),
    );
  return rows.flatMap((row) => (row.externalId === null ? [] : [row.externalId]));
}

export async function insertJobs(db: Database, values: JobInsert[]) {
  const inserted: { id: string; dedupeKey: string | null; locationText: string | null }[] = [];
  for (let start = 0; start < values.length; start += 200) {
    inserted.push(
      ...(await db
        .insert(jobs)
        .values(values.slice(start, start + 200))
        .onConflictDoNothing()
        .returning({ id: jobs.id, dedupeKey: jobs.dedupeKey, locationText: jobs.locationText })),
    );
  }
  return inserted;
}

export async function updateJob(db: Database, workspaceId: string, id: string, patch: JobUpdate) {
  const rows = await db
    .update(jobs)
    .set(patch)
    .where(and(eq(jobs.workspaceId, workspaceId), eq(jobs.id, id)))
    .returning();
  return rows[0] ?? null;
}

export async function closeJobs(db: Database, workspaceId: string, ids: string[], at: Date) {
  if (ids.length === 0) return;
  await db
    .update(jobs)
    .set({ closedAt: at })
    .where(and(eq(jobs.workspaceId, workspaceId), inArray(jobs.id, ids)));
}

/** Open originals outside `feedId` that share a company and title. */
export async function listDuplicateCandidates(
  db: Database,
  workspaceId: string,
  dedupeKeys: string[],
  feedId: string | null,
) {
  return db
    .select({
      id: jobs.id,
      dedupeKey: jobs.dedupeKey,
      locationText: jobs.locationText,
    })
    .from(jobs)
    .where(
      and(
        eq(jobs.workspaceId, workspaceId),
        isNull(jobs.duplicateOfJobId),
        isNull(jobs.closedAt),
        sql`${jobs.dedupeKey} = any(${sql.param(dedupeKeys)}::text[])`,
        feedId === null ? undefined : sql`${jobs.feedId} is distinct from ${feedId}::uuid`,
      ),
    )
    .orderBy(asc(jobs.discoveredAt));
}

/** Jobs that a posting from this feed already repeats. */
export async function listOriginalsCopiedByFeed(
  db: Database,
  workspaceId: string,
  feedId: string,
): Promise<Set<string>> {
  const rows = await db
    .select({ originalId: jobs.duplicateOfJobId })
    .from(jobs)
    .where(
      and(
        eq(jobs.workspaceId, workspaceId),
        eq(jobs.feedId, feedId),
        isNotNull(jobs.duplicateOfJobId),
      ),
    );
  return new Set(rows.flatMap((row) => (row.originalId === null ? [] : [row.originalId])));
}

// --------------------------------------------------------------------- inbox

/** Everything the inbox filters on, without the long description. */
export async function listJobSummaries(db: Database, workspaceId: string) {
  return db
    .select({
      id: jobs.id,
      title: jobs.title,
      company: jobs.company,
      source: jobs.source,
      feedId: jobs.feedId,
      locationText: jobs.locationText,
      workMode: jobs.workMode,
      employmentType: jobs.employmentType,
      experienceMinYears: jobs.experienceMinYears,
      experienceMaxYears: jobs.experienceMaxYears,
      skillTags: jobs.skillTags,
      status: jobs.status,
      postedAt: jobs.postedAt,
      discoveredAt: jobs.discoveredAt,
      closedAt: jobs.closedAt,
      createdBy: jobs.createdBy,
      duplicateOfJobId: jobs.duplicateOfJobId,
    })
    .from(jobs)
    .where(eq(jobs.workspaceId, workspaceId))
    .orderBy(desc(sql`coalesce(${jobs.postedAt}, ${jobs.discoveredAt})`), asc(jobs.id));
}

export async function getJob(db: Database, workspaceId: string, id: string) {
  const rows = await db
    .select()
    .from(jobs)
    .where(and(eq(jobs.workspaceId, workspaceId), eq(jobs.id, id)))
    .limit(1);
  return rows[0] ?? null;
}

export async function findJobByUrl(db: Database, workspaceId: string, url: string) {
  const rows = await db
    .select()
    .from(jobs)
    .where(and(eq(jobs.workspaceId, workspaceId), eq(jobs.sourceUrl, url)))
    .limit(1);
  return rows[0] ?? null;
}

export async function listJobCopies(db: Database, workspaceId: string, jobId: string) {
  return db
    .select({ id: jobs.id, source: jobs.source, sourceUrl: jobs.sourceUrl })
    .from(jobs)
    .where(and(eq(jobs.workspaceId, workspaceId), eq(jobs.duplicateOfJobId, jobId)));
}

export async function createJob(db: Database, values: JobInsert) {
  const rows = await db.insert(jobs).values(values).returning();
  return rows[0] ?? null;
}

export async function jobHasApplication(db: Database, workspaceId: string, jobId: string) {
  const rows = await db
    .select({ id: applications.id })
    .from(applications)
    .where(and(eq(applications.workspaceId, workspaceId), eq(applications.jobId, jobId)))
    .limit(1);
  return rows.length > 0;
}

export async function deleteJob(db: Database, workspaceId: string, id: string): Promise<boolean> {
  const rows = await db
    .delete(jobs)
    .where(and(eq(jobs.workspaceId, workspaceId), eq(jobs.id, id)))
    .returning({ id: jobs.id });
  return rows.length > 0;
}

// --------------------------------------------------------------- preferences

export async function getJobPreferences(db: Database, workspaceId: string, profileId: string) {
  const rows = await db
    .select({
      targetTitles: jobPreferences.targetTitles,
      locations: jobPreferences.locations,
      workModes: jobPreferences.workModes,
    })
    .from(jobPreferences)
    .where(
      and(
        eq(jobPreferences.workspaceId, workspaceId),
        eq(jobPreferences.careerProfileId, profileId),
      ),
    )
    .limit(1);
  return rows[0] ?? null;
}

export async function saveJobPreferences(
  db: Database,
  workspaceId: string,
  profileId: string,
  values: JobPreferenceValues,
) {
  await db
    .insert(jobPreferences)
    .values({ workspaceId, careerProfileId: profileId, ...values })
    .onConflictDoUpdate({ target: jobPreferences.careerProfileId, set: values });
}
