import type { Pool } from "pg";
import {
  boardTokenGuesses,
  boardUrl,
  parseFeedReference,
  type FeedReference,
} from "@careeros/core";
import {
  createJobFeed,
  deleteJobFeed,
  getJobFeed,
  listJobFeeds,
  updateJobFeed,
  withTenantTx,
} from "@careeros/database/drizzle";
import {
  JOB_FEED_PROVIDERS,
  jobFeedCreateSchema,
  jobFeedLookupSchema,
  toFieldIssues,
} from "@careeros/validation";
import { ApiError } from "../errors";
import { previewBoard } from "../job-sources/boards";
import type { FetchLike } from "../job-sources/http";
import type { FeedQueue } from "../jobs/feed-queue";
import type { AuthContext } from "./context";
import { mapDbError } from "./db-errors";

const MAX_FEEDS = 60;
/** A request the worker has not picked up by then is no longer shown as running. */
const CHECKING_WINDOW_MS = 10 * 60_000;

interface FeedRow extends FeedReference {
  id: string;
  companyName: string;
  syncRequestedAt: Date | null;
  lastAttemptAt: Date | null;
  lastSyncedAt: Date | null;
  lastError: string | null;
}

function feedView(feed: FeedRow, openJobs: number) {
  const requested = feed.syncRequestedAt?.getTime() ?? 0;
  const checking =
    requested > (feed.lastAttemptAt?.getTime() ?? 0) &&
    Date.now() - requested < CHECKING_WINDOW_MS;
  return {
    id: feed.id,
    provider: feed.provider,
    companyName: feed.companyName,
    boardUrl: boardUrl(feed),
    lastSyncedAt: feed.lastSyncedAt,
    lastError: feed.lastError,
    checking,
    openJobs,
  };
}

export async function listFeeds(pool: Pool, context: AuthContext) {
  const feeds = await withTenantTx(pool, context.userId, (db) =>
    listJobFeeds(db, context.workspaceId),
  );
  return feeds.map((feed) => feedView(feed, feed.openJobs));
}

const boardKey = (ref: FeedReference) => `${ref.provider}:${ref.boardToken.toLowerCase()}`;

/** Finds public job boards for a careers link or a company name. */
export async function lookupFeeds(
  pool: Pool,
  context: AuthContext,
  input: unknown,
  fetchImpl: FetchLike,
) {
  const parsed = jobFeedLookupSchema.safeParse(input);
  if (!parsed.success) throw ApiError.validation(toFieldIssues(parsed.error));

  const exact = parseFeedReference(parsed.data.query);
  const references = exact
    ? [exact]
    : boardTokenGuesses(parsed.data.query).flatMap((boardToken) =>
        JOB_FEED_PROVIDERS.map((provider) => ({ provider, boardToken })),
      );

  const [feeds, previews] = await Promise.all([
    withTenantTx(pool, context.userId, (db) => listJobFeeds(db, context.workspaceId)),
    Promise.allSettled(references.map((ref) => previewBoard(ref, fetchImpl))),
  ]);
  const followed = new Set(feeds.map(boardKey));

  const candidates = references.flatMap((ref, index) => {
    const preview = previews[index]!;
    if (preview.status !== "fulfilled" || !preview.value) return [];
    return [
      {
        provider: ref.provider,
        boardToken: ref.boardToken,
        boardUrl: boardUrl(ref),
        followed: followed.has(boardKey(ref)),
        ...preview.value,
      },
    ];
  });
  if (candidates.length === 0 && previews.some((preview) => preview.status === "rejected")) {
    throw new ApiError(502, "job_board_unavailable", "The job boards could not be reached. Try again.");
  }
  return candidates.sort((a, b) => b.jobCount - a.jobCount);
}

export async function followCompany(
  pool: Pool,
  context: AuthContext,
  input: unknown,
  queue: FeedQueue,
) {
  const parsed = jobFeedCreateSchema.safeParse(input);
  if (!parsed.success) throw ApiError.validation(toFieldIssues(parsed.error));

  const { userId, workspaceId } = context;
  const feed = await withTenantTx(pool, userId, async (db) => {
    const existing = await listJobFeeds(db, workspaceId);
    if (existing.some((row) => boardKey(row) === boardKey(parsed.data))) {
      throw new ApiError(409, "already_following", "You already follow this company");
    }
    if (existing.length >= MAX_FEEDS) {
      throw new ApiError(409, "feed_limit", `You can follow up to ${MAX_FEEDS} companies`);
    }
    return createJobFeed(db, {
      workspaceId,
      createdBy: userId,
      syncRequestedAt: new Date(),
      ...parsed.data,
    });
  }).catch(mapDbError);
  if (!feed) throw new ApiError(500, "internal_error", "The company could not be saved");

  const target = { userId, workspaceId, feedId: feed.id };
  await queue.schedule(target);
  await queue.requestSync(target);
  return (await listFeeds(pool, context)).find((row) => row.id === feed.id);
}

export async function requestFeedSync(
  pool: Pool,
  context: AuthContext,
  feedId: string,
  queue: FeedQueue,
) {
  const { userId, workspaceId } = context;
  const feed = await withTenantTx(pool, userId, (db) =>
    updateJobFeed(db, workspaceId, feedId, { syncRequestedAt: new Date() }),
  );
  if (!feed) return null;

  const target = { userId, workspaceId, feedId };
  // Scheduling again is harmless and repairs a follow that was interrupted.
  await queue.schedule(target);
  await queue.requestSync(target);
  return (await listFeeds(pool, context)).find((row) => row.id === feedId) ?? null;
}

export async function unfollowCompany(
  pool: Pool,
  context: AuthContext,
  feedId: string,
  queue: FeedQueue,
): Promise<boolean> {
  const deleted = await withTenantTx(pool, context.userId, async (db) =>
    (await getJobFeed(db, context.workspaceId, feedId))
      ? deleteJobFeed(db, context.workspaceId, feedId)
      : false,
  );
  if (deleted) await queue.unschedule(feedId);
  return deleted;
}
