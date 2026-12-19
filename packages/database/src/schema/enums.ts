import { pgEnum } from "drizzle-orm/pg-core";

export const workspaceRole = pgEnum("workspace_role", ["owner", "admin", "member"]);
export const verificationStatus = pgEnum("verification_status", [
  "verified",
  "user_confirmed",
  "needs_evidence",
  "excluded",
]);
export const ownershipScope = pgEnum("ownership_scope", [
  "implementation",
  "technical_decisions",
  "project_coordination",
  "client_communication",
  "product_ownership",
  "people_management",
]);
export const workMode = pgEnum("work_mode", ["onsite", "hybrid", "remote", "unspecified"]);
export const employmentType = pgEnum("employment_type", [
  "full_time",
  "part_time",
  "contract",
  "internship",
  "freelance",
  "unspecified",
]);
export const compensationPeriod = pgEnum("compensation_period", [
  "annual",
  "monthly",
  "daily",
  "hourly",
]);
export const jobSource = pgEnum("job_source", [
  "linkedin",
  "naukri",
  "wellfound",
  "instahyre",
  "foundit",
  "indeed",
  "company_site",
  "workday",
  "greenhouse",
  "lever",
  "ashby",
  "smartrecruiters",
  "manual",
  "url_import",
  "file_upload",
  "email_alert",
  "other",
]);
export const jobFeedProvider = pgEnum("job_feed_provider", [
  "greenhouse",
  "lever",
  "ashby",
  "smartrecruiters",
]);
export const jobStatus = pgEnum("job_status", [
  "new",
  "shortlisted",
  "archived",
  "expired",
  "closed",
]);
export const requirementKind = pgEnum("requirement_kind", [
  "skill",
  "experience",
  "education",
  "certification",
  "responsibility",
  "other",
]);
export const matchBand = pgEnum("match_band", [
  "excellent",
  "strong",
  "possible",
  "low_priority",
]);
export const applicationStatus = pgEnum("application_status", [
  "discovered",
  "shortlisted",
  "preparing",
  "ready_for_approval",
  "approved",
  "submitted",
  "screening",
  "interview",
  "offer",
  "rejected",
  "withdrawn",
  "on_hold",
  "closed",
  "no_response",
]);
export const applicationEventType = pgEnum("application_event_type", [
  "status_change",
  "note",
  "document_attached",
  "approval_granted",
  "approval_revoked",
  "submission_requested",
  "submission_completed",
  "submission_failed",
  "email_received",
  "followup_scheduled",
  "reminder_due",
]);
export const documentKind = pgEnum("document_kind", [
  "resume",
  "cover_letter",
  "portfolio_brief",
  "outreach_message",
  "interview_brief",
  "other",
]);
export const documentStatus = pgEnum("document_status", [
  "draft",
  "ready",
  "approved",
  "superseded",
  "archived",
]);
export const documentEngine = pgEnum("document_engine", ["docx", "html_pdf", "react_pdf"]);
export const claimFactType = pgEnum("claim_fact_type", [
  "profile",
  "experience",
  "project",
  "skill",
  "achievement",
  "education",
  "certification",
]);
export const approvalType = pgEnum("approval_type", [
  "application_submission",
  "document_publish",
  "answer_payload",
]);
export const answerReviewState = pgEnum("answer_review_state", [
  "pending",
  "approved",
  "rejected",
]);
export const integrationProvider = pgEnum("integration_provider", [
  "gmail",
  "google_calendar",
  "linkedin",
  "naukri",
  "other",
]);
export const integrationStatus = pgEnum("integration_status", [
  "pending",
  "active",
  "expired",
  "revoked",
  "error",
]);
export const emailClassification = pgEnum("email_classification", [
  "application_confirmation",
  "rejection",
  "interview_invitation",
  "assessment",
  "recruiter_message",
  "offer",
  "info_request",
  "unrelated",
  "unknown",
]);
export const automationStatus = pgEnum("automation_status", [
  "queued",
  "preparing",
  "awaiting_approval",
  "submitting",
  "submitted",
  "failed",
  "aborted",
]);
export const aiRunStatus = pgEnum("ai_run_status", [
  "pending",
  "running",
  "succeeded",
  "failed",
  "rejected_by_validation",
  "cancelled",
]);
export const reminderKind = pgEnum("reminder_kind", [
  "follow_up",
  "deadline",
  "stale_application",
  "document_expiry",
]);
export const reminderStatus = pgEnum("reminder_status", [
  "pending",
  "notified",
  "dismissed",
  "done",
]);
