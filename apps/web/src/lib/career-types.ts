export type VerificationStatus = "verified" | "user_confirmed" | "needs_evidence" | "excluded";

export interface BaseRecordView {
  id: string;
  verification: VerificationStatus;
  createdAt: string;
}

export interface ExperienceView extends BaseRecordView {
  company: string;
  companyUrl: string | null;
  designation: string;
  employmentType: string;
  location: string | null;
  workMode: string;
  startDate: string;
  endDate: string | null;
  isCurrent: boolean;
  clientName: string | null;
  clientInvolvement: string | null;
  responsibilities: string[];
  technologies: string[];
  ownershipScope: string[];
  summary: string | null;
}

export interface ProjectView extends BaseRecordView {
  name: string;
  role: string | null;
  summary: string | null;
  description: string | null;
  url: string | null;
  experienceId: string | null;
  startDate: string | null;
  endDate: string | null;
  technologies: string[];
  metrics: { label: string; value?: string }[];
}

export interface SkillView extends BaseRecordView {
  name: string;
  category: string | null;
  proficiency: number | null;
  yearsExperience: number | null;
  lastUsed: string | null;
  isPriority: boolean;
}

export interface EducationView extends BaseRecordView {
  institution: string;
  degree: string | null;
  fieldOfStudy: string | null;
  startDate: string | null;
  endDate: string | null;
  grade: string | null;
}

export interface CertificationView extends BaseRecordView {
  name: string;
  issuer: string | null;
  issuedOn: string | null;
  expiresOn: string | null;
  credentialUrl: string | null;
  credentialId: string | null;
}

export interface AchievementView extends BaseRecordView {
  description: string;
  metricValue: number | null;
  metricUnit: string | null;
  metricContext: string | null;
  evidenceUrl: string | null;
  evidenceNote: string | null;
  resumeApproved: boolean;
  approvedAt: string | null;
  experienceId: string | null;
  projectId: string | null;
}

export interface CareerRecords {
  experiences: ExperienceView[];
  projects: ProjectView[];
  skills: SkillView[];
  educations: EducationView[];
  certifications: CertificationView[];
  achievements: AchievementView[];
}
