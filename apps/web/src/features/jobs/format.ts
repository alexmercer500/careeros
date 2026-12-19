import type { JobSummary, JobWorkMode } from "@/lib/job-types";

export const WORK_MODE_LABEL: Record<JobWorkMode, string> = {
  onsite: "On-site",
  hybrid: "Hybrid",
  remote: "Remote",
  unspecified: "Not stated",
};

const SOURCE_LABEL: Record<string, string> = {
  linkedin: "LinkedIn",
  naukri: "Naukri",
  wellfound: "Wellfound",
  instahyre: "Instahyre",
  foundit: "foundit",
  indeed: "Indeed",
  company_site: "Company site",
  workday: "Workday",
  greenhouse: "Greenhouse",
  lever: "Lever",
  ashby: "Ashby",
  smartrecruiters: "SmartRecruiters",
  manual: "Added by hand",
};

export function sourceLabel(source: string): string {
  return SOURCE_LABEL[source] ?? "Another site";
}

export function shortDate(value: string): string {
  return new Date(value).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function dateTime(value: string): string {
  return new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}

export function experienceLabel(
  job: Pick<JobSummary, "experienceMinYears" | "experienceMaxYears">,
): string | null {
  const { experienceMinYears: min, experienceMaxYears: max } = job;
  if (min === null) return null;
  return max === null ? `${min}+ years` : `${min}–${max} years`;
}
