import { sql } from "drizzle-orm";
import {
  boolean,
  char,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { authUser } from "./auth";
import {
  aiRunStatus,
  answerReviewState,
  applicationEventType,
  applicationStatus,
  approvalType,
  automationStatus,
  claimFactType,
  compensationPeriod,
  documentEngine,
  documentKind,
  documentStatus,
  emailClassification,
  employmentType,
  integrationProvider,
  integrationStatus,
  jobFeedProvider,
  jobSource,
  jobStatus,
  matchBand,
  ownershipScope,
  reminderKind,
  reminderStatus,
  requirementKind,
  verificationStatus,
  workMode,
  workspaceRole,
} from "./enums";

// Composite foreign keys below that use `.onDelete("set null")` are narrowed to the
// link column by migration 0003: Drizzle cannot express `SET NULL (column)`, and the
// plain form would also null `workspace_id`. Repeat that for any new one;
// tests/database/schema.test.ts checks it.
const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
};

// =============================================================== identity

export const users = pgTable(
  "users",
  {
    id: uuid("id")
      .primaryKey()
      .references(() => authUser.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    fullName: text("full_name"),
    avatarUrl: text("avatar_url"),
    timezone: text("timezone").notNull().default("Asia/Kolkata"),
    locale: text("locale").notNull().default("en-IN"),
    ...timestamps,
  },
  (t) => [uniqueIndex("users_email_lower_key").on(sql`lower(${t.email})`)],
);

export const workspaces = pgTable(
  "workspaces",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    defaultCurrency: char("default_currency", { length: 3 }).notNull().default("INR"),
    isPersonal: boolean("is_personal").notNull().default(true),
    ...timestamps,
  },
  (t) => [uniqueIndex("workspaces_slug_key").on(t.slug)],
);

export const workspaceMembers = pgTable(
  "workspace_members",
  {
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: workspaceRole("role").notNull().default("member"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.workspaceId, t.userId] }),
    index("workspace_members_user_idx").on(t.userId),
  ],
);

export const careerProfiles = pgTable(
  "career_profiles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    fullName: text("full_name"),
    phone: text("phone"),
    city: text("city"),
    country: text("country").notNull().default("India"),
    headline: text("headline"),
    summary: text("summary"),
    currentDesignation: text("current_designation"),
    currentCompany: text("current_company"),
    totalExperienceMonths: integer("total_experience_months"),
    noticePeriodDays: integer("notice_period_days"),
    linkedinUrl: text("linkedin_url"),
    githubUrl: text("github_url"),
    portfolioUrl: text("portfolio_url"),
    otherLinks: jsonb("other_links").notNull().default(sql`'[]'::jsonb`),
    isPrimary: boolean("is_primary").notNull().default(true),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("career_profiles_workspace_user_key").on(t.workspaceId, t.userId),
    unique("career_profiles_id_workspace_key").on(t.id, t.workspaceId),
    check(
      "career_profiles_experience_chk",
      sql`${t.totalExperienceMonths} is null or ${t.totalExperienceMonths} >= 0`,
    ),
    check(
      "career_profiles_notice_chk",
      sql`${t.noticePeriodDays} is null or ${t.noticePeriodDays} >= 0`,
    ),
  ],
);

// ================================================================= career

export const experiences = pgTable(
  "experiences",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    careerProfileId: uuid("career_profile_id").notNull(),
    company: text("company").notNull(),
    companyUrl: text("company_url"),
    designation: text("designation").notNull(),
    employmentType: employmentType("employment_type").notNull().default("full_time"),
    location: text("location"),
    workMode: workMode("work_mode").notNull().default("unspecified"),
    startDate: date("start_date").notNull(),
    endDate: date("end_date"),
    isCurrent: boolean("is_current").notNull().default(false),
    clientName: text("client_name"),
    clientInvolvement: text("client_involvement"),
    responsibilities: text("responsibilities").array().notNull().default(sql`'{}'::text[]`),
    technologies: text("technologies").array().notNull().default(sql`'{}'::text[]`),
    ownershipScope: ownershipScope("ownership_scope")
      .array()
      .notNull()
      .default(sql`'{}'::ownership_scope[]`),
    summary: text("summary"),
    verification: verificationStatus("verification").notNull().default("needs_evidence"),
    source: text("source").notNull().default("manual"),
    ...timestamps,
  },
  (t) => [
    index("experiences_profile_idx").on(t.careerProfileId, t.startDate),
    index("experiences_workspace_idx").on(t.workspaceId),
    unique("experiences_id_workspace_key").on(t.id, t.workspaceId),
    foreignKey({
      name: "experiences_profile_fk",
      columns: [t.careerProfileId, t.workspaceId],
      foreignColumns: [careerProfiles.id, careerProfiles.workspaceId],
    }).onDelete("cascade"),
    check(
      "experiences_dates_chk",
      sql`${t.endDate} is null or ${t.endDate} >= ${t.startDate}`,
    ),
    check(
      "experiences_current_chk",
      sql`not ${t.isCurrent} or ${t.endDate} is null`,
    ),
  ],
);

