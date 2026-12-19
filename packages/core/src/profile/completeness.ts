export interface ProfileFacts {
  fullName: string | null;
  headline: string | null;
  summary: string | null;
  phone: string | null;
  city: string | null;
  currentDesignation: string | null;
  currentCompany: string | null;
  totalExperienceMonths: number | null;
  noticePeriodDays: number | null;
  linkedinUrl: string | null;
}

interface CompletenessField {
  key: keyof ProfileFacts;
  label: string;
}

const COMPLETENESS_FIELDS: CompletenessField[] = [
  { key: "fullName", label: "Full name" },
  { key: "headline", label: "Professional headline" },
  { key: "summary", label: "Professional summary" },
  { key: "phone", label: "Phone" },
  { key: "city", label: "City" },
  { key: "currentDesignation", label: "Current designation" },
  { key: "currentCompany", label: "Current company" },
  { key: "totalExperienceMonths", label: "Total experience" },
  { key: "noticePeriodDays", label: "Notice period" },
  { key: "linkedinUrl", label: "LinkedIn profile" },
];

export interface ProfileCompleteness {
  completed: number;
  total: number;
  percent: number;
  missing: string[];
}

/**
 * Measures how much of the profile has been filled in. This is a completeness
 * signal only — it says nothing about whether the facts are verified.
 */
export function profileCompleteness(profile: ProfileFacts): ProfileCompleteness {
  const missing: string[] = [];

  for (const field of COMPLETENESS_FIELDS) {
    const value = profile[field.key];
    const present =
      typeof value === "string"
        ? value.trim().length > 0
        : value !== null && value !== undefined;

    if (!present) {
      missing.push(field.label);
    }
  }

  const total = COMPLETENESS_FIELDS.length;
  const completed = total - missing.length;

  return {
    completed,
    total,
    percent: Math.round((completed / total) * 100),
    missing,
  };
}
