import { describe, expect, it } from "vitest";
import {
  jobDedupeKey,
  locationMatches,
  matchesPreferences,
  parseExperience,
  sameJobLocation,
  titleMatches,
} from "./matching";
import { canonicalSkill, compareSkills, extractSkillTags, skillOverlap } from "./skills";
import {
  boardTokenGuesses,
  canonicalJobUrl,
  parseFeedReference,
  sourceFromUrl,
} from "./sources";
import { decodeEntities, htmlToText } from "./text";

describe("htmlToText", () => {
  it("keeps structure and drops markup, scripts and NUL", () => {
    expect(
      htmlToText(
        "<h2>Role</h2><p>Build&nbsp;things &amp; ship</p><ul><li>One</li><li><p>Two</p></li></ul><script>x()</script>\u0000",
      ),
    ).toBe("Role\n\nBuild things & ship\n• One\n• Two");
  });

  it("leaves a literal less-than sign alone and survives bad entities", () => {
    expect(htmlToText("<p>latency < 5 ms</p>")).toBe("latency < 5 ms");
    expect(decodeEntities("&#x110000;&#xD800;&bogus;&#39;")).toBe("&bogus;'");
  });
});

describe("titleMatches", () => {
  const roles = ["Senior Frontend Engineer", "Full Stack Developer", "Product Engineer"];

  it.each([
    "Frontend Engineer",
    "Front-End Developer II",
    "Software Engineer, Frontend (Payments)",
    "Sr. UI Developer",
    "Fullstack Engineer",
    "Lead Full-Stack Developer",
    "Product Engineer, Growth",
  ])("accepts %s", (title) => expect(titleMatches(title, roles)).toBe(true));

  it.each([
    "Backend Engineer",
    "Product Manager",
    "UI/UX Designer",
    "Production Engineer",
    "Account Executive",
  ])("rejects %s", (title) => expect(titleMatches(title, roles)).toBe(false));

  it("accepts everything when no usable role is set", () => {
    expect(titleMatches("Anything", [])).toBe(true);
    expect(titleMatches("Anything", ["Senior"])).toBe(true);
  });
});

describe("locationMatches", () => {
  const at = (locationText: string | null, workMode: "onsite" | "remote" = "onsite") => ({
    locationText,
    workMode,
  });

  it("understands alternative city names and regions", () => {
    expect(locationMatches(at("Bangalore, Karnataka"), ["Bengaluru"])).toBe(true);
    expect(locationMatches(at("Gurgaon"), ["Delhi NCR"])).toBe(true);
    expect(locationMatches(at("Chennai"), ["India"])).toBe(true);
    expect(locationMatches(at("India"), ["Pune"])).toBe(true);
    expect(locationMatches(at("London OR Bengaluru"), ["Bengaluru"])).toBe(true);
    expect(locationMatches(at("Berlin, Germany"), ["Berlin"])).toBe(true);
  });

  it("does not confuse places", () => {
    expect(locationMatches(at("Indianapolis, Indiana"), ["India"])).toBe(false);
    expect(locationMatches(at("Mumbai"), ["Pune"])).toBe(false);
    expect(locationMatches(at("San Francisco, CA"), ["Bengaluru"])).toBe(false);
  });

  it("accepts remote jobs only when they are not tied to another country", () => {
    expect(locationMatches(at("Remote", "remote"), ["Bengaluru"])).toBe(true);
    expect(locationMatches(at("Remote - APAC", "remote"), ["Bengaluru"])).toBe(true);
    expect(locationMatches(at("US-West-Remote", "remote"), ["Bengaluru"])).toBe(false);
    expect(locationMatches(at("Sweden (Remote)", "remote"), ["Bengaluru"])).toBe(false);
  });

  it("keeps jobs whose location is unknown, and everything when none is set", () => {
    expect(locationMatches(at(null), ["Pune"])).toBe(true);
    expect(locationMatches(at("Tokyo"), [])).toBe(true);
  });
});

describe("parseExperience", () => {
  it.each([
    ["5+ years of experience with React", 5, null],
    ["3-6  years of relevant Fin-Tech experience", 3, 6],
    ["4 to 8 yrs experience", 4, 8],
    ["Minimum 2 years in a similar role", 2, null],
    ["Experience: 6 – 9 Years", 6, 9],
    ["Founded 12 years ago. You have 4+ years of professional experience.", 4, null],
    ["We grew 3x in the past 2 years. At least 7 years building software.", 7, null],
  ])("reads %s", (text, min, max) => expect(parseExperience(text)).toEqual({ min, max }));

  it("returns nothing when no requirement is stated", () => {
    expect(parseExperience("A 10 year old company. Bonus after 1 year.")).toEqual({
      min: null,
      max: null,
    });
  });
});

describe("matchesPreferences", () => {
  const preferences = {
    targetTitles: ["Frontend Engineer"],
    locations: ["Pune"],
    workModes: ["remote" as const, "hybrid" as const],
    experienceYears: 4,
  };
  const job = {
    title: "Frontend Engineer",
    locationText: "Pune",
    workMode: "hybrid" as const,
    experienceMinYears: 3,
  };

  it("needs every preference to hold, and gives unknowns the benefit of the doubt", () => {
    expect(matchesPreferences(job, preferences)).toBe(true);
    expect(matchesPreferences({ ...job, experienceMinYears: 5 }, preferences)).toBe(true);
    expect(matchesPreferences({ ...job, experienceMinYears: 6 }, preferences)).toBe(false);
    expect(matchesPreferences({ ...job, workMode: "onsite" }, preferences)).toBe(false);
    expect(
      matchesPreferences({ ...job, workMode: "unspecified", experienceMinYears: null }, preferences),
    ).toBe(true);
    expect(
      matchesPreferences({ ...job, experienceMinYears: 12 }, { ...preferences, experienceYears: null }),
    ).toBe(true);
  });
});