export const projects = pgTable(
  "projects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    careerProfileId: uuid("career_profile_id").notNull(),
    experienceId: uuid("experience_id"),
    name: text("name").notNull(),
    role: text("role"),
    summary: text("summary"),
    description: text("description"),
    url: text("url"),
    startDate: date("start_date"),
    endDate: date("end_date"),
    technologies: text("technologies").array().notNull().default(sql`'{}'::text[]`),
    metrics: jsonb("metrics").notNull().default(sql`'[]'::jsonb`),
    verification: verificationStatus("verification").notNull().default("needs_evidence"),
    ...timestamps,
  },
  (t) => [
    index("projects_profile_idx").on(t.careerProfileId),
    index("projects_workspace_idx").on(t.workspaceId),
    unique("projects_id_workspace_key").on(t.id, t.workspaceId),
    foreignKey({
      name: "projects_profile_fk",
      columns: [t.careerProfileId, t.workspaceId],
      foreignColumns: [careerProfiles.id, careerProfiles.workspaceId],
    }).onDelete("cascade"),
    foreignKey({
      name: "projects_experience_fk",
      columns: [t.experienceId, t.workspaceId],
      foreignColumns: [experiences.id, experiences.workspaceId],
    }).onDelete("set null"),
    check(
      "projects_dates_chk",
      sql`${t.endDate} is null or ${t.startDate} is null or ${t.endDate} >= ${t.startDate}`,
    ),
  ],
);

export const skills = pgTable(
  "skills",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    careerProfileId: uuid("career_profile_id").notNull(),
    name: text("name").notNull(),
    category: text("category"),
    proficiency: smallint("proficiency"),
    yearsExperience: numeric("years_experience", { precision: 4, scale: 1 }),
    lastUsed: date("last_used"),
    isPriority: boolean("is_priority").notNull().default(false),
    verification: verificationStatus("verification").notNull().default("user_confirmed"),
    ...timestamps,
  },
  (t) => [
    index("skills_workspace_idx").on(t.workspaceId),
    uniqueIndex("skills_profile_name_key").on(t.careerProfileId, sql`lower(${t.name})`),
    unique("skills_id_workspace_key").on(t.id, t.workspaceId),
    foreignKey({
      name: "skills_profile_fk",
      columns: [t.careerProfileId, t.workspaceId],
      foreignColumns: [careerProfiles.id, careerProfiles.workspaceId],
    }).onDelete("cascade"),
    check(
      "skills_proficiency_chk",
      sql`${t.proficiency} is null or ${t.proficiency} between 1 and 5`,
    ),
  ],
);

export const educations = pgTable(
  "educations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    careerProfileId: uuid("career_profile_id").notNull(),
    institution: text("institution").notNull(),
    degree: text("degree"),
    fieldOfStudy: text("field_of_study"),
    startDate: date("start_date"),
    endDate: date("end_date"),
    grade: text("grade"),
    verification: verificationStatus("verification").notNull().default("user_confirmed"),
    ...timestamps,
  },
  (t) => [
    index("educations_workspace_idx").on(t.workspaceId),
    unique("educations_id_workspace_key").on(t.id, t.workspaceId),
    foreignKey({
      name: "educations_profile_fk",
      columns: [t.careerProfileId, t.workspaceId],
      foreignColumns: [careerProfiles.id, careerProfiles.workspaceId],
    }).onDelete("cascade"),
  ],
);

export const certifications = pgTable(
  "certifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    careerProfileId: uuid("career_profile_id").notNull(),
    name: text("name").notNull(),
    issuer: text("issuer"),
    issuedOn: date("issued_on"),
    expiresOn: date("expires_on"),
    credentialUrl: text("credential_url"),
    credentialId: text("credential_id"),
    verification: verificationStatus("verification").notNull().default("user_confirmed"),
    ...timestamps,
  },
  (t) => [
    index("certifications_workspace_idx").on(t.workspaceId),
    unique("certifications_id_workspace_key").on(t.id, t.workspaceId),
    foreignKey({
      name: "certifications_profile_fk",
      columns: [t.careerProfileId, t.workspaceId],
      foreignColumns: [careerProfiles.id, careerProfiles.workspaceId],
    }).onDelete("cascade"),
  ],
);

export const achievements = pgTable(
  "achievements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    careerProfileId: uuid("career_profile_id").notNull(),
    experienceId: uuid("experience_id"),
    projectId: uuid("project_id"),
    description: text("description").notNull(),
    metricValue: numeric("metric_value", { precision: 12, scale: 2 }),
    metricUnit: text("metric_unit"),
    metricContext: text("metric_context"),
    evidenceUrl: text("evidence_url"),
    evidenceNote: text("evidence_note"),
    verification: verificationStatus("verification").notNull().default("needs_evidence"),
    resumeApproved: boolean("resume_approved").notNull().default(false),
    approvedBy: uuid("approved_by").references(() => users.id, { onDelete: "set null" }),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    source: text("source").notNull().default("manual"),
    ...timestamps,
  },
  (t) => [
    index("achievements_profile_idx").on(t.careerProfileId),
    index("achievements_workspace_idx").on(t.workspaceId),
    index("achievements_approved_idx")
      .on(t.careerProfileId)
      .where(sql`${t.resumeApproved}`),
    unique("achievements_id_workspace_key").on(t.id, t.workspaceId),
    foreignKey({
      name: "achievements_profile_fk",
      columns: [t.careerProfileId, t.workspaceId],
      foreignColumns: [careerProfiles.id, careerProfiles.workspaceId],
    }).onDelete("cascade"),
    foreignKey({
      name: "achievements_experience_fk",
      columns: [t.experienceId, t.workspaceId],
      foreignColumns: [experiences.id, experiences.workspaceId],
    }).onDelete("set null"),
    foreignKey({
      name: "achievements_project_fk",
      columns: [t.projectId, t.workspaceId],
      foreignColumns: [projects.id, projects.workspaceId],
    }).onDelete("set null"),
    // An unverified or excluded achievement can never be approved for a resume.
    check(
      "achievements_approval_chk",
      sql`not (${t.resumeApproved} and ${t.verification} in ('needs_evidence', 'excluded'))`,
    ),
    // A metric without any evidence cannot be approved.
    check(
      "achievements_metric_chk",
      sql`not (${t.resumeApproved} and ${t.metricValue} is not null and ${t.evidenceUrl} is null and ${t.evidenceNote} is null)`,
    ),
  ],
);

