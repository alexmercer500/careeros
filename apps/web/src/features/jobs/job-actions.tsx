"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { recordPath, submitJson } from "@/features/career/client";
import type { JobTriageStatus } from "@/lib/job-types";

const MOVES: { status: JobTriageStatus; label: string }[] = [
  { status: "shortlisted", label: "Shortlist" },
  { status: "archived", label: "Not interested" },
  { status: "new", label: "Move back to new" },
];

export function JobActions({
  id,
  title,
  status,
  canDelete = false,
}: {
  id: string;
  title: string;
  status: string;
  canDelete?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const disabled = busy || refreshing;

  async function move(next: JobTriageStatus) {
    setBusy(true);
    setError(null);
    const result = await submitJson("PATCH", recordPath("jobs", id), { status: next });
    setBusy(false);
    if (result.ok) startRefresh(() => router.refresh());
    else setError(result.message ?? "The job could not be moved.");
  }

  async function remove() {
    if (!window.confirm(`Delete "${title}"? This cannot be undone.`)) return;
    setBusy(true);
    setError(null);
    const result = await submitJson("DELETE", recordPath("jobs", id));
    setBusy(false);
    if (result.ok) {
      router.push("/jobs");
      router.refresh();
    } else {
      setError(result.message ?? "The job could not be deleted.");
    }
  }

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {MOVES.filter((action) => action.status !== status).map((action) => (
          <Button
            key={action.status}
            variant={action.status === "shortlisted" ? "outline" : "ghost"}
            size="sm"
            disabled={disabled}
            onClick={() => void move(action.status)}
            aria-label={`${action.label}: ${title}`}
          >
            {action.label}
          </Button>
        ))}
        {canDelete ? (
          <Button
            variant="ghost"
            size="sm"
            className="text-danger"
            disabled={disabled}
            onClick={() => void remove()}
          >
            Delete
          </Button>
        ) : null}
      </div>
      {error ? (
        <p className="mt-1 text-xs text-danger" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