describe("skills", () => {
  it("finds technologies", () => {
    expect(
      extractSkillTags(
        "React, TypeScript, Node.js, REST APIs and C++. Nice to have: Golang, .NET, Next.js",
      ).sort(),
    ).toEqual([".NET", "C++", "Go", "Next.js", "Node.js", "REST APIs", "React", "TypeScript"]);
    expect(extractSkillTags("JavaScript")).toEqual(["JavaScript"]);
  });

  it("does not mistake ordinary words for technologies", () => {
    expect(
      extractSkillTags(
        "You react quickly, express ideas, own go-to-market, bootstrap teams and rest well. Go To Market, scalable, in jest.",
      ),
    ).toEqual([]);
  });

  it("ranks broad overlap above a single lucky match", () => {
    const overlap = (matched: number, missing: number) =>
      skillOverlap({ matched: Array(matched).fill("x"), missing: Array(missing).fill("y") });
    expect(overlap(9, 1)).toBeGreaterThan(overlap(1, 0));
    expect(overlap(3, 1)).toBeGreaterThan(overlap(3, 6));
    expect(overlap(0, 0)).toBe(0);
  });

  it("compares against profile skills whatever their spelling", () => {
    expect(canonicalSkill("reactjs")).toBe("React");
    expect(
      compareSkills(["React", "PostgreSQL", "Go"], ["ReactJS", "postgres", "Cooking"]),
    ).toEqual({ matched: ["React", "PostgreSQL"], missing: ["Go"] });
  });
});

describe("sources", () => {
  it("reads a board from careers and job links", () => {
    const cases = [
      ["https://boards.greenhouse.io/stripe/jobs/1", "greenhouse", "stripe"],
      ["jobs.lever.co/meesho", "lever", "meesho"],
      ["https://boards.greenhouse.io/embed/job_board?for=acme", "greenhouse", "acme"],
      ["https://jobs.ashbyhq.com/openai?x=1", "ashby", "openai"],
    ] as const;
    for (const [link, provider, boardToken] of cases) {
      expect(parseFeedReference(link), link).toEqual({ provider, boardToken });
    }
  });

  it("refuses other hosts and unsafe tokens", () => {
    for (const bad of [
      "https://evil.example/jobs.lever.co/x",
      "https://jobs.lever.co.evil.example/x",
      "https://jobs.lever.co/..%2f..%2fadmin",
      "file:///etc/passwd",
      "http://169.254.169.254/latest",
      "Stripe",
    ]) {
      expect(parseFeedReference(bad), bad).toBeNull();
    }
  });

  it("guesses tokens from a name", () => {
    expect(boardTokenGuesses("Acme Labs, Inc")).toEqual(["acmelabsinc", "acme-labs-inc"]);
    expect(boardTokenGuesses("!!!")).toEqual([]);
    expect(boardTokenGuesses("https://careers.postman.com/jobs")).toEqual(["postman"]);
    expect(boardTokenGuesses("www.example.co.in")).toEqual(["example"]);
  });

  it("recognises where a pasted job came from", () => {
    expect(sourceFromUrl("https://www.linkedin.com/jobs/view/1")).toBe("linkedin");
    expect(sourceFromUrl("https://notlinkedin.com/jobs")).toBe("other");
    expect(sourceFromUrl(null)).toBe("manual");
  });

  it("drops tracking but keeps identifying parameters", () => {
    expect(
      canonicalJobUrl("https://stripe.com/jobs/search?gh_jid=1&utm_source=x&gh_src=y#apply"),
    ).toBe("https://stripe.com/jobs/search?gh_jid=1");
    expect(canonicalJobUrl("https://jobs.lever.co/acme/123/apply")).toBe(
      "https://jobs.lever.co/acme/123",
    );
    expect(
      canonicalJobUrl("https://www.linkedin.com/jobs/search/?currentJobId=42&keywords=react"),
    ).toBe("https://www.linkedin.com/jobs/view/42");
    expect(canonicalJobUrl("javascript:alert(1)")).toBeNull();
  });
});

describe("duplicates", () => {
  it("ignores legal suffixes, case and punctuation", () => {
    expect(jobDedupeKey("Acme Pvt. Ltd.", "Frontend  Engineer")).toBe(
      jobDedupeKey("ACME", "frontend engineer"),
    );
    expect(jobDedupeKey("Acme", "Frontend Engineer")).not.toBe(
      jobDedupeKey("Acme", "Backend Engineer"),
    );
  });

  it("treats different cities as different jobs", () => {
    expect(sameJobLocation("Bangalore, Karnataka", "Bengaluru")).toBe(true);
    expect(sameJobLocation("Pune", "Mumbai")).toBe(false);
    expect(sameJobLocation(null, "Mumbai")).toBe(true);
  });
});