export const careerPositions = pgTable(
  "career_positions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    careerProfileId: uuid("career_profile_id").notNull(),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    headline: text("headline"),
    summary: text("summary"),
    preferredTitles: text("preferred_titles").array().notNull().default(sql`'{}'::text[]`),
    targetSeniority: text("target_seniority"),
    isDefault: boolean("is_default").notNull().default(false),
    ...timestamps,
  },
  (t) => [
    index("career_positions_workspace_idx").on(t.workspaceId),
    uniqueIndex("career_positions_profile_slug_key").on(t.careerProfileId, t.slug),
    uniqueIndex("career_positions_one_default_key")
      .on(t.careerProfileId)
      .where(sql`${t.isDefault}`),
    unique("career_positions_id_workspace_key").on(t.id, t.workspaceId),
    foreignKey({
      name: "career_positions_profile_fk",
      columns: [t.careerProfileId, t.workspaceId],
      foreignColumns: [careerProfiles.id, careerProfiles.workspaceId],
    }).onDelete("cascade"),
  ],
);

export const careerPositionSkills = pgTable(
  "career_position_skills",
  {
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    positionId: uuid("position_id").notNull(),
    skillId: uuid("skill_id").notNull(),
    rank: integer("rank").notNull().default(0),
  },
  (t) => [
    primaryKey({ columns: [t.positionId, t.skillId] }),
    foreignKey({
      name: "cps_position_fk",
      columns: [t.positionId, t.workspaceId],
      foreignColumns: [careerPositions.id, careerPositions.workspaceId],
    }).onDelete("cascade"),
    foreignKey({
      name: "cps_skill_fk",
      columns: [t.skillId, t.workspaceId],
      foreignColumns: [skills.id, skills.workspaceId],
    }).onDelete("cascade"),
  ],
);

export const careerPositionProjects = pgTable(
  "career_position_projects",
  {
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    positionId: uuid("position_id").notNull(),
    projectId: uuid("project_id").notNull(),
    rank: integer("rank").notNull().default(0),
  },
  (t) => [
    primaryKey({ columns: [t.positionId, t.projectId] }),
    foreignKey({
      name: "cpp_position_fk",
      columns: [t.positionId, t.workspaceId],
      foreignColumns: [careerPositions.id, careerPositions.workspaceId],
    }).onDelete("cascade"),
    foreignKey({
      name: "cpp_project_fk",
      columns: [t.projectId, t.workspaceId],
      foreignColumns: [projects.id, projects.workspaceId],
    }).onDelete("cascade"),
  ],
);

export const careerPositionAchievements = pgTable(
  "career_position_achievements",
  {
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    positionId: uuid("position_id").notNull(),
    achievementId: uuid("achievement_id").notNull(),
    rank: integer("rank").notNull().default(0),
  },
  (t) => [
    primaryKey({ columns: [t.positionId, t.achievementId] }),
    foreignKey({
      name: "cpa_position_fk",
      columns: [t.positionId, t.workspaceId],
      foreignColumns: [careerPositions.id, careerPositions.workspaceId],
    }).onDelete("cascade"),
    foreignKey({
      name: "cpa_achievement_fk",
      columns: [t.achievementId, t.workspaceId],
      foreignColumns: [achievements.id, achievements.workspaceId],
    }).onDelete("cascade"),
  ],
);

export const jobPreferences = pgTable(
  "job_preferences",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    careerProfileId: uuid("career_profile_id").notNull(),
    targetTitles: text("target_titles").array().notNull().default(sql`'{}'::text[]`),
    locations: text("locations").array().notNull().default(sql`'{}'::text[]`),
    workModes: workMode("work_modes").array().notNull().default(sql`'{}'::work_mode[]`),
    employmentTypes: employmentType("employment_types")
      .array()
      .notNull()
      .default(sql`'{}'::employment_type[]`),
    minCompensation: numeric("min_compensation", { precision: 14, scale: 2 }),
    maxCompensation: numeric("max_compensation", { precision: 14, scale: 2 }),
    currency: char("currency", { length: 3 }).notNull().default("INR"),
    compensationPeriod: compensationPeriod("compensation_period").notNull().default("annual"),
    willingToRelocate: boolean("willing_to_relocate").notNull().default(false),
    noticePeriodDays: integer("notice_period_days"),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("job_preferences_profile_key").on(t.careerProfileId),
    foreignKey({
      name: "job_preferences_profile_fk",
      columns: [t.careerProfileId, t.workspaceId],
      foreignColumns: [careerProfiles.id, careerProfiles.workspaceId],
    }).onDelete("cascade"),
    check(
      "job_preferences_comp_chk",
      sql`${t.minCompensation} is null or ${t.maxCompensation} is null or ${t.maxCompensation} >= ${t.minCompensation}`,
    ),
  ],
);

