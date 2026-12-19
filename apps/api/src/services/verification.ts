import {
  changesFacts,
  editedVerificationIssue,
  initialVerificationIssue,
  verificationAfterEdit,
  verificationTransitionIssue,
  type CareerRecordKind,
  type RuleIssue,
  type VerificationStatus,
} from "@careeros/core";
import { ApiError } from "../errors";

export function ruleError(rule: RuleIssue): ApiError {
  return ApiError.validation([{ path: [rule.field], message: rule.message }]);
}

/** Rejects a new record that claims to be verified already. */
export function assertInitialVerification(status: VerificationStatus): void {
  const rule = initialVerificationIssue(status);
  if (rule) throw ruleError(rule);
}

/**
 * The verification status an update must store. Editing a reviewed fact drops
 * its review even when the caller does not mention verification at all.
 */
export function nextVerification(
  kind: CareerRecordKind,
  current: { verification: VerificationStatus },
  patch: { verification?: VerificationStatus },
): VerificationStatus {
  const requested = patch.verification;

  if (changesFacts(current, patch)) {
    if (requested === undefined) return verificationAfterEdit(kind, current.verification);
    const rule = editedVerificationIssue(kind, current.verification, requested);
    if (rule) throw ruleError(rule);
    return requested;
  }

  if (requested === undefined) return current.verification;
  const rule = verificationTransitionIssue(current.verification, requested);
  if (rule) throw ruleError(rule);
  return requested;
}
