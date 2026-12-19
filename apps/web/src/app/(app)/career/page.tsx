import { redirect } from "next/navigation";
import { getCareerRecords, getProfileView } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { CareerWorkspace } from "@/features/career/career-workspace";
import type { ProfileFormValues } from "@/features/career/profile-form";
import { profileCompleteness } from "@careeros/core";

export const metadata = {
  title: "My Career",
};

function text(value: string | null): string {
  return value ?? "";
}

function numberText(value: number | null): string {
  return value === null ? "" : String(value);
}

export default async function CareerPage() {
  const [profile, records] = await Promise.all([getProfileView(), getCareerRecords()]);

  if (!profile) {
    redirect("/login");
  }

  const completeness = profileCompleteness(profile);

  const initial: ProfileFormValues = {
    fullName: text(profile.fullName),
    headline: text(profile.headline),
    summary: text(profile.summary),
    phone: text(profile.phone),
    city: text(profile.city),
    country: text(profile.country),
    currentDesignation: text(profile.currentDesignation),
    currentCompany: text(profile.currentCompany),
    totalExperienceMonths: numberText(profile.totalExperienceMonths),
    noticePeriodDays: numberText(profile.noticePeriodDays),
    linkedinUrl: text(profile.linkedinUrl),
    githubUrl: text(profile.githubUrl),
    portfolioUrl: text(profile.portfolioUrl),
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">My Career</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            The single source of truth for every document CareerOS generates later.
          </p>
        </div>
        <Badge variant={completeness.missing.length === 0 ? "success" : "muted"}>
          {completeness.percent}% complete
        </Badge>
      </div>

      <CareerWorkspace profile={initial} records={records} />
    </div>
  );
}