// =================================================================== jobs

/** A company whose public careers feed is checked for new jobs. */
export const jobFeeds = pgTable(
  "job_feeds",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    provider: jobFeedProvider("provider").notNull(),
    boardToken: text("board_token").notNull(),
    companyName: text("company_name").notNull(),
    syncRequestedAt: timestamp("sync_requested_at", { withTimezone: true }),
    lastAttemptAt: timestamp("last_attempt_at", { withTimezone: true }),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    lastError: text("last_error"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("job_feeds_board_key").on(t.workspaceId, t.provider, sql`lower(${t.boardToken})`),
    unique("job_feeds_id_workspace_key").on(t.id, t.workspaceId),
  ],
);

export const jobs = pgTable(
  "jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    careerProfileId: uuid("career_profile_id"),
    title: text("title").notNull(),
    company: text("company").notNull(),
    companyDomain: text("company_domain"),
    description: text("description").notNull(),
    descriptionHash: text("description_hash").notNull(),
    dedupeKey: text("dedupe_key"),
    source: jobSource("source").notNull(),
    sourceUrl: text("source_url"),
    externalId: text("external_id"),
    feedId: uuid("feed_id"),
    locationText: text("location_text"),
    workMode: workMode("work_mode").notNull().default("unspecified"),
    employmentType: employmentType("employment_type").notNull().default("unspecified"),
    experienceMinYears: numeric("experience_min_years", { precision: 4, scale: 1 }),
    experienceMaxYears: numeric("experience_max_years", { precision: 4, scale: 1 }),
    compensationMin: numeric("compensation_min", { precision: 14, scale: 2 }),
    compensationMax: numeric("compensation_max", { precision: 14, scale: 2 }),
    compensationCurrency: char("compensation_currency", { length: 3 }),
    compensationPeriod: compensationPeriod("compensation_period"),
    postedAt: timestamp("posted_at", { withTimezone: true }),
    discoveredAt: timestamp("discovered_at", { withTimezone: true }).notNull().defaultNow(),
    applicationDeadline: date("application_deadline"),
    /** Technologies named in the posting, from the fixed list in packages/core. */
    skillTags: text("skill_tags").array().notNull().default(sql`'{}'::text[]`),
    status: jobStatus("status").notNull().default("new"),
    /** Set when the company's feed stops listing the job; independent of `status`. */
    closedAt: timestamp("closed_at", { withTimezone: true }),
    duplicateOfJobId: uuid("duplicate_of_job_id"),
    rawPayload: jsonb("raw_payload").notNull().default(sql`'{}'::jsonb`),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    index("jobs_discovered_idx").on(t.workspaceId, t.discoveredAt),
    index("jobs_status_idx").on(t.workspaceId, t.status),
    index("jobs_feed_idx").on(t.feedId),
    index("jobs_dedupe_idx").on(t.workspaceId, t.dedupeKey),
    uniqueIndex("jobs_external_ref_key")
      .on(t.workspaceId, t.source, t.externalId)
      .where(sql`${t.externalId} is not null`),
    uniqueIndex("jobs_source_url_key")
      .on(t.workspaceId, t.sourceUrl)
      .where(sql`${t.sourceUrl} is not null`),
    unique("jobs_id_workspace_key").on(t.id, t.workspaceId),
    foreignKey({
      name: "jobs_profile_fk",
      columns: [t.careerProfileId, t.workspaceId],
      foreignColumns: [careerProfiles.id, careerProfiles.workspaceId],
    }).onDelete("cascade"),
    foreignKey({
      name: "jobs_feed_fk",
      columns: [t.feedId, t.workspaceId],
      foreignColumns: [jobFeeds.id, jobFeeds.workspaceId],
    }).onDelete("set null"),
    foreignKey({
      name: "jobs_duplicate_fk",
      columns: [t.duplicateOfJobId, t.workspaceId],
      foreignColumns: [t.id, t.workspaceId],
    }).onDelete("set null"),
    check(
      "jobs_experience_chk",
      sql`${t.experienceMinYears} is null or ${t.experienceMaxYears} is null or ${t.experienceMaxYears} >= ${t.experienceMinYears}`,
    ),
    check("jobs_duplicate_self_chk", sql`${t.duplicateOfJobId} is null or ${t.duplicateOfJobId} <> ${t.id}`),
  ],
);

