"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { recordPath, submitJson } from "@/features/career/client";
import { Field } from "@/features/career/forms";
import type { JobFeed, JobFeedCandidate } from "@/lib/job-types";
import { dateTime, sourceLabel } from "./format";

/** Companies hiring in India whose public boards answered on 19 December 2026. */
const SUGGESTIONS: [name: string, link: string][] = [
  ["Databricks", "https://job-boards.greenhouse.io/databricks"],
  ["Freshworks", "https://careers.smartrecruiters.com/Freshworks"],
  ["Groww", "https://job-boards.greenhouse.io/groww"],
  ["InMobi", "https://job-boards.greenhouse.io/inmobi"],
  ["Meesho", "https://jobs.lever.co/meesho"],
  ["MongoDB", "https://job-boards.greenhouse.io/mongodb"],
  ["Okta", "https://job-boards.greenhouse.io/okta"],
  ["Paytm", "https://jobs.lever.co/paytm"],
  ["Sarvam", "https://jobs.ashbyhq.com/sarvam"],
  ["Stripe", "https://job-boards.greenhouse.io/stripe"],
  ["Swiggy", "https://careers.smartrecruiters.com/swiggy"],
  ["Zeta", "https://jobs.lever.co/zeta"],
  ["Zscaler", "https://job-boards.greenhouse.io/zscaler"],
];

const isLink = (value: string) => /[/.]/.test(value.trim());

function candidateName(candidate: JobFeedCandidate, name: string): string {
  if (candidate.companyName) return candidate.companyName;
  if (name && !isLink(name)) return name.trim();
  return candidate.boardToken.charAt(0).toUpperCase() + candidate.boardToken.slice(1);
}

