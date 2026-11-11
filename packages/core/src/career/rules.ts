import type { VerificationStatus } from "@careeros/validation";

export type { VerificationStatus };

export interface RuleIssue {
  field: string;
  message: string;
}

/**
 * Date sanity for employment records. Mirrors the database CHECK constraints so
 * the API can return a field-level 400 instead of a raw SQLSTATE.
 */
export function validateExperienceDates(input: {
  startDate: string;
  endDate: string | null;
  isCurrent: boolean;
}): RuleIssue | null {
  if (input.isCurrent && input.endDate) {
    return { field: "endDate", message: "A current role cannot have an end date" };
  }

  if (input.endDate && input.endDate < input.startDate) {
    return { field: "endDate", message: "End date must be on or after the start date" };
  }

  return null;
}

/** Project dates are both optional; only ordering is checked. */
export function validateProjectDates(input: {
  startDate: string | null;
  endDate: string | null;
}): RuleIssue | null {
  if (input.startDate && input.endDate && input.endDate < input.startDate) {
    return { field: "endDate", message: "End date must be on or after the start date" };
  }
  return null;
}

/** Education dates are optional; only ordering is checked. */
export function validateEducationDates(input: {
  startDate: string | null;
  endDate: string | null;
}): RuleIssue | null {
  if (input.startDate && input.endDate && input.endDate < input.startDate) {
    return { field: "endDate", message: "End date must be on or after the start date" };
  }
  return null;
}

/** A certification cannot expire before it was issued. */
export function validateCertificationDates(input: {
  issuedOn: string | null;
  expiresOn: string | null;
}): RuleIssue | null {
  if (input.issuedOn && input.expiresOn && input.expiresOn < input.issuedOn) {
    return { field: "expiresOn", message: "Expiry must be on or after the issue date" };
  }
  return null;
}

/**
 * Allowed verification transitions. Verification is a user action; AI never
 * performs it, and a status never jumps a step.
 */
const TRANSITIONS: Record<VerificationStatus, VerificationStatus[]> = {
  needs_evidence: ["user_confirmed", "excluded"],
  user_confirmed: ["verified", "excluded", "needs_evidence"],
  verified: ["excluded"],
  excluded: ["needs_evidence"],
};

export function canTransitionVerification(
  from: VerificationStatus,
  to: VerificationStatus,
): boolean {
  if (from === to) return true;
  return TRANSITIONS[from]?.includes(to) ?? false;
}

export function verificationTransitionIssue(
  from: VerificationStatus,
  to: VerificationStatus,
): RuleIssue | null {
  if (canTransitionVerification(from, to)) return null;
  return {
    field: "verification",
    message: `Cannot move verification from "${from}" to "${to}"`,
  };
}

export interface AchievementApprovalInput {
  verification: VerificationStatus;
  metricValue: number | null;
  evidenceUrl: string | null;
  evidenceNote: string | null;
}

/**
 * Mirrors the `achievements_approval_chk` and `achievements_metric_chk` database
 * constraints: an unverified, excluded, or evidence-free metric can never be
 * approved for a resume.
 */
export function achievementApprovalIssue(
  input: AchievementApprovalInput,
): RuleIssue | null {
  if (input.verification === "needs_evidence") {
    return {
      field: "resumeApproved",
      message: "Verify the achievement before approving it for a resume",
    };
  }

  if (input.verification === "excluded") {
    return {
      field: "resumeApproved",
      message: "An excluded achievement cannot be approved for a resume",
    };
  }

  if (input.metricValue !== null && !input.evidenceUrl && !input.evidenceNote) {
    return {
      field: "evidenceNote",
      message: "An achievement with a metric needs evidence before it can be approved",
    };
  }

  return null;
}

/**
 * Approval is only valid while the fact is verified. Moving an approved
 * achievement back to `needs_evidence`/`excluded` requires removing approval
 * first, which matches the database CHECK.
 */
export function achievementVerificationIssue(
  current: { verification: VerificationStatus; resumeApproved: boolean },
  next: VerificationStatus,
): RuleIssue | null {
  if (current.resumeApproved && (next === "needs_evidence" || next === "excluded")) {
    return {
      field: "verification",
      message: `Remove resume approval before moving this achievement to "${next}"`,
    };
  }

  return verificationTransitionIssue(current.verification, next);
}