export const jobRequirements = pgTable(
  "job_requirements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    jobId: uuid("job_id").notNull(),
    kind: requirementKind("kind").notNull(),
    label: text("label").notNull(),
    isHard: boolean("is_hard").notNull().default(false),
    minYears: numeric("min_years", { precision: 4, scale: 1 }),
    weight: numeric("weight", { precision: 4, scale: 3 }),
    details: jsonb("details").notNull().default(sql`'{}'::jsonb`),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("job_requirements_job_idx").on(t.jobId, t.kind),
    index("job_requirements_hard_idx").on(t.jobId).where(sql`${t.isHard}`),
    index("job_requirements_workspace_idx").on(t.workspaceId),
    unique("job_requirements_id_workspace_key").on(t.id, t.workspaceId),
    foreignKey({
      name: "job_requirements_job_fk",
      columns: [t.jobId, t.workspaceId],
      foreignColumns: [jobs.id, jobs.workspaceId],
    }).onDelete("cascade"),
    check(
      "job_requirements_weight_chk",
      sql`${t.weight} is null or (${t.weight} >= 0 and ${t.weight} <= 1)`,
    ),
  ],
);

export const matchAssessments = pgTable(
  "match_assessments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    jobId: uuid("job_id").notNull(),
    careerPositionId: uuid("career_position_id"),
    profileSnapshotHash: text("profile_snapshot_hash").notNull(),
    overallScore: numeric("overall_score", { precision: 5, scale: 2 }).notNull(),
    band: matchBand("band").notNull(),
    dimensionScores: jsonb("dimension_scores").notNull().default(sql`'{}'::jsonb`),
    matchingSkills: text("matching_skills").array().notNull().default(sql`'{}'::text[]`),
    missingSkills: text("missing_skills").array().notNull().default(sql`'{}'::text[]`),
    experienceGaps: jsonb("experience_gaps").notNull().default(sql`'[]'::jsonb`),
    seniorityConcerns: jsonb("seniority_concerns").notNull().default(sql`'[]'::jsonb`),
    hardRequirementFailures: jsonb("hard_requirement_failures")
      .notNull()
      .default(sql`'[]'::jsonb`),
    reasonsFor: jsonb("reasons_for").notNull().default(sql`'[]'::jsonb`),
    reasonsAgainst: jsonb("reasons_against").notNull().default(sql`'[]'::jsonb`),
    confidence: numeric("confidence", { precision: 4, scale: 3 }),
    weightsVersion: text("weights_version").notNull(),
    promptVersion: text("prompt_version").notNull(),
    modelProvider: text("model_provider").notNull(),
    modelName: text("model_name").notNull(),
    aiRunId: uuid("ai_run_id"),
    inputHash: text("input_hash").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("match_assessments_job_idx").on(t.jobId, t.createdAt),
    index("match_assessments_score_idx").on(t.workspaceId, t.overallScore),
    unique("match_assessments_id_workspace_key").on(t.id, t.workspaceId),
    foreignKey({
      name: "match_assessments_job_fk",
      columns: [t.jobId, t.workspaceId],
      foreignColumns: [jobs.id, jobs.workspaceId],
    }).onDelete("cascade"),
    foreignKey({
      name: "match_assessments_position_fk",
      columns: [t.careerPositionId, t.workspaceId],
      foreignColumns: [careerPositions.id, careerPositions.workspaceId],
    }).onDelete("set null"),
    check(
      "match_assessments_score_chk",
      sql`${t.overallScore} between 0 and 100`,
    ),
    // A hard requirement mismatch must never be hidden behind a high score.
    check(
      "match_assessments_hard_gate_chk",
      sql`jsonb_array_length(${t.hardRequirementFailures}) = 0 or ${t.band} in ('possible', 'low_priority')`,
    ),
  ],
);

// ============================================================== documents

export const documentTemplates = pgTable(
  "document_templates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id").references(() => workspaces.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    name: text("name").notNull(),
    kind: documentKind("kind").notNull(),
    engine: documentEngine("engine").notNull(),
    config: jsonb("config").notNull().default(sql`'{}'::jsonb`),
    isSystem: boolean("is_system").notNull().default(false),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("document_templates_scope_key").on(t.workspaceId, t.key),
    // The composite key above is ineffective for system rows (workspace_id NULL).
    uniqueIndex("document_templates_system_key")
      .on(t.key)
      .where(sql`${t.isSystem}`),
  ],
);

export const documents = pgTable(
  "documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    careerProfileId: uuid("career_profile_id").notNull(),
    kind: documentKind("kind").notNull(),
    title: text("title").notNull(),
    templateId: uuid("template_id").references(() => documentTemplates.id, {
      onDelete: "set null",
    }),
    isMaster: boolean("is_master").notNull().default(false),
    status: documentStatus("status").notNull().default("draft"),
    currentVersionId: uuid("current_version_id"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    index("documents_workspace_kind_idx").on(t.workspaceId, t.kind, t.updatedAt),
    unique("documents_id_workspace_key").on(t.id, t.workspaceId),
    foreignKey({
      name: "documents_profile_fk",
      columns: [t.careerProfileId, t.workspaceId],
      foreignColumns: [careerProfiles.id, careerProfiles.workspaceId],
    }).onDelete("cascade"),
  ],
);

