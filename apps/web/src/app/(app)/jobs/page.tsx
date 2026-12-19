import Form from "next/form";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { AddJobPanel } from "@/features/jobs/add-job-panel";
import { CompaniesPanel } from "@/features/jobs/companies-panel";
import {
  experienceLabel,
  shortDate,
  sourceLabel,
  WORK_MODE_LABEL,
} from "@/features/jobs/format";
import { JobActions } from "@/features/jobs/job-actions";
import { PreferencesPanel } from "@/features/jobs/preferences-panel";
import { SkillMatch } from "@/features/jobs/skill-match";
import { getJobFeeds, getJobInbox, getJobPreferences, getSessionView } from "@/lib/api";
import type { JobInbox, JobSummary } from "@/lib/job-types";

export const metadata = { title: "Jobs" };

const TABS = [
  { key: "matches", label: "Matches", status: "new", view: "matches" },
  { key: "new", label: "All new", status: "new", view: "all" },
  { key: "shortlisted", label: "Shortlisted", status: "shortlisted", view: "all" },
  { key: "archived", label: "Not interested", status: "archived", view: "all" },
] as const;

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

type Params = Record<string, string | string[] | undefined>;

/** Reads only known values, so an edited address cannot break the page. */
function readFilters(params: Params) {
  const one = (key: string) => {
    const value = params[key];
    return typeof value === "string" ? value : "";
  };
  const feed = one("feed");
  const page = Number(one("page"));
  return {
    tab: TABS.find((tab) => tab.key === one("tab")) ?? TABS[0],
    q: one("q").slice(0, 200),
    feed: UUID.test(feed) ? feed : "",
    sort: one("sort") === "skills" ? "skills" : "newest",
    page: Number.isInteger(page) && page > 0 && page <= 10_000 ? page : 1,
  };
}

type Filters = ReturnType<typeof readFilters>;

function hrefFor(filters: Filters, change: { tab?: string; page?: number }): string {
  const query = new URLSearchParams({ tab: change.tab ?? filters.tab.key });
  if (filters.q) query.set("q", filters.q);
  if (filters.feed) query.set("feed", filters.feed);
  if (filters.sort === "skills") query.set("sort", "skills");
  if (change.page && change.page > 1) query.set("page", String(change.page));
  return `/jobs?${query}`;
}