export function CompaniesPanel({ feeds }: { feeds: JobFeed[] }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [found, setFound] = useState<{ name: string; candidates: JobFeedCandidate[] } | null>(null);

  // The check runs in the background. Only this small list is polled; the page,
  // with every job on it, is reloaded once a company has finished.
  const pending = feeds.filter((feed) => feed.checking).length;
  useEffect(() => {
    if (pending === 0) return;
    const timer = window.setInterval(async () => {
      const response = await fetch("/api/v1/job-feeds").catch(() => null);
      if (!response?.ok) return;
      const body = (await response.json()) as { feeds: JobFeed[] };
      if (body.feeds.filter((feed) => feed.checking).length < pending) router.refresh();
    }, 3_000);
    return () => window.clearInterval(timer);
  }, [pending, router]);

  async function run(key: string, action: () => Promise<string | undefined>) {
    setBusy(key);
    setError(null);
    const message = await action();
    setBusy(null);
    if (message) setError(message);
    else router.refresh();
  }

  function lookup(name: string, link: string) {
    setFound(null);
    void run("lookup", async () => {
      const result = await submitJson<{ candidates: JobFeedCandidate[] }>(
        "POST",
        "/api/v1/job-feeds/lookup",
        { query: link },
      );
      if (!result.ok) return result.issues?.[0]?.message ?? result.message;
      setFound({ name, candidates: result.data?.candidates ?? [] });
    });
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    lookup(query, query);
  }

  const follow = (candidate: JobFeedCandidate, name: string) =>
    run(candidate.boardUrl, async () => {
      const result = await submitJson("POST", recordPath("job-feeds"), {
        provider: candidate.provider,
        boardToken: candidate.boardToken,
        companyName: candidateName(candidate, name),
      });
      if (!result.ok) return result.message;
      setFound(null);
      setQuery("");
    });

  const check = (feed: JobFeed) =>
    run(feed.id, async () => {
      const result = await submitJson("POST", `${recordPath("job-feeds", feed.id)}/sync`);
      return result.ok ? undefined : result.message;
    });

  const unfollow = (feed: JobFeed) => {
    const question =
      `Stop following ${feed.companyName}? Its new jobs leave your inbox. ` +
      "Jobs you shortlisted or marked not interested stay.";
    if (!window.confirm(question)) return;
    void run(feed.id, async () => {
      const result = await submitJson("DELETE", recordPath("job-feeds", feed.id));
      return result.ok ? undefined : result.message;
    });
  };

  const followed = new Set(feeds.map((feed) => feed.companyName.toLowerCase()));
  const suggestions = SUGGESTIONS.filter(([name]) => !followed.has(name.toLowerCase()));

  return (
    <Card>
      <CardHeader>
        <CardTitle>Companies you follow</CardTitle>
        <CardDescription>
          Checked once a day while CareerOS is running, through each company&apos;s public job list.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {feeds.length > 0 ? (
          <ul className="divide-y divide-border">
            {feeds.map((feed) => (
              <li key={feed.id} className="space-y-1 py-2.5 first:pt-0">
                <div className="flex items-baseline justify-between gap-3">
                  <a
                    href={feed.boardUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="min-w-0 truncate text-sm font-medium hover:underline"
                  >
                    {feed.companyName}
                  </a>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {feed.checking ? "Checking…" : `${feed.openJobs} open`}
                  </span>
                </div>
                {feed.lastError && !feed.checking ? (
                  <p className="text-xs text-danger">{feed.lastError}</p>
                ) : null}
                <div className="flex flex-wrap items-center justify-between gap-x-2">
                  <span className="text-xs text-muted-foreground">
                    {feed.lastSyncedAt ? `Updated ${dateTime(feed.lastSyncedAt)}` : "Not read yet"}
                  </span>
                  <span className="-mx-2 flex">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="px-2"
                      disabled={busy !== null || feed.checking}
                      onClick={() => void check(feed)}
                      aria-label={`Check ${feed.companyName} now`}
                    >
                      Check now
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="px-2"
                      disabled={busy !== null}
                      onClick={() => unfollow(feed)}
                      aria-label={`Unfollow ${feed.companyName}`}
                    >
                      Unfollow
                    </Button>
                  </span>
                </div>
              </li>
            ))}
          </ul>
        ) : null}

        <form onSubmit={onSubmit} noValidate aria-label="Follow a company">
          <Field
            label="Follow a company"
            htmlFor="company-query"
            hint="A name, or a careers link from Greenhouse, Lever, Ashby or SmartRecruiters."
          >
            <div className="flex gap-2">
              <Input
                id="company-query"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="e.g. Databricks"
              />
              <Button type="submit" disabled={busy !== null || query.trim().length < 2}>
                {busy === "lookup" ? "Looking…" : "Find"}
              </Button>
            </div>
          </Field>
        </form>

        <div aria-live="polite" className="space-y-2">
          {error ? <p className="text-sm text-danger">{error}</p> : null}
          {found?.candidates.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No public job list found. The company may use another system. You can still paste its
              jobs below.
            </p>
          ) : null}
          {found?.candidates.map((candidate) => (
            <div key={candidate.boardUrl} className="rounded-md border border-border p-3">
              <div className="flex items-center justify-between gap-3">
                <p className="min-w-0 truncate text-sm font-medium">
                  {candidateName(candidate, found.name)}
                </p>
                {candidate.followed ? (
                  <Badge variant="success">Following</Badge>
                ) : (
                  <Button
                    size="sm"
                    disabled={busy !== null}
                    onClick={() => void follow(candidate, found.name)}
                  >
                    {busy === candidate.boardUrl ? "Adding…" : "Follow"}
                  </Button>
                )}
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {candidate.jobCount} {candidate.jobCount === 1 ? "job" : "jobs"} on{" "}
                {sourceLabel(candidate.provider)}
                {candidate.sampleTitles.length > 0
                  ? `, such as ${candidate.sampleTitles.join("; ")}`
                  : ""}
              </p>
            </div>
          ))}
        </div>

        {suggestions.length > 0 ? (
          <div className="space-y-2">
            <p className="text-xs text-muted-foreground">Companies that list jobs in India:</p>
            <div className="flex flex-wrap gap-1.5">
              {suggestions.map(([name, link]) => (
                <button
                  key={name}
                  type="button"
                  disabled={busy !== null}
                  onClick={() => lookup(name, link)}
                  className="rounded-full border border-border px-2.5 py-1 text-xs hover:bg-accent disabled:opacity-50"
                >
                  {name}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