export const documentVersions = pgTable(
  "document_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    documentId: uuid("document_id").notNull(),
    versionNo: integer("version_no").notNull(),
    content: jsonb("content").notNull(),
    contentHash: text("content_hash").notNull(),
    status: documentStatus("status").notNull().default("draft"),
    sourceVersionId: uuid("source_version_id"),
    jobId: uuid("job_id"),
    aiRunId: uuid("ai_run_id"),
    pdfPath: text("pdf_path"),
    docxPath: text("docx_path"),
    renderedAt: timestamp("rendered_at", { withTimezone: true }),
    renderedBytes: integer("rendered_bytes"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("document_versions_doc_idx").on(t.documentId, t.versionNo),
    uniqueIndex("document_versions_doc_no_key").on(t.documentId, t.versionNo),
    unique("document_versions_id_workspace_key").on(t.id, t.workspaceId),
    foreignKey({
      name: "document_versions_doc_fk",
      columns: [t.documentId, t.workspaceId],
      foreignColumns: [documents.id, documents.workspaceId],
    }).onDelete("cascade"),
    foreignKey({
      name: "document_versions_source_fk",
      columns: [t.sourceVersionId, t.workspaceId],
      foreignColumns: [t.id, t.workspaceId],
    }).onDelete("set null"),
    foreignKey({
      name: "document_versions_job_fk",
      columns: [t.jobId, t.workspaceId],
      foreignColumns: [jobs.id, jobs.workspaceId],
    }).onDelete("set null"),
    check("document_versions_version_chk", sql`${t.versionNo} > 0`),
  ],
);

export const documentClaims = pgTable(
  "document_claims",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    documentVersionId: uuid("document_version_id").notNull(),
    section: text("section"),
    claimText: text("claim_text").notNull(),
    factType: claimFactType("fact_type").notNull(),
    factId: uuid("fact_id"),
    factPath: text("fact_path"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("document_claims_version_idx").on(t.documentVersionId),
    index("document_claims_fact_idx").on(t.factType, t.factId),
    index("document_claims_workspace_idx").on(t.workspaceId),
    foreignKey({
      name: "document_claims_version_fk",
      columns: [t.documentVersionId, t.workspaceId],
      foreignColumns: [documentVersions.id, documentVersions.workspaceId],
    }).onDelete("cascade"),
  ],
);

// =========================================================== applications

export const applications = pgTable(
  "applications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    careerProfileId: uuid("career_profile_id").notNull(),
    jobId: uuid("job_id").notNull(),
    careerPositionId: uuid("career_position_id"),
    status: applicationStatus("status").notNull().default("discovered"),
    appliedAt: timestamp("applied_at", { withTimezone: true }),
    source: jobSource("source").notNull().default("manual"),
    atsName: text("ats_name"),
    atsReferenceId: text("ats_reference_id"),
    originalUrl: text("original_url"),
    outcome: text("outcome"),
    rejectionReason: text("rejection_reason"),
    notes: text("notes"),
    lastActivityAt: timestamp("last_activity_at", { withTimezone: true }).notNull().defaultNow(),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    index("applications_status_idx").on(t.workspaceId, t.status),
    index("applications_applied_idx").on(t.workspaceId, t.appliedAt),
    uniqueIndex("applications_active_job_key")
      .on(t.workspaceId, t.jobId)
      .where(sql`${t.status} not in ('rejected', 'withdrawn', 'closed', 'no_response')`),
    unique("applications_id_workspace_key").on(t.id, t.workspaceId),
    foreignKey({
      name: "applications_profile_fk",
      columns: [t.careerProfileId, t.workspaceId],
      foreignColumns: [careerProfiles.id, careerProfiles.workspaceId],
    }).onDelete("cascade"),
    foreignKey({
      name: "applications_job_fk",
      columns: [t.jobId, t.workspaceId],
      foreignColumns: [jobs.id, jobs.workspaceId],
    }).onDelete("cascade"),
    foreignKey({
      name: "applications_position_fk",
      columns: [t.careerPositionId, t.workspaceId],
      foreignColumns: [careerPositions.id, careerPositions.workspaceId],
    }).onDelete("set null"),
  ],
);

export const applicationEvents = pgTable(
  "application_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    applicationId: uuid("application_id").notNull(),
    eventType: applicationEventType("event_type").notNull(),
    fromStatus: applicationStatus("from_status"),
    toStatus: applicationStatus("to_status"),
    summary: text("summary"),
    payload: jsonb("payload").notNull().default(sql`'{}'::jsonb`),
    actorUserId: uuid("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    actorType: text("actor_type").notNull().default("user"),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("application_events_app_idx").on(t.applicationId, t.occurredAt),
    index("application_events_workspace_idx").on(t.workspaceId),
    foreignKey({
      name: "application_events_app_fk",
      columns: [t.applicationId, t.workspaceId],
      foreignColumns: [applications.id, applications.workspaceId],
    }).onDelete("cascade"),
  ],
);

export const applicationDocuments = pgTable(
  "application_documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    applicationId: uuid("application_id").notNull(),
    documentVersionId: uuid("document_version_id").notNull(),
    role: documentKind("role").notNull(),
    contentHash: text("content_hash").notNull(),
    isSubmitted: boolean("is_submitted").notNull().default(false),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("application_documents_app_idx").on(t.applicationId),
    uniqueIndex("application_documents_unique_key").on(
      t.applicationId,
      t.documentVersionId,
      t.role,
    ),
    unique("application_documents_id_workspace_key").on(t.id, t.workspaceId),
    foreignKey({
      name: "application_documents_app_fk",
      columns: [t.applicationId, t.workspaceId],
      foreignColumns: [applications.id, applications.workspaceId],
    }).onDelete("cascade"),
    foreignKey({
      name: "application_documents_version_fk",
      columns: [t.documentVersionId, t.workspaceId],
      foreignColumns: [documentVersions.id, documentVersions.workspaceId],
    }).onDelete("restrict"),
    check(
      "application_documents_submitted_chk",
      sql`(${t.isSubmitted} and ${t.submittedAt} is not null) or (not ${t.isSubmitted})`,
    ),
  ],
);

