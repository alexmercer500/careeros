import { createHash } from "node:crypto";
import type { Pool } from "pg";
import {
  extractSkillTags,
  jobDedupeKey,
  parseExperience,
  sameJobLocation,
} from "@careeros/core";
import {
  closeJobs,
  getJobFeed,
  insertJobs,
  listDuplicateCandidates,
  listFeedExternalIds,
  listJobsForSync,
  listOriginalsCopiedByFeed,
  lockJobFeed,
  updateJob,
  updateJobFeed,
  withTenantTx,
  type Database,
  type JobInsert,
} from "@careeros/database/drizzle";
import { fetchBoard, type BoardResult, type Posting } from "../job-sources/boards";
import { FeedError, type FetchLike } from "../job-sources/http";

/** Carried in queue payloads; access is re-checked by RLS on every run. */
export interface FeedTarget {
  userId: string;
  workspaceId: string;
  feedId: string;
}

export type SyncOutcome =
  | { status: "gone" }
  | { status: "failed"; retryable: boolean }
  | { status: "synced"; added: number; closed: number; remaining: number };

/** Everything derived from a description, shared by feeds and pasted jobs. */
export function describeJob(title: string, description: string) {
  const experience = parseExperience(description);
  return {
    description,
    descriptionHash: createHash("sha256").update(description).digest("hex"),
    experienceMinYears: experience.min === null ? null : String(experience.min),
    experienceMaxYears: experience.max === null ? null : String(experience.max),
    skillTags: extractSkillTags(`${title}\n${description}`),
  };
}

function uniqueUrls(postings: Posting[]): Map<string, string | null> {
  const seen = new Set<string>();
  const urls = new Map<string, string | null>();
  for (const posting of postings) {
    let url = posting.url;
    // Some boards point every posting at one page; the id keeps links distinct.
    if (url && seen.has(url)) url = `${url}#${posting.externalId}`;
    if (url) seen.add(url);
    urls.set(posting.externalId, url);
  }
  return urls;
}

async function flagDuplicates(
  db: Database,
  workspaceId: string,
  feedId: string,
  inserted: Awaited<ReturnType<typeof insertJobs>>,
) {
  const keys = [...new Set(inserted.flatMap((job) => (job.dedupeKey ? [job.dedupeKey] : [])))];
  if (keys.length === 0) return;
  const candidates = await listDuplicateCandidates(db, workspaceId, keys, feedId);
  // One stored job stands for at most one posting of a board, so two separate
  // openings with the same title are never folded into one.
  const used = await listOriginalsCopiedByFeed(db, workspaceId, feedId);

  for (const job of inserted) {
    const original = candidates.find(
      (candidate) =>
        !used.has(candidate.id) &&
        candidate.dedupeKey === job.dedupeKey &&
        sameJobLocation(candidate.locationText, job.locationText),
    );
    if (!original) continue;
    used.add(original.id);
    await updateJob(db, workspaceId, job.id, { duplicateOfJobId: original.id });
  }
}

async function storeBoard(
  db: Database,
  target: FeedTarget,
  board: BoardResult,
  now: Date,
): Promise<SyncOutcome> {
  const { workspaceId, feedId } = target;
  const feed = await lockJobFeed(db, workspaceId, feedId);
  if (!feed) return { status: "gone" };

  const postings = [...new Map(board.postings.map((job) => [job.externalId, job])).values()];
  const urls = uniqueUrls(postings);
  const stored = await listJobsForSync(
    db,
    workspaceId,
    feedId,
    feed.provider,
    postings.map((posting) => posting.externalId),
    [...urls.values()].filter((url) => url !== null),
  );
  const byId = new Map(
    stored.flatMap((job) =>
      job.source === feed.provider && job.externalId ? [[job.externalId, job] as const] : [],
    ),
  );
  const byUrl = new Map(
    stored.flatMap((job) => (job.sourceUrl ? [[job.sourceUrl, job] as const] : [])),
  );

  const additions: JobInsert[] = [];
  for (const posting of postings) {
    const url = urls.get(posting.externalId) ?? null;
    const known = byId.get(posting.externalId) ?? (url ? byUrl.get(url) : undefined);
    const facts = {
      title: posting.title,
      company: feed.companyName,
      locationText: posting.locationText,
      workMode: posting.workMode,
      dedupeKey: jobDedupeKey(feed.companyName, posting.title),
    };

    if (!known) {
      if (posting.description === null) continue;
      additions.push({
        workspaceId,
        feedId,
        source: feed.provider,
        externalId: posting.externalId,
        sourceUrl: url,
        employmentType: posting.employmentType,
        postedAt: posting.postedAt,
        discoveredAt: now,
        ...facts,
        ...describeJob(posting.title, posting.description),
      });
      continue;
    }

    const described =
      posting.description === null ? null : describeJob(posting.title, posting.description);
    const changed =
      known.feedId !== feedId ||
      known.externalId !== posting.externalId ||
      known.closedAt !== null ||
      known.title !== facts.title ||
      known.company !== facts.company ||
      known.locationText !== facts.locationText ||
      known.workMode !== facts.workMode ||
      (described !== null && described.descriptionHash !== known.descriptionHash);
    if (changed) {
      await updateJob(db, workspaceId, known.id, {
        feedId,
        source: feed.provider,
        externalId: posting.externalId,
        closedAt: null,
        ...facts,
        ...described,
      });
    }
  }

  const inserted = await insertJobs(db, additions);
  await flagDuplicates(db, workspaceId, feedId, inserted);

  const closed = stored.filter(
    (job) =>
      job.feedId === feedId &&
      job.closedAt === null &&
      job.externalId !== null &&
      !board.listedIds.has(job.externalId),
  );
  await closeJobs(
    db,
    workspaceId,
    closed.map((job) => job.id),
    now,
  );

  await updateJobFeed(db, workspaceId, feedId, {
    lastAttemptAt: now,
    lastSyncedAt: now,
    lastError: null,
  });
  return {
    status: "synced",
    added: inserted.length,
    closed: closed.length,
    remaining: board.remaining,
  };
}

/**
 * Checks one company's board and stores what changed.
 *
 * The network call happens outside any transaction. A failed or partial fetch
 * never closes jobs: only a board that answered in full can do that.
 */
export async function syncFeed(
  pool: Pool,
  target: FeedTarget,
  fetchImpl: FetchLike = fetch,
): Promise<SyncOutcome> {
  const { userId, workspaceId, feedId } = target;

  const known = await withTenantTx(pool, userId, async (db) => {
    const feed = await getJobFeed(db, workspaceId, feedId);
    return feed && { feed, ids: await listFeedExternalIds(db, workspaceId, feedId) };
  });
  if (!known) return { status: "gone" };

  let board: BoardResult;
  try {
    board = await fetchBoard(known.feed, { fetchImpl, knownIds: new Set(known.ids) });
  } catch (error) {
    if (!(error instanceof FeedError)) throw error;
    await withTenantTx(pool, userId, (db) =>
      updateJobFeed(db, workspaceId, feedId, {
        lastAttemptAt: new Date(),
        lastError: error.message,
      }),
    );
    return { status: "failed", retryable: error.kind === "unavailable" };
  }

  return withTenantTx(pool, userId, (db) => storeBoard(db, target, board, new Date()));
}
