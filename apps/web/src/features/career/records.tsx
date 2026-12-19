"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { VerificationStatus } from "@/lib/career-types";
import { recordPath, submitJson } from "./client";

export const VERIFICATION_LABEL: Record<VerificationStatus, string> = {
  verified: "Verified",
  user_confirmed: "Confirmed by you",
  needs_evidence: "Needs evidence",
  excluded: "Excluded",
};

const VERIFICATION_VARIANT: Record<
  VerificationStatus,
  "success" | "info" | "warning" | "muted"
> = {
  verified: "success",
  user_confirmed: "info",
  needs_evidence: "warning",
  excluded: "muted",
};

const TRANSITIONS: Record<VerificationStatus, { label: string; next: VerificationStatus }[]> = {
  needs_evidence: [
    { label: "Confirm", next: "user_confirmed" },
    { label: "Exclude", next: "excluded" },
  ],
  user_confirmed: [
    { label: "Verify", next: "verified" },
    { label: "Needs evidence", next: "needs_evidence" },
    { label: "Exclude", next: "excluded" },
  ],
  verified: [{ label: "Exclude", next: "excluded" }],
  excluded: [{ label: "Reopen", next: "needs_evidence" }],
};

export function VerificationBadge({ status }: { status: VerificationStatus }) {
  return <Badge variant={VERIFICATION_VARIANT[status]}>{VERIFICATION_LABEL[status]}</Badge>;
}

export function VerificationActions({
  collection,
  id,
  verification,
}: {
  collection: string;
  id: string;
  verification: VerificationStatus;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function move(next: VerificationStatus) {
    setBusy(true);
    const result = await submitJson("PATCH", recordPath(collection, id), { verification: next });
    setBusy(false);
    if (!result.ok) {
      window.alert(result.message ?? "Could not update the verification status.");
      return;
    }
    router.refresh();
  }

  return (
    <>
      {TRANSITIONS[verification].map((action) => (
        <Button
          key={action.next}
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => move(action.next)}
        >
          {action.label}
        </Button>
      ))}
    </>
  );
}

const LINKED_RECORDS: Record<string, string> = {
  experiences: "projects and achievements",
  projects: "achievements",
};

export function DeleteButton({ collection, id }: { collection: string; id: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function remove() {
    const linked = LINKED_RECORDS[collection];
    const effect = linked ? ` Linked ${linked} are kept but will need confirming again.` : "";
    if (!window.confirm(`Delete this record? This cannot be undone.${effect}`)) return;
    setBusy(true);
    const result = await submitJson("DELETE", recordPath(collection, id));
    setBusy(false);
    if (!result.ok) {
      window.alert(result.message ?? "Could not delete the record.");
      return;
    }
    router.refresh();
  }

  return (
    <Button size="sm" variant="ghost" disabled={busy} onClick={remove}>
      Delete
    </Button>
  );
}

export function Section({
  title,
  description,
  count,
  emptyText,
  addLabel,
  onAdd,
  children,
}: {
  title: string;
  description: string;
  count: number;
  emptyText: string;
  addLabel: string;
  onAdd: () => void;
  children: ReactNode;
}) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
        </div>
        <Button size="sm" onClick={onAdd}>
          {addLabel}
        </Button>
      </div>

      {count === 0 ? (
        <p className="rounded-[var(--radius-card)] border border-dashed border-border px-4 py-6 text-sm text-muted-foreground">
          {emptyText}
        </p>
      ) : null}

      {children}
    </div>
  );
}

export function RecordCard({
  title,
  subtitle,
  badges,
  details,
  actions,
}: {
  title: string;
  subtitle?: string;
  badges?: ReactNode;
  details?: ReactNode;
  actions: ReactNode;
}) {
  return (
    <div className="rounded-[var(--radius-card)] border border-border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold">{title}</h3>
          {subtitle ? (
            <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">{badges}</div>
      </div>

      {details ? <div className="mt-3 space-y-1 text-sm">{details}</div> : null}

      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3">
        {actions}
      </div>
    </div>
  );
}

export function formatMonth(date: string | null): string {
  if (!date) return "";
  const parsed = new Date(`${date.slice(0, 10)}T00:00:00Z`);
  return parsed.toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
}

export function formatRange(start: string | null, end: string | null): string {
  if (!start && !end) return "";
  const from = formatMonth(start);
  const to = end ? formatMonth(end) : "Present";
  return from ? `${from} – ${to}` : to;
}
