export type JobFeedProvider = "greenhouse" | "lever" | "ashby" | "smartrecruiters";
export type JobWorkMode = "onsite" | "hybrid" | "remote" | "unspecified";
export type JobTriageStatus = "new" | "shortlisted" | "archived";

export interface JobFeed {
  id: string;
  provider: JobFeedProvider;
  companyName: string;
  boardUrl: string;
  lastSyncedAt: string | null;
  lastError: string | null;
  checking: boolean;
  openJobs: number;
}

export interface JobFeedCandidate {
  provider: JobFeedProvider;
  boardToken: string;
  boardUrl: string;
  followed: boolean;
  companyName: string | null;
  jobCount: number;
  sampleTitles: string[];
}

export interface JobPreferences {
  targetTitles: string[];
  locations: string[];
  workModes: JobWorkMode[];
  experienceYears: number | null;
}

export interface JobSummary {
  id: string;
  title: string;
  company: string;
  source: string;
  feedId: string | null;
  locationText: string | null;
  workMode: JobWorkMode;
  employmentType: string;
  experienceMinYears: number | null;
  experienceMaxYears: number | null;
  status: string;
  postedAt: string | null;
  discoveredAt: string;
  closedAt: string | null;
  addedByYou: boolean;
  skills: { matched: string[]; missing: string[] };
}

export interface JobInbox {
  jobs: JobSummary[];
  total: number;
  page: number;
  pages: number;
  counts: { matches: number; new: number; shortlisted: number; archived: number };
}

export interface JobDetail extends JobSummary {
  description: string;
  sourceUrl: string | null;
  duplicateOfJobId: string | null;
  copies: { id: string; source: string; sourceUrl: string | null }[];
}