export const applicationAnswers = pgTable(
  "application_answers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    applicationId: uuid("application_id").notNull(),
    questionText: text("question_text").notNull(),
    answerText: text("answer_text"),
    answerJson: jsonb("answer_json"),
    isSensitive: boolean("is_sensitive").notNull().default(false),
    source: text("source").notNull().default("user"),
    reviewState: answerReviewState("review_state").notNull().default("pending"),
    reviewedBy: uuid("reviewed_by").references(() => users.id, { onDelete: "set null" }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    index("application_answers_app_idx").on(t.applicationId),
    index("application_answers_workspace_idx").on(t.workspaceId),
    foreignKey({
      name: "application_answers_app_fk",
      columns: [t.applicationId, t.workspaceId],
      foreignColumns: [applications.id, applications.workspaceId],
    }).onDelete("cascade"),
    check(
      "application_answers_sensitive_chk",
      sql`not (${t.isSensitive} and ${t.source} = 'ai_suggested' and ${t.reviewState} = 'approved' and ${t.reviewedAt} is null)`,
    ),
  ],
);

export const approvals = pgTable(
  "approvals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    applicationId: uuid("application_id").notNull(),
    approvalType: approvalType("approval_type").notNull(),
    approvedBy: uuid("approved_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    approvedDocumentVersionIds: uuid("approved_document_version_ids")
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
    payloadHash: text("payload_hash").notNull(),
    payload: jsonb("payload").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    consumedAt: timestamp("consumed_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    revokedBy: uuid("revoked_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("approvals_app_idx").on(t.applicationId, t.createdAt),
    unique("approvals_id_workspace_key").on(t.id, t.workspaceId),
    // At most one live approval of each type per application.
    uniqueIndex("approvals_one_live_per_app_key")
      .on(t.applicationId, t.approvalType)
      .where(sql`${t.consumedAt} is null and ${t.revokedAt} is null`),
    foreignKey({
      name: "approvals_app_fk",
      columns: [t.applicationId, t.workspaceId],
      foreignColumns: [applications.id, applications.workspaceId],
    }).onDelete("cascade"),
    check("approvals_expiry_chk", sql`${t.expiresAt} > ${t.createdAt}`),
    check(
      "approvals_consumed_chk",
      sql`${t.consumedAt} is null or ${t.consumedAt} >= ${t.createdAt}`,
    ),
    check(
      "approvals_revoked_chk",
      sql`${t.revokedAt} is null or ${t.revokedAt} >= ${t.createdAt}`,
    ),
    check("approvals_payload_hash_chk", sql`length(${t.payloadHash}) = 64`),
  ],
);

export const submissionAttempts = pgTable(
  "submission_attempts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    applicationId: uuid("application_id").notNull(),
    approvalId: uuid("approval_id"),
    idempotencyKey: text("idempotency_key").notNull(),
    state: automationStatus("state").notNull().default("queued"),
    targetUrl: text("target_url"),
    requestPayloadHash: text("request_payload_hash").notNull(),
    responseStatus: integer("response_status"),
    confirmationReference: text("confirmation_reference"),
    confirmationScreenshotPath: text("confirmation_screenshot_path"),
    errorCode: text("error_code"),
    errorDetail: text("error_detail"),
    startedAt: timestamp("started_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("submission_attempts_app_idx").on(t.applicationId, t.createdAt),
    uniqueIndex("submission_attempts_idempotency_key").on(t.idempotencyKey),
    uniqueIndex("submission_attempts_approval_key")
      .on(t.approvalId)
      .where(sql`${t.approvalId} is not null`),
    unique("submission_attempts_id_workspace_key").on(t.id, t.workspaceId),
    foreignKey({
      name: "submission_attempts_app_fk",
      columns: [t.applicationId, t.workspaceId],
      foreignColumns: [applications.id, applications.workspaceId],
    }).onDelete("cascade"),
    foreignKey({
      name: "submission_attempts_approval_fk",
      columns: [t.approvalId, t.workspaceId],
      foreignColumns: [approvals.id, approvals.workspaceId],
    }).onDelete("restrict"),
    check(
      "submission_attempts_payload_hash_chk",
      sql`length(${t.requestPayloadHash}) = 64`,
    ),
  ],
);

export const reminders = pgTable(
  "reminders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    applicationId: uuid("application_id"),
    kind: reminderKind("kind").notNull(),
    dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
    status: reminderStatus("status").notNull().default("pending"),
    note: text("note"),
    ...timestamps,
  },
  (t) => [
    index("reminders_due_idx")
      .on(t.workspaceId, t.dueAt)
      .where(sql`${t.status} = 'pending'`),
    foreignKey({
      name: "reminders_app_fk",
      columns: [t.applicationId, t.workspaceId],
      foreignColumns: [applications.id, applications.workspaceId],
    }).onDelete("cascade"),
  ],
);

// ==================================================================== ops

