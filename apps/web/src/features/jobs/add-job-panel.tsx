"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { fieldError, recordPath, submitJson, type ApiIssue } from "@/features/career/client";
import { Field } from "@/features/career/forms";
import type { JobDetail } from "@/lib/job-types";
import { WORK_MODE_LABEL } from "./format";

interface AddResult {
  duplicate: boolean;
  /** The link itself is already saved, so it cannot be saved twice. */
  exact?: boolean;
  job: JobDetail;
}

export function AddJobPanel() {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [issues, setIssues] = useState<ApiIssue[] | undefined>();
  const [repeat, setRepeat] = useState<AddResult | null>(null);

  async function save(allowDuplicate: boolean) {
    if (!form.current) return;
    const data = new FormData(form.current);
    const text = (key: string) => String(data.get(key) ?? "");
    setBusy(true);
    setError(null);
    setIssues(undefined);
    setRepeat(null);
    const result = await submitJson<AddResult>("POST", recordPath("jobs"), {
      title: text("title"),
      company: text("company"),
      description: text("description"),
      sourceUrl: text("sourceUrl"),
      locationText: text("locationText"),
      workMode: text("workMode"),
      allowDuplicate,
    });
    setBusy(false);
    if (!result.ok || !result.data) {
      setIssues(result.issues);
      setError(result.message ?? "The job could not be saved.");
    } else if (result.data.duplicate) {
      setRepeat(result.data);
    } else {
      router.push(`/jobs/${result.data.job.id}`);
      router.refresh();
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void save(false);
  }

  function close() {
    setOpen(false);
    setError(null);
    setIssues(undefined);
    setRepeat(null);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Add a job yourself</CardTitle>
        <CardDescription>
          For jobs you find on LinkedIn, Naukri or anywhere else: copy the text and paste it here.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {open ? (
          <form
            ref={form}
            onSubmit={onSubmit}
            className="space-y-4"
            noValidate
            aria-label="Add a job"
          >
            <Field label="Job title" htmlFor="title" error={fieldError(issues, "title")}>
              <Input id="title" name="title" autoFocus />
            </Field>
            <Field label="Company" htmlFor="company" error={fieldError(issues, "company")}>
              <Input id="company" name="company" />
            </Field>
            <Field
              label="Link (optional)"
              htmlFor="sourceUrl"
              error={fieldError(issues, "sourceUrl")}
            >
              <Input id="sourceUrl" name="sourceUrl" type="url" placeholder="https://" />
            </Field>
            <Field
              label="Location (optional)"
              htmlFor="locationText"
              error={fieldError(issues, "locationText")}
            >
              <Input id="locationText" name="locationText" />
            </Field>
            <Field label="Work mode" htmlFor="workMode">
              <Select id="workMode" name="workMode" defaultValue="unspecified">
                {Object.entries(WORK_MODE_LABEL).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field
              label="Job description"
              htmlFor="description"
              error={fieldError(issues, "description")}
            >
              <Textarea id="description" name="description" rows={8} />
            </Field>

            {repeat ? (
              <div className="space-y-2 rounded-md border border-border p-3 text-sm" role="alert">
                <p>
                  {repeat.exact
                    ? "You already have the job at this link: "
                    : "You already have a similar job: "}
                  <Link href={`/jobs/${repeat.job.id}`} className="font-medium underline">
                    {repeat.job.title} at {repeat.job.company}
                  </Link>
                </p>
                {repeat.exact ? null : (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => void save(true)}
                  >
                    It is a different job, save it
                  </Button>
                )}
              </div>
            ) : null}
            {error ? (
              <p className="text-sm text-danger" role="alert">
                {error}
              </p>
            ) : null}
            <div className="flex gap-2">
              <Button type="submit" disabled={busy}>
                {busy ? "Saving…" : "Save job"}
              </Button>
              <Button variant="ghost" disabled={busy} onClick={close}>
                Cancel
              </Button>
            </div>
          </form>
        ) : (
          <Button variant="outline" onClick={() => setOpen(true)}>
            Paste a job
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
