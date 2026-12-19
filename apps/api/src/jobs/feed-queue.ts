import type { Pool } from "pg";
import type { FetchLike } from "../job-sources/http";
import { syncFeed, type FeedTarget } from "../services/job-sync";

/** How the API asks for company checks, without knowing about pg-boss. */
export interface FeedQueue {
  requestSync(target: FeedTarget): Promise<void>;
  schedule(target: FeedTarget): Promise<void>;
  unschedule(feedId: string): Promise<void>;
}

/** Runs each check immediately and schedules nothing. */
export function inlineFeedQueue(pool: Pool, fetchImpl: FetchLike): FeedQueue {
  return {
    async requestSync(target) {
      await syncFeed(pool, target, fetchImpl);
    },
    async schedule() {},
    async unschedule() {},
  };
}

/** Once a day around 01:00 UTC (06:30 IST), spread out so feeds do not all run at once. */
export function dailyCron(feedId: string): string {
  return `${Number.parseInt(feedId.slice(0, 8), 16) % 60} 1 * * *`;
}
