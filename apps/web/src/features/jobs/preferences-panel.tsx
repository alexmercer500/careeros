"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { fieldError, lines, submitJson, type ApiIssue } from "@/features/career/client";
import { Field } from "@/features/career/forms";
import type { JobPreferences } from "@/lib/job-types";
import { WORK_MODE_LABEL } from "./format";

const MODES = ["onsite", "hybrid", "remote"] as const;

export function PreferencesPanel({ preferences }: { preferences: JobPreferences }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [issues, setIssues] = useState<ApiIssue[] | undefined>();
  const [message, setMessage] = useState<{ text: string; failed: boolean } | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setMessage(null);
    const result = await submitJson("PUT", "/api/v1/job-preferences", {
      targetTitles: lines(String(data.get("targetTitles"))),
      locations: lines(String(data.get("locations"))),
      workModes: data.getAll("workModes"),
    });
    setBusy(false);
    setIssues(result.issues);
    setMessage(
      result.ok
        ? { text: "Saved.", failed: false }
        : { text: result.message ?? "Could not save.", failed: true },
    );
    if (result.ok) router.refresh();
  }

  const years = preferences.experienceYears;

  return (
    <Card>
      <CardHeader>
        <CardTitle>What you want</CardTitle>
        <CardDescription>Decides which new jobs appear under &quot;Matches&quot;.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-4" noValidate aria-label="Job preferences">
          <Field
            label="Roles"
            htmlFor="targetTitles"
            hint="One per line. Seniority words are ignored."
            error={fieldError(issues, "targetTitles")}
          >
            <Textarea
              id="targetTitles"
              name="targetTitles"
              rows={3}
              placeholder={"Frontend Engineer\nFull Stack Engineer"}
              defaultValue={preferences.targetTitles.join("\n")}
            />
          </Field>
          <Field
            label="Locations"
            htmlFor="locations"
            hint="One per line. Remote jobs open to any country are always included."
            error={fieldError(issues, "locations")}
          >
            <Textarea
              id="locations"
              name="locations"
              rows={3}
              placeholder={"Bengaluru\nPune"}
              defaultValue={preferences.locations.join("\n")}
            />
          </Field>
          <fieldset className="space-y-1.5">
            <legend className="text-sm font-medium">Work mode</legend>
            <div className="flex flex-wrap gap-4">
              {MODES.map((mode) => (
                <label key={mode} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    name="workModes"
                    value={mode}
                    defaultChecked={preferences.workModes.includes(mode)}
                  />
                  {WORK_MODE_LABEL[mode]}
                </label>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              Leave all empty to accept any. Jobs that do not state it are kept.
            </p>
          </fieldset>
          <p className="text-xs text-muted-foreground">
            {years === null
              ? "Your total experience is not set, so jobs are not filtered by it. "
              : `You have ${years} years of experience, so jobs asking for more than ${Math.floor(years + 1)} are left out. `}
            <Link href="/career" className="underline">
              Edit experience and skills
            </Link>
          </p>
          <div className="flex items-center gap-3">
            <Button type="submit" disabled={busy}>
              {busy ? "Saving…" : "Save"}
            </Button>
            <span
              role="status"
              className={`text-sm ${message?.failed ? "text-danger" : "text-muted-foreground"}`}
            >
              {message?.text}
            </span>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
