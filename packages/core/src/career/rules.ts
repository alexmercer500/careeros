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
