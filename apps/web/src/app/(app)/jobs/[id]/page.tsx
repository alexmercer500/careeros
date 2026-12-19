import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  experienceLabel,
  shortDate,
  sourceLabel,
  WORK_MODE_LABEL,
} from "@/features/jobs/format";
import { JobActions } from "@/features/jobs/job-actions";
import { SkillMatch } from "@/features/jobs/skill-match";
import { getJobDetail, getSessionView } from "@/lib/api";

export const metadata = { title: "Job" };

const STATUS_LABEL: Record<string, string> = {
  new: "New",
  shortlisted: "Shortlisted",
  archived: "Not interested",
};

/** Links come from outside, so anything but a web address is not made clickable. */
const webLink = (url: string | null) => (url && /^https?:\/\//i.test(url) ? url : null);

export default async function JobPage({ params }: { params: Promise<{ id: string }> }) {
  if (!(await getSessionView())) redirect("/login");
  const job = await getJobDetail((await params).id);
  if (!job) notFound();

  const link = webLink(job.sourceUrl);
  const facts: [string, string][] = [
    ["Location", job.locationText ?? "Not stated"],
    ["Work mode", WORK_MODE_LABEL[job.workMode]],
    ["Experience", experienceLabel(job) ?? "Not stated"],
    ["Posted", job.postedAt ? shortDate(job.postedAt) : "Not stated"],
    ["Source", sourceLabel(job.source)],
  ];

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link href="/jobs" className="text-sm text-muted-foreground hover:underline">
        ← All jobs
      </Link>

      <div className="space-y-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{job.title}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm">
            {job.company}
            <Badge>{STATUS_LABEL[job.status] ?? job.status}</Badge>
            {job.closedAt ? (
              <Badge variant="warning">No longer listed since {shortDate(job.closedAt)}</Badge>
            ) : null}
          </p>
        </div>
        <div className="flex flex-wrap items-start gap-2">
          {link ? (
            <a
              href={link}
              target="_blank"
              rel="noreferrer"
              className={buttonVariants({ size: "sm" })}
            >
              Open original posting
            </a>
          ) : null}
          <JobActions
            id={job.id}
            title={job.title}
            status={job.status}
            canDelete={job.feedId === null}
          />
        </div>
      </div>

      <Card>
        <CardContent className="space-y-4 pt-5">
          <dl className="grid gap-3 sm:grid-cols-2">
            {facts.map(([label, value]) => (
              <div key={label}>
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="text-sm">{value}</dd>
              </div>
            ))}
          </dl>
          <SkillMatch skills={job.skills} />
          {job.copies.length > 0 ? (
            <p className="text-xs text-muted-foreground">
              Also listed on:{" "}
              {job.copies.map((copy, index) => (
                <span key={copy.id}>
                  {index > 0 ? ", " : ""}
                  <Link href={`/jobs/${copy.id}`} className="underline">
                    {sourceLabel(copy.source)}
                  </Link>
                </span>
              ))}
            </p>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Description</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="whitespace-pre-line break-words text-sm leading-relaxed">
            {job.description || "The posting has no description."}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