export default async function JobsPage({ searchParams }: { searchParams: Promise<Params> }) {
  if (!(await getSessionView())) redirect("/login");

  const filters = readFilters(await searchParams);
  const query = new URLSearchParams({
    status: filters.tab.status,
    view: filters.tab.view,
    sort: filters.sort,
    page: String(filters.page),
  });
  if (filters.q) query.set("q", filters.q);
  if (filters.feed) query.set("feed", filters.feed);

  const [inbox, feeds, preferences] = await Promise.all([
    getJobInbox(query),
    getJobFeeds(),
    getJobPreferences(),
  ]);
  const filtered = filters.q !== "" || filters.feed !== "";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Jobs</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          New openings from companies you follow, plus any you add yourself.
        </p>
      </div>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <section className="min-w-0 space-y-4" aria-label="Job list">
          <nav className="flex flex-wrap gap-1 border-b border-border" aria-label="Job lists">
            {TABS.map((tab) => {
              const active = tab.key === filters.tab.key;
              return (
                <Link
                  key={tab.key}
                  prefetch={false}
                  href={hrefFor(filters, { tab: tab.key })}
                  aria-current={active ? "page" : undefined}
                  className={`-mb-px border-b-2 px-3 py-2 text-sm ${
                    active
                      ? "border-primary font-medium"
                      : "border-transparent text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {tab.label} <span className="text-xs">({inbox.counts[tab.key]})</span>
                </Link>
              );
            })}
          </nav>

          <Form action="/jobs" className="flex flex-wrap gap-2" aria-label="Filter jobs">
            <input type="hidden" name="tab" value={filters.tab.key} />
            <Input
              key={`q-${filters.q}`}
              name="q"
              type="search"
              defaultValue={filters.q}
              placeholder="Search title, company, place or skill"
              aria-label="Search jobs"
              className="min-w-48 flex-1"
            />
            <Select
              key={`feed-${filters.feed}`}
              name="feed"
              defaultValue={filters.feed}
              aria-label="Company"
              className="w-auto"
            >
              <option value="">All companies</option>
              {feeds.map((feed) => (
                <option key={feed.id} value={feed.id}>
                  {feed.companyName}
                </option>
              ))}
            </Select>
            <Select
              key={`sort-${filters.sort}`}
              name="sort"
              defaultValue={filters.sort}
              aria-label="Sort"
              className="w-auto"
            >
              <option value="newest">Newest first</option>
              <option value="skills">Best skill match first</option>
            </Select>
            <Button type="submit" variant="outline">
              Apply
            </Button>
          </Form>

          {inbox.jobs.length > 0 ? (
            <>
              <p className="text-xs text-muted-foreground">
                {inbox.total} {inbox.total === 1 ? "job" : "jobs"}
                {inbox.pages > 1 ? `, page ${inbox.page} of ${inbox.pages}` : ""}
              </p>
              <ul className="space-y-3">
                {inbox.jobs.map((job) => (
                  <JobCard key={job.id} job={job} />
                ))}
              </ul>
              {inbox.pages > 1 ? (
                <nav className="flex justify-between text-sm" aria-label="Pages">
                  {inbox.page > 1 ? (
                    <Link
                      prefetch={false}
                      className="underline"
                      href={hrefFor(filters, { page: inbox.page - 1 })}
                    >
                      Previous
                    </Link>
                  ) : (
                    <span />
                  )}
                  {inbox.page < inbox.pages ? (
                    <Link
                      prefetch={false}
                      className="underline"
                      href={hrefFor(filters, { page: inbox.page + 1 })}
                    >
                      Next
                    </Link>
                  ) : null}
                </nav>
              ) : null}
            </>
          ) : (
            <Card>
              <CardContent className="pt-5 text-sm text-muted-foreground">
                <EmptyMessage
                  filters={filters}
                  filtered={filtered}
                  counts={inbox.counts}
                  hasFeeds={feeds.length > 0}
                  checking={feeds.some((feed) => feed.checking)}
                />
              </CardContent>
            </Card>
          )}
        </section>

        <aside
          className={`space-y-4 ${feeds.length === 0 ? "order-first xl:order-none" : ""}`}
          aria-label="Job sources and preferences"
        >
          <CompaniesPanel feeds={feeds} />
          <PreferencesPanel preferences={preferences} />
          <AddJobPanel />
        </aside>
      </div>
    </div>
  );
}

function EmptyMessage({
  filters,
  filtered,
  counts,
  hasFeeds,
  checking,
}: {
  filters: Filters;
  filtered: boolean;
  counts: JobInbox["counts"];
  hasFeeds: boolean;
  checking: boolean;
}) {
  if (checking) return <p>Reading the job list. Jobs will appear here shortly.</p>;
  if (filtered) {
    return (
      <p>
        No job fits this search.{" "}
        <Link href={`/jobs?tab=${filters.tab.key}`} className="underline">
          Clear it
        </Link>
      </p>
    );
  }
  if (filters.tab.key === "shortlisted") return <p>Jobs you shortlist are kept here.</p>;
  if (filters.tab.key === "archived") return <p>Jobs you are not interested in are kept here.</p>;
  if (filters.tab.key === "matches" && counts.new > 0) {
    return (
      <p>
        None of the {counts.new} new jobs fit what you want.{" "}
        <Link href="/jobs?tab=new" className="underline">
          See them all
        </Link>{" "}
        or widen your roles and locations.
      </p>
    );
  }
  return hasFeeds ? (
    <p>No new jobs right now. The companies you follow are checked once a day.</p>
  ) : (
    <p>Follow a company or paste a job to get started.</p>
  );
}

function JobCard({ job }: { job: JobSummary }) {
  const facts = [
    job.locationText,
    job.workMode === "unspecified" ? null : WORK_MODE_LABEL[job.workMode],
    experienceLabel(job),
    job.postedAt ? `Posted ${shortDate(job.postedAt)}` : `Added ${shortDate(job.discoveredAt)}`,
    job.addedByYou ? sourceLabel(job.source) : null,
  ].filter(Boolean);

  return (
    <li className="space-y-3 rounded-[var(--radius-card)] border border-border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-72">
          <h2 className="text-base font-semibold leading-snug">
            <Link href={`/jobs/${job.id}`} prefetch={false} className="hover:underline">
              {job.title}
            </Link>
          </h2>
          <p className="mt-0.5 text-sm">
            {job.company}
            {job.closedAt ? (
              <Badge variant="warning" className="ml-2">
                No longer listed
              </Badge>
            ) : null}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">{facts.join(" · ")}</p>
        </div>
        <JobActions id={job.id} title={job.title} status={job.status} />
      </div>
      <SkillMatch skills={job.skills} limit={8} />
    </li>
  );
}
