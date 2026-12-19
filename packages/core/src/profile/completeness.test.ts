import { describe, expect, it } from "vitest";
import { profileCompleteness, type ProfileFacts } from "./completeness";

function makeProfile(overrides: Partial<ProfileFacts> = {}): ProfileFacts {
  return {
    fullName: "Test Person",
    headline: null,
    summary: null,
    phone: null,
    city: null,
    currentDesignation: null,
    currentCompany: null,
    totalExperienceMonths: null,
    noticePeriodDays: null,
    linkedinUrl: null,
    ...overrides,
  };
}

describe("profileCompleteness", () => {
  it("counts a single filled field out of ten", () => {
    const result = profileCompleteness(makeProfile());
    expect(result.total).toBe(10);
    expect(result.completed).toBe(1);
    expect(result.percent).toBe(10);
    expect(result.missing).toContain("Phone");
  });

  it("treats whitespace-only strings as missing", () => {
    const result = profileCompleteness(makeProfile({ fullName: "   " }));
    expect(result.completed).toBe(0);
    expect(result.missing).toContain("Full name");
  });

  it("counts zero as a present numeric value", () => {
    const result = profileCompleteness(makeProfile({ totalExperienceMonths: 0 }));
    expect(result.missing).not.toContain("Total experience");
  });

  it("reports 100% when every field is present", () => {
    const result = profileCompleteness(
      makeProfile({
        phone: "+91 90000 00000",
        city: "Pune",
        headline: "Product-minded Full Stack Engineer",
        summary: "Builds things.",
        currentDesignation: "Engineer",
        currentCompany: "Acme",
        totalExperienceMonths: 48,
        noticePeriodDays: 30,
        linkedinUrl: "https://linkedin.com/in/example",
      }),
    );
    expect(result.percent).toBe(100);
    expect(result.missing).toEqual([]);
  });
});
