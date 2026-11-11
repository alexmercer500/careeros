"use client";

import { useState } from "react";
import type { CareerRecords } from "@/lib/career-types";
import { ProfileForm, type ProfileFormValues } from "./profile-form";
import {
  AchievementSection,
  CertificationSection,
  EducationSection,
  ExperienceSection,
  ProjectSection,
  SkillSection,
} from "./sections";

const TABS = [
  ["profile", "Profile"],
  ["experience", "Experience"],
  ["projects", "Projects"],
  ["skills", "Skills"],
  ["education", "Education"],
  ["certifications", "Certifications"],
  ["achievements", "Achievements"],
] as const;

type TabKey = (typeof TABS)[number][0];

export function CareerWorkspace({
  profile,
  records,
}: {
  profile: ProfileFormValues;
  records: CareerRecords;
}) {
  const [active, setActive] = useState<TabKey>("profile");
  const [needsEvidenceOnly, setNeedsEvidenceOnly] = useState(false);

  const visible: CareerRecords = needsEvidenceOnly
    ? {
        experiences: records.experiences.filter((row) => row.verification === "needs_evidence"),
        projects: records.projects.filter((row) => row.verification === "needs_evidence"),
        skills: records.skills.filter((row) => row.verification === "needs_evidence"),
        educations: records.educations.filter((row) => row.verification === "needs_evidence"),
        certifications: records.certifications.filter(
          (row) => row.verification === "needs_evidence",
        ),
        achievements: records.achievements.filter(
          (row) => row.verification === "needs_evidence",
        ),
      }
    : records;

  const counts: Record<TabKey, number | null> = {
    profile: null,
    experience: visible.experiences.length,
    projects: visible.projects.length,
    skills: visible.skills.length,
    education: visible.educations.length,
    certifications: visible.certifications.length,
    achievements: visible.achievements.length,
  };

  return (
    <div className="space-y-6">
      <nav
        aria-label="Career sections"
        className="flex flex-wrap gap-1 border-b border-border pb-px"
      >
        {TABS.map(([key, label]) => {
          const count = counts[key];
          const selected = active === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setActive(key)}
              aria-current={selected ? "page" : undefined}
              className={`-mb-px rounded-t-md border-b-2 px-3 py-2 text-sm font-medium transition-colors ${
                selected
                  ? "border-primary text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              {label}
              {count !== null ? (
                <span className="ml-1.5 text-xs text-muted-foreground">{count}</span>
              ) : null}
            </button>
          );
        })}
        <label className="ml-auto flex items-center gap-2 pb-2 text-xs text-muted-foreground">
          <input
            type="checkbox"
            checked={needsEvidenceOnly}
            onChange={(event) => setNeedsEvidenceOnly(event.target.checked)}
          />
          Needs evidence only
        </label>
      </nav>

      {active === "profile" ? <ProfileForm initial={profile} /> : null}
      {active === "experience" ? <ExperienceSection records={visible.experiences} /> : null}
      {active === "projects" ? (
        <ProjectSection records={visible.projects} experiences={visible.experiences} />
      ) : null}
      {active === "skills" ? <SkillSection records={visible.skills} /> : null}
      {active === "education" ? <EducationSection records={visible.educations} /> : null}
      {active === "certifications" ? (
        <CertificationSection records={visible.certifications} />
      ) : null}
      {active === "achievements" ? (
        <AchievementSection
          records={visible.achievements}
          experiences={visible.experiences}
          projects={visible.projects}
        />
      ) : null}
    </div>
  );
}
