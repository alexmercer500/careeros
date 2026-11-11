import { describe, expect, it } from "vitest";
import {
  canTransitionVerification,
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
