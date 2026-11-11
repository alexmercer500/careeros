import { describe, expect, it } from "vitest";
import {
  achievementApprovalIssue,
  achievementVerificationIssue,
  canTransitionVerification,
  validateCertificationDates,
  validateEducationDates,
  validateExperienceDates,
  validateProjectDates,
} from "./rules";

describe("validateExperienceDates", () => {
  it("accepts a normal range", () => {
    expect(
      validateExperienceDates({ startDate: "2022-01-01", endDate: "2023-06-30", isCurrent: false }),
    ).toBeNull();
  });

  it("accepts an ongoing role without an end date", () => {
    expect(
      validateExperienceDates({ startDate: "2022-01-01", endDate: null, isCurrent: true }),
    ).toBeNull();
  });

  it("rejects a current role that has an end date", () => {
    expect(
      validateExperienceDates({ startDate: "2022-01-01", endDate: "2023-01-01", isCurrent: true }),
    ).toEqual({ field: "endDate", message: "A current role cannot have an end date" });
  });

  it("rejects an end date before the start date", () => {
    expect(
      validateExperienceDates({ startDate: "2023-01-01", endDate: "2022-01-01", isCurrent: false }),
    ).toEqual({ field: "endDate", message: "End date must be on or after the start date" });
  });

  it("allows the same day for start and end", () => {
    expect(
      validateExperienceDates({ startDate: "2023-01-01", endDate: "2023-01-01", isCurrent: false }),
    ).toBeNull();
  });
});

describe("validateProjectDates", () => {
  it("allows missing dates", () => {
    expect(validateProjectDates({ startDate: null, endDate: null })).toBeNull();
  });

  it("rejects inverted dates", () => {
    expect(validateProjectDates({ startDate: "2023-05-01", endDate: "2023-01-01" })).not.toBeNull();
  });
});

describe("validateEducationDates", () => {
  it("allows a single known date", () => {
    expect(validateEducationDates({ startDate: "2014-08-01", endDate: null })).toBeNull();
  });

  it("rejects an end before the start", () => {
    expect(validateEducationDates({ startDate: "2016-08-01", endDate: "2014-08-01" })).toEqual({
      field: "endDate",
      message: "End date must be on or after the start date",
    });
  });
});

describe("validateCertificationDates", () => {
  it("allows a non-expiring certification", () => {
    expect(validateCertificationDates({ issuedOn: "2023-01-01", expiresOn: null })).toBeNull();
  });

  it("rejects an expiry before the issue date", () => {
    expect(validateCertificationDates({ issuedOn: "2023-06-01", expiresOn: "2022-06-01" })).toEqual({
      field: "expiresOn",
      message: "Expiry must be on or after the issue date",
    });
  });
});

describe("achievement approval rules", () => {
  const base = {
    verification: "user_confirmed" as const,
    metricValue: null,
    evidenceUrl: null,
    evidenceNote: null,
  };

  it("allows approving a confirmed achievement without a metric", () => {
    expect(achievementApprovalIssue(base)).toBeNull();
  });

  it("blocks approval while evidence is still needed", () => {
    expect(achievementApprovalIssue({ ...base, verification: "needs_evidence" })).toEqual({
      field: "resumeApproved",
      message: "Verify the achievement before approving it for a resume",
    });
  });

  it("blocks approval of an excluded achievement", () => {
    expect(achievementApprovalIssue({ ...base, verification: "excluded" })).not.toBeNull();
  });

  it("blocks approval of a metric with no evidence", () => {
    expect(achievementApprovalIssue({ ...base, metricValue: 40 })).toEqual({
      field: "evidenceNote",
      message: "An achievement with a metric needs evidence before it can be approved",
    });
  });

  it("accepts a metric backed by a note or a URL", () => {
    expect(
      achievementApprovalIssue({ ...base, metricValue: 40, evidenceNote: "Manager review" }),
    ).toBeNull();
    expect(
      achievementApprovalIssue({
        ...base,
        metricValue: 40,
        evidenceUrl: "https://example.com/proof",
      }),
    ).toBeNull();
  });

  it("refuses to un-verify an approved achievement without removing approval", () => {
    expect(
      achievementVerificationIssue(
        { verification: "verified", resumeApproved: true },
        "needs_evidence",
      ),
    ).toEqual({
      field: "verification",
      message: 'Remove resume approval before moving this achievement to "needs_evidence"',
    });
  });

  it("allows the same move once approval is removed", () => {
    expect(
      achievementVerificationIssue(
        { verification: "verified", resumeApproved: false },
        "excluded",
      ),
    ).toBeNull();
  });
});

describe("verification transitions", () => {
  it("allows the documented forward path", () => {
    expect(canTransitionVerification("needs_evidence", "user_confirmed")).toBe(true);
    expect(canTransitionVerification("user_confirmed", "verified")).toBe(true);
  });

  it("never skips a step", () => {
    expect(canTransitionVerification("needs_evidence", "verified")).toBe(false);
  });

  it("allows excluding at any point", () => {
    for (const from of ["needs_evidence", "user_confirmed", "verified"] as const) {
      expect(canTransitionVerification(from, "excluded")).toBe(true);
    }
  });

  it("allows re-opening an excluded fact", () => {
    expect(canTransitionVerification("excluded", "needs_evidence")).toBe(true);
  });

  it("does not allow downgrading a verified fact to user_confirmed", () => {
    expect(canTransitionVerification("verified", "user_confirmed")).toBe(false);
  });

  it("treats a no-op as valid", () => {
    expect(canTransitionVerification("verified", "verified")).toBe(true);
  });
});