export const integrations = pgTable(
  "integrations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    provider: integrationProvider("provider").notNull(),
    accountEmail: text("account_email"),
    externalAccountId: text("external_account_id"),
    status: integrationStatus("status").notNull().default("pending"),
    scopes: text("scopes").array().notNull().default(sql`'{}'::text[]`),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    lastError: text("last_error"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    index("integrations_workspace_idx").on(t.workspaceId),
    uniqueIndex("integrations_scope_key").on(t.workspaceId, t.provider, t.accountEmail),
    unique("integrations_id_workspace_key").on(t.id, t.workspaceId),
  ],
);

export const integrationTokens = pgTable(
  "integration_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    integrationId: uuid("integration_id").notNull(),
    accessTokenEnc: text("access_token_enc"),
    refreshTokenEnc: text("refresh_token_enc"),
    tokenType: text("token_type"),
    scope: text("scope"),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    keyVersion: integer("key_version").notNull().default(1),
    vaultSecretId: uuid("vault_secret_id"),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("integration_tokens_integration_key").on(t.integrationId),
    foreignKey({
      name: "integration_tokens_integration_fk",
      columns: [t.integrationId, t.workspaceId],
      foreignColumns: [integrations.id, integrations.workspaceId],
    }).onDelete("cascade"),
  ],
);

export const emailEvents = pgTable(
  "email_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    integrationId: uuid("integration_id").notNull(),
    providerMessageId: text("provider_message_id").notNull(),
    threadId: text("thread_id"),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull(),
    fromAddress: text("from_address"),
    toAddresses: text("to_addresses").array().notNull().default(sql`'{}'::text[]`),
    subject: text("subject"),
    snippet: text("snippet"),
    classification: emailClassification("classification").notNull().default("unknown"),
    classificationConfidence: numeric("classification_confidence", { precision: 4, scale: 3 }),
    applicationId: uuid("application_id"),
    matchConfidence: numeric("match_confidence", { precision: 4, scale: 3 }),
    needsReview: boolean("needs_review").notNull().default(false),
    reviewedBy: uuid("reviewed_by").references(() => users.id, { onDelete: "set null" }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    rawStoragePath: text("raw_storage_path"),
    aiRunId: uuid("ai_run_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("email_events_provider_message_key").on(t.integrationId, t.providerMessageId),
    index("email_events_app_idx").on(t.applicationId, t.receivedAt),
    index("email_events_review_idx").on(t.workspaceId).where(sql`${t.needsReview}`),
    index("email_events_workspace_idx").on(t.workspaceId),
    foreignKey({
      name: "email_events_integration_fk",
      columns: [t.integrationId, t.workspaceId],
      foreignColumns: [integrations.id, integrations.workspaceId],
    }).onDelete("cascade"),
    foreignKey({
      name: "email_events_app_fk",
      columns: [t.applicationId, t.workspaceId],
      foreignColumns: [applications.id, applications.workspaceId],
    }).onDelete("set null"),
  ],
);

export const automationRuns = pgTable(
  "automation_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    applicationId: uuid("application_id"),
    worker: text("worker").notNull(),
    runnerVersion: text("runner_version"),
    status: automationStatus("status").notNull().default("queued"),
    targetUrl: text("target_url"),
    currentStep: text("current_step"),
    steps: jsonb("steps").notNull().default(sql`'[]'::jsonb`),
    artifacts: jsonb("artifacts").notNull().default(sql`'[]'::jsonb`),
    errorCode: text("error_code"),
    errorDetail: text("error_detail"),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("automation_runs_app_idx").on(t.applicationId, t.createdAt),
    index("automation_runs_workspace_idx").on(t.workspaceId),
    foreignKey({
      name: "automation_runs_app_fk",
      columns: [t.applicationId, t.workspaceId],
      foreignColumns: [applications.id, applications.workspaceId],
    }).onDelete("cascade"),
  ],
);

export const aiRuns = pgTable(
  "ai_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    agent: text("agent").notNull(),
    task: text("task").notNull(),
    provider: text("provider").notNull(),
    model: text("model").notNull(),
    promptKey: text("prompt_key").notNull(),
    promptVersion: text("prompt_version").notNull(),
    relatedJobId: uuid("related_job_id"),
    relatedDocumentId: uuid("related_document_id"),
    relatedApplicationId: uuid("related_application_id"),
    inputHash: text("input_hash").notNull(),
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    estimatedCostUsd: numeric("estimated_cost_usd", { precision: 12, scale: 6 }),
    durationMs: integer("duration_ms"),
    status: aiRunStatus("status").notNull().default("pending"),
    validation: jsonb("validation").notNull().default(sql`'{}'::jsonb`),
    errorCode: text("error_code"),
    errorDetail: text("error_detail"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (t) => [
    index("ai_runs_workspace_idx").on(t.workspaceId, t.createdAt),
    index("ai_runs_task_idx").on(t.workspaceId, t.task, t.status),
  ],
);

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id").references(() => workspaces.id, { onDelete: "cascade" }),
    actorUserId: uuid("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    actorType: text("actor_type").notNull().default("user"),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: uuid("entity_id"),
    before: jsonb("before"),
    after: jsonb("after"),
    ip: text("ip"),
    userAgent: text("user_agent"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("audit_logs_entity_idx").on(t.entityType, t.entityId, t.createdAt),
    index("audit_logs_workspace_idx").on(t.workspaceId, t.createdAt),
  ],
);
