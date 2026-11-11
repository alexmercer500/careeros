CREATE SCHEMA "auth";
--> statement-breakpoint
CREATE TYPE "public"."ai_run_status" AS ENUM('pending', 'running', 'succeeded', 'failed', 'rejected_by_validation', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."answer_review_state" AS ENUM('pending', 'approved', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."application_event_type" AS ENUM('status_change', 'note', 'document_attached', 'approval_granted', 'approval_revoked', 'submission_requested', 'submission_completed', 'submission_failed', 'email_received', 'followup_scheduled', 'reminder_due');--> statement-breakpoint
CREATE TYPE "public"."application_status" AS ENUM('discovered', 'shortlisted', 'preparing', 'ready_for_approval', 'approved', 'submitted', 'screening', 'interview', 'offer', 'rejected', 'withdrawn', 'on_hold', 'closed', 'no_response');--> statement-breakpoint
CREATE TYPE "public"."approval_type" AS ENUM('application_submission', 'document_publish', 'answer_payload');--> statement-breakpoint
CREATE TYPE "public"."automation_status" AS ENUM('queued', 'preparing', 'awaiting_approval', 'submitting', 'submitted', 'failed', 'aborted');--> statement-breakpoint
CREATE TYPE "public"."claim_fact_type" AS ENUM('profile', 'experience', 'project', 'skill', 'achievement', 'education', 'certification');--> statement-breakpoint
CREATE TYPE "public"."compensation_period" AS ENUM('annual', 'monthly', 'daily', 'hourly');--> statement-breakpoint
CREATE TYPE "public"."document_engine" AS ENUM('docx', 'html_pdf', 'react_pdf');--> statement-breakpoint
CREATE TYPE "public"."document_kind" AS ENUM('resume', 'cover_letter', 'portfolio_brief', 'outreach_message', 'interview_brief', 'other');--> statement-breakpoint
CREATE TYPE "public"."document_status" AS ENUM('draft', 'ready', 'approved', 'superseded', 'archived');--> statement-breakpoint
CREATE TYPE "public"."email_classification" AS ENUM('application_confirmation', 'rejection', 'interview_invitation', 'assessment', 'recruiter_message', 'offer', 'info_request', 'unrelated', 'unknown');--> statement-breakpoint
CREATE TYPE "public"."employment_type" AS ENUM('full_time', 'part_time', 'contract', 'internship', 'freelance', 'unspecified');--> statement-breakpoint
CREATE TYPE "public"."integration_provider" AS ENUM('gmail', 'google_calendar', 'linkedin', 'naukri', 'other');--> statement-breakpoint
CREATE TYPE "public"."integration_status" AS ENUM('pending', 'active', 'expired', 'revoked', 'error');--> statement-breakpoint
CREATE TYPE "public"."job_source" AS ENUM('linkedin', 'naukri', 'wellfound', 'instahyre', 'foundit', 'indeed', 'company_site', 'workday', 'greenhouse', 'lever', 'manual', 'url_import', 'file_upload', 'email_alert', 'other');--> statement-breakpoint
CREATE TYPE "public"."job_status" AS ENUM('new', 'shortlisted', 'archived', 'expired', 'closed');--> statement-breakpoint
CREATE TYPE "public"."match_band" AS ENUM('excellent', 'strong', 'possible', 'low_priority');--> statement-breakpoint
CREATE TYPE "public"."ownership_scope" AS ENUM('implementation', 'technical_decisions', 'project_coordination', 'client_communication', 'product_ownership', 'people_management');--> statement-breakpoint
CREATE TYPE "public"."reminder_kind" AS ENUM('follow_up', 'deadline', 'stale_application', 'document_expiry');--> statement-breakpoint
CREATE TYPE "public"."reminder_status" AS ENUM('pending', 'notified', 'dismissed', 'done');--> statement-breakpoint
CREATE TYPE "public"."requirement_kind" AS ENUM('skill', 'experience', 'education', 'certification', 'responsibility', 'other');--> statement-breakpoint
CREATE TYPE "public"."verification_status" AS ENUM('verified', 'user_confirmed', 'needs_evidence', 'excluded');--> statement-breakpoint
CREATE TYPE "public"."work_mode" AS ENUM('onsite', 'hybrid', 'remote', 'unspecified');--> statement-breakpoint
CREATE TYPE "public"."workspace_role" AS ENUM('owner', 'admin', 'member');--> statement-breakpoint
CREATE TABLE "achievements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"career_profile_id" uuid NOT NULL,
	"experience_id" uuid,
	"project_id" uuid,
	"description" text NOT NULL,
	"metric_value" numeric(12, 2),
	"metric_unit" text,
	"metric_context" text,
	"evidence_url" text,
	"evidence_note" text,
	"verification" "verification_status" DEFAULT 'needs_evidence' NOT NULL,
	"resume_approved" boolean DEFAULT false NOT NULL,
	"approved_by" uuid,
	"approved_at" timestamp with time zone,
	"source" text DEFAULT 'manual' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "achievements_id_workspace_key" UNIQUE("id","workspace_id"),
	CONSTRAINT "achievements_approval_chk" CHECK (not ("achievements"."resume_approved" and "achievements"."verification" in ('needs_evidence', 'excluded'))),
	CONSTRAINT "achievements_metric_chk" CHECK (not ("achievements"."resume_approved" and "achievements"."metric_value" is not null and "achievements"."evidence_url" is null and "achievements"."evidence_note" is null))
);
--> statement-breakpoint
CREATE TABLE "ai_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"agent" text NOT NULL,
	"task" text NOT NULL,
	"provider" text NOT NULL,
	"model" text NOT NULL,
	"prompt_key" text NOT NULL,
	"prompt_version" text NOT NULL,
	"related_job_id" uuid,
	"related_document_id" uuid,
	"related_application_id" uuid,
	"input_hash" text NOT NULL,
	"input_tokens" integer,
	"output_tokens" integer,
	"estimated_cost_usd" numeric(12, 6),
	"duration_ms" integer,
	"status" "ai_run_status" DEFAULT 'pending' NOT NULL,
	"validation" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"error_code" text,
	"error_detail" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "application_answers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"application_id" uuid NOT NULL,
	"question_text" text NOT NULL,
	"answer_text" text,
	"answer_json" jsonb,
	"is_sensitive" boolean DEFAULT false NOT NULL,
	"source" text DEFAULT 'user' NOT NULL,
	"review_state" "answer_review_state" DEFAULT 'pending' NOT NULL,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "application_answers_sensitive_chk" CHECK (not ("application_answers"."is_sensitive" and "application_answers"."source" = 'ai_suggested' and "application_answers"."review_state" = 'approved' and "application_answers"."reviewed_at" is null))
);
--> statement-breakpoint
CREATE TABLE "application_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"application_id" uuid NOT NULL,
	"document_version_id" uuid NOT NULL,
	"role" "document_kind" NOT NULL,
	"content_hash" text NOT NULL,
	"is_submitted" boolean DEFAULT false NOT NULL,
	"submitted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "application_documents_id_workspace_key" UNIQUE("id","workspace_id"),
	CONSTRAINT "application_documents_submitted_chk" CHECK (("application_documents"."is_submitted" and "application_documents"."submitted_at" is not null) or (not "application_documents"."is_submitted"))
);
--> statement-breakpoint
CREATE TABLE "application_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"application_id" uuid NOT NULL,
	"event_type" "application_event_type" NOT NULL,
	"from_status" "application_status",
	"to_status" "application_status",
	"summary" text,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"actor_user_id" uuid,
	"actor_type" text DEFAULT 'user' NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "applications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"career_profile_id" uuid NOT NULL,
	"job_id" uuid NOT NULL,
	"career_position_id" uuid,
	"status" "application_status" DEFAULT 'discovered' NOT NULL,
	"applied_at" timestamp with time zone,
	"source" "job_source" DEFAULT 'manual' NOT NULL,
	"ats_name" text,
	"ats_reference_id" text,
	"original_url" text,
	"outcome" text,
	"rejection_reason" text,
	"notes" text,
	"last_activity_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "applications_id_workspace_key" UNIQUE("id","workspace_id")
);
--> statement-breakpoint
CREATE TABLE "approvals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"application_id" uuid NOT NULL,
	"approval_type" "approval_type" NOT NULL,
	"approved_by" uuid NOT NULL,
	"approved_document_version_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"payload_hash" text NOT NULL,
	"payload" jsonb NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"consumed_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"revoked_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "approvals_id_workspace_key" UNIQUE("id","workspace_id"),
	CONSTRAINT "approvals_expiry_chk" CHECK ("approvals"."expires_at" > "approvals"."created_at"),
	CONSTRAINT "approvals_consumed_chk" CHECK ("approvals"."consumed_at" is null or "approvals"."consumed_at" >= "approvals"."created_at"),
	CONSTRAINT "approvals_revoked_chk" CHECK ("approvals"."revoked_at" is null or "approvals"."revoked_at" >= "approvals"."created_at"),
	CONSTRAINT "approvals_payload_hash_chk" CHECK (length("approvals"."payload_hash") = 64)
);
--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid,
	"actor_user_id" uuid,
	"actor_type" text DEFAULT 'user' NOT NULL,
	"action" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" uuid,
	"before" jsonb,
	"after" jsonb,
	"ip" text,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "automation_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"application_id" uuid,
	"worker" text NOT NULL,
	"runner_version" text,
	"status" "automation_status" DEFAULT 'queued' NOT NULL,
	"target_url" text,
	"current_step" text,
	"steps" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"artifacts" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"error_code" text,
	"error_detail" text,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "career_position_achievements" (
	"workspace_id" uuid NOT NULL,
	"position_id" uuid NOT NULL,
	"achievement_id" uuid NOT NULL,
	"rank" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "career_position_achievements_position_id_achievement_id_pk" PRIMARY KEY("position_id","achievement_id")
);
--> statement-breakpoint
CREATE TABLE "career_position_projects" (
	"workspace_id" uuid NOT NULL,
	"position_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"rank" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "career_position_projects_position_id_project_id_pk" PRIMARY KEY("position_id","project_id")
);
--> statement-breakpoint
CREATE TABLE "career_position_skills" (
	"workspace_id" uuid NOT NULL,
	"position_id" uuid NOT NULL,
	"skill_id" uuid NOT NULL,
	"rank" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "career_position_skills_position_id_skill_id_pk" PRIMARY KEY("position_id","skill_id")
);
--> statement-breakpoint
CREATE TABLE "career_positions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"career_profile_id" uuid NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"headline" text,
	"summary" text,
	"preferred_titles" text[] DEFAULT '{}'::text[] NOT NULL,
	"target_seniority" text,
	"is_default" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "career_positions_id_workspace_key" UNIQUE("id","workspace_id")
);
--> statement-breakpoint
CREATE TABLE "career_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"full_name" text,
	"phone" text,
	"city" text,
	"country" text DEFAULT 'India' NOT NULL,
	"headline" text,
	"summary" text,
	"current_designation" text,
	"current_company" text,
	"total_experience_months" integer,
	"notice_period_days" integer,
	"linkedin_url" text,
	"github_url" text,
	"portfolio_url" text,
	"other_links" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"is_primary" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "career_profiles_id_workspace_key" UNIQUE("id","workspace_id"),
	CONSTRAINT "career_profiles_experience_chk" CHECK ("career_profiles"."total_experience_months" is null or "career_profiles"."total_experience_months" >= 0),
	CONSTRAINT "career_profiles_notice_chk" CHECK ("career_profiles"."notice_period_days" is null or "career_profiles"."notice_period_days" >= 0)
);
--> statement-breakpoint
CREATE TABLE "certifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"career_profile_id" uuid NOT NULL,
	"name" text NOT NULL,
	"issuer" text,
	"issued_on" date,
	"expires_on" date,
	"credential_url" text,
	"credential_id" text,
	"verification" "verification_status" DEFAULT 'user_confirmed' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "certifications_id_workspace_key" UNIQUE("id","workspace_id")
);
--> statement-breakpoint
CREATE TABLE "document_claims" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"document_version_id" uuid NOT NULL,
	"section" text,
	"claim_text" text NOT NULL,
	"fact_type" "claim_fact_type" NOT NULL,
	"fact_id" uuid,
	"fact_path" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "document_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"kind" "document_kind" NOT NULL,
	"engine" "document_engine" NOT NULL,
	"config" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"is_system" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "document_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"version_no" integer NOT NULL,
	"content" jsonb NOT NULL,
	"content_hash" text NOT NULL,
	"status" "document_status" DEFAULT 'draft' NOT NULL,
	"source_version_id" uuid,
	"job_id" uuid,
	"ai_run_id" uuid,
	"pdf_path" text,
	"docx_path" text,
	"rendered_at" timestamp with time zone,
	"rendered_bytes" integer,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "document_versions_id_workspace_key" UNIQUE("id","workspace_id"),
	CONSTRAINT "document_versions_version_chk" CHECK ("document_versions"."version_no" > 0)
);
--> statement-breakpoint
CREATE TABLE "documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"career_profile_id" uuid NOT NULL,
	"kind" "document_kind" NOT NULL,
	"title" text NOT NULL,
	"template_id" uuid,
	"is_master" boolean DEFAULT false NOT NULL,
	"status" "document_status" DEFAULT 'draft' NOT NULL,
	"current_version_id" uuid,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "documents_id_workspace_key" UNIQUE("id","workspace_id")
);
--> statement-breakpoint
CREATE TABLE "educations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"career_profile_id" uuid NOT NULL,
	"institution" text NOT NULL,
	"degree" text,
	"field_of_study" text,
	"start_date" date,
	"end_date" date,
	"grade" text,
	"verification" "verification_status" DEFAULT 'user_confirmed' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "educations_id_workspace_key" UNIQUE("id","workspace_id")
);
--> statement-breakpoint
CREATE TABLE "email_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"integration_id" uuid NOT NULL,
	"provider_message_id" text NOT NULL,
	"thread_id" text,
	"received_at" timestamp with time zone NOT NULL,
	"from_address" text,
	"to_addresses" text[] DEFAULT '{}'::text[] NOT NULL,
	"subject" text,
	"snippet" text,
	"classification" "email_classification" DEFAULT 'unknown' NOT NULL,
	"classification_confidence" numeric(4, 3),
	"application_id" uuid,
	"match_confidence" numeric(4, 3),
	"needs_review" boolean DEFAULT false NOT NULL,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"raw_storage_path" text,
	"ai_run_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "experiences" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"career_profile_id" uuid NOT NULL,
	"company" text NOT NULL,
	"company_url" text,
	"designation" text NOT NULL,
	"employment_type" "employment_type" DEFAULT 'full_time' NOT NULL,
	"location" text,
	"work_mode" "work_mode" DEFAULT 'unspecified' NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date,
	"is_current" boolean DEFAULT false NOT NULL,
	"client_name" text,
	"client_involvement" text,
	"responsibilities" text[] DEFAULT '{}'::text[] NOT NULL,
	"technologies" text[] DEFAULT '{}'::text[] NOT NULL,
	"ownership_scope" "ownership_scope"[] DEFAULT '{}'::ownership_scope[] NOT NULL,
	"summary" text,
	"verification" "verification_status" DEFAULT 'needs_evidence' NOT NULL,
	"source" text DEFAULT 'manual' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "experiences_id_workspace_key" UNIQUE("id","workspace_id"),
	CONSTRAINT "experiences_dates_chk" CHECK ("experiences"."end_date" is null or "experiences"."end_date" >= "experiences"."start_date"),
	CONSTRAINT "experiences_current_chk" CHECK (not "experiences"."is_current" or "experiences"."end_date" is null)
);
--> statement-breakpoint
CREATE TABLE "integration_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"integration_id" uuid NOT NULL,
	"access_token_enc" text,
	"refresh_token_enc" text,
	"token_type" text,
	"scope" text,
	"expires_at" timestamp with time zone,
	"key_version" integer DEFAULT 1 NOT NULL,
	"vault_secret_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "integrations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"provider" "integration_provider" NOT NULL,
	"account_email" text,
	"external_account_id" text,
	"status" "integration_status" DEFAULT 'pending' NOT NULL,
	"scopes" text[] DEFAULT '{}'::text[] NOT NULL,
	"expires_at" timestamp with time zone,
	"last_synced_at" timestamp with time zone,
	"last_error" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "integrations_id_workspace_key" UNIQUE("id","workspace_id")
);
--> statement-breakpoint
CREATE TABLE "job_preferences" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"career_profile_id" uuid NOT NULL,
	"target_titles" text[] DEFAULT '{}'::text[] NOT NULL,
	"locations" text[] DEFAULT '{}'::text[] NOT NULL,
	"work_modes" "work_mode"[] DEFAULT '{}'::work_mode[] NOT NULL,
	"employment_types" "employment_type"[] DEFAULT '{}'::employment_type[] NOT NULL,
	"min_compensation" numeric(14, 2),
	"max_compensation" numeric(14, 2),
	"currency" char(3) DEFAULT 'INR' NOT NULL,
	"compensation_period" "compensation_period" DEFAULT 'annual' NOT NULL,
	"willing_to_relocate" boolean DEFAULT false NOT NULL,
	"notice_period_days" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "job_preferences_comp_chk" CHECK ("job_preferences"."min_compensation" is null or "job_preferences"."max_compensation" is null or "job_preferences"."max_compensation" >= "job_preferences"."min_compensation")
);
--> statement-breakpoint
CREATE TABLE "job_requirements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"job_id" uuid NOT NULL,
	"kind" "requirement_kind" NOT NULL,
	"label" text NOT NULL,
	"is_hard" boolean DEFAULT false NOT NULL,
	"min_years" numeric(4, 1),
	"weight" numeric(4, 3),
	"details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "job_requirements_id_workspace_key" UNIQUE("id","workspace_id"),
	CONSTRAINT "job_requirements_weight_chk" CHECK ("job_requirements"."weight" is null or ("job_requirements"."weight" >= 0 and "job_requirements"."weight" <= 1))
);
--> statement-breakpoint
CREATE TABLE "jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"career_profile_id" uuid,
	"title" text NOT NULL,
	"company" text NOT NULL,
	"company_domain" text,
	"description" text NOT NULL,
	"description_hash" text NOT NULL,
	"dedupe_key" text,
	"source" "job_source" NOT NULL,
	"source_url" text,
	"external_id" text,
	"location_text" text,
	"work_mode" "work_mode" DEFAULT 'unspecified' NOT NULL,
	"employment_type" "employment_type" DEFAULT 'unspecified' NOT NULL,
	"experience_min_years" numeric(4, 1),
	"experience_max_years" numeric(4, 1),
	"compensation_min" numeric(14, 2),
	"compensation_max" numeric(14, 2),
	"compensation_currency" char(3),
	"compensation_period" "compensation_period",
	"posted_at" timestamp with time zone,
	"discovered_at" timestamp with time zone DEFAULT now() NOT NULL,
	"application_deadline" date,
	"status" "job_status" DEFAULT 'new' NOT NULL,
	"duplicate_of_job_id" uuid,
	"raw_payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "jobs_id_workspace_key" UNIQUE("id","workspace_id"),
	CONSTRAINT "jobs_experience_chk" CHECK ("jobs"."experience_min_years" is null or "jobs"."experience_max_years" is null or "jobs"."experience_max_years" >= "jobs"."experience_min_years"),
	CONSTRAINT "jobs_duplicate_self_chk" CHECK ("jobs"."duplicate_of_job_id" is null or "jobs"."duplicate_of_job_id" <> "jobs"."id")
);
--> statement-breakpoint
CREATE TABLE "match_assessments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"job_id" uuid NOT NULL,
	"career_position_id" uuid,
	"profile_snapshot_hash" text NOT NULL,
	"overall_score" numeric(5, 2) NOT NULL,
	"band" "match_band" NOT NULL,
	"dimension_scores" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"matching_skills" text[] DEFAULT '{}'::text[] NOT NULL,
	"missing_skills" text[] DEFAULT '{}'::text[] NOT NULL,
	"experience_gaps" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"seniority_concerns" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"hard_requirement_failures" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"reasons_for" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"reasons_against" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"confidence" numeric(4, 3),
	"weights_version" text NOT NULL,
	"prompt_version" text NOT NULL,
	"model_provider" text NOT NULL,
	"model_name" text NOT NULL,
	"ai_run_id" uuid,
	"input_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "match_assessments_id_workspace_key" UNIQUE("id","workspace_id"),
	CONSTRAINT "match_assessments_score_chk" CHECK ("match_assessments"."overall_score" between 0 and 100),
	CONSTRAINT "match_assessments_hard_gate_chk" CHECK (jsonb_array_length("match_assessments"."hard_requirement_failures") = 0 or "match_assessments"."band" in ('possible', 'low_priority'))
);
--> statement-breakpoint
CREATE TABLE "projects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"career_profile_id" uuid NOT NULL,
	"experience_id" uuid,
	"name" text NOT NULL,
	"role" text,
	"summary" text,
	"description" text,
	"url" text,
	"start_date" date,
	"end_date" date,
	"technologies" text[] DEFAULT '{}'::text[] NOT NULL,
	"metrics" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"verification" "verification_status" DEFAULT 'needs_evidence' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "projects_id_workspace_key" UNIQUE("id","workspace_id"),
	CONSTRAINT "projects_dates_chk" CHECK ("projects"."end_date" is null or "projects"."start_date" is null or "projects"."end_date" >= "projects"."start_date")
);
--> statement-breakpoint
CREATE TABLE "reminders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"application_id" uuid,
	"kind" "reminder_kind" NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"status" "reminder_status" DEFAULT 'pending' NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "skills" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"career_profile_id" uuid NOT NULL,
	"name" text NOT NULL,
	"category" text,
	"proficiency" smallint,
	"years_experience" numeric(4, 1),
	"last_used" date,
	"is_priority" boolean DEFAULT false NOT NULL,
	"verification" "verification_status" DEFAULT 'user_confirmed' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "skills_id_workspace_key" UNIQUE("id","workspace_id"),
	CONSTRAINT "skills_proficiency_chk" CHECK ("skills"."proficiency" is null or "skills"."proficiency" between 1 and 5)
);
--> statement-breakpoint
CREATE TABLE "submission_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"application_id" uuid NOT NULL,
	"approval_id" uuid,
	"idempotency_key" text NOT NULL,
	"state" "automation_status" DEFAULT 'queued' NOT NULL,
	"target_url" text,
	"request_payload_hash" text NOT NULL,
	"response_status" integer,
	"confirmation_reference" text,
	"confirmation_screenshot_path" text,
	"error_code" text,
	"error_detail" text,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "submission_attempts_id_workspace_key" UNIQUE("id","workspace_id"),
	CONSTRAINT "submission_attempts_payload_hash_chk" CHECK (length("submission_attempts"."request_payload_hash") = 64)
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"full_name" text,
	"avatar_url" text,
	"timezone" text DEFAULT 'Asia/Kolkata' NOT NULL,
	"locale" text DEFAULT 'en-IN' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "workspace_members" (
	"workspace_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" "workspace_role" DEFAULT 'member' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workspace_members_workspace_id_user_id_pk" PRIMARY KEY("workspace_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "workspaces" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"owner_id" uuid NOT NULL,
	"default_currency" char(3) DEFAULT 'INR' NOT NULL,
	"is_personal" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "auth"."account" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"id_token" text,
	"password" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "auth"."session" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"token" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "auth"."user" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "auth"."verification" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "achievements" ADD CONSTRAINT "achievements_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "achievements" ADD CONSTRAINT "achievements_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "achievements" ADD CONSTRAINT "achievements_profile_fk" FOREIGN KEY ("career_profile_id","workspace_id") REFERENCES "public"."career_profiles"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "achievements" ADD CONSTRAINT "achievements_experience_fk" FOREIGN KEY ("experience_id","workspace_id") REFERENCES "public"."experiences"("id","workspace_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "achievements" ADD CONSTRAINT "achievements_project_fk" FOREIGN KEY ("project_id","workspace_id") REFERENCES "public"."projects"("id","workspace_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_runs" ADD CONSTRAINT "ai_runs_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application_answers" ADD CONSTRAINT "application_answers_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application_answers" ADD CONSTRAINT "application_answers_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application_answers" ADD CONSTRAINT "application_answers_app_fk" FOREIGN KEY ("application_id","workspace_id") REFERENCES "public"."applications"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application_documents" ADD CONSTRAINT "application_documents_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application_documents" ADD CONSTRAINT "application_documents_app_fk" FOREIGN KEY ("application_id","workspace_id") REFERENCES "public"."applications"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application_documents" ADD CONSTRAINT "application_documents_version_fk" FOREIGN KEY ("document_version_id","workspace_id") REFERENCES "public"."document_versions"("id","workspace_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application_events" ADD CONSTRAINT "application_events_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application_events" ADD CONSTRAINT "application_events_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application_events" ADD CONSTRAINT "application_events_app_fk" FOREIGN KEY ("application_id","workspace_id") REFERENCES "public"."applications"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_profile_fk" FOREIGN KEY ("career_profile_id","workspace_id") REFERENCES "public"."career_profiles"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_job_fk" FOREIGN KEY ("job_id","workspace_id") REFERENCES "public"."jobs"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_position_fk" FOREIGN KEY ("career_position_id","workspace_id") REFERENCES "public"."career_positions"("id","workspace_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_revoked_by_users_id_fk" FOREIGN KEY ("revoked_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_app_fk" FOREIGN KEY ("application_id","workspace_id") REFERENCES "public"."applications"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automation_runs" ADD CONSTRAINT "automation_runs_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automation_runs" ADD CONSTRAINT "automation_runs_app_fk" FOREIGN KEY ("application_id","workspace_id") REFERENCES "public"."applications"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "career_position_achievements" ADD CONSTRAINT "career_position_achievements_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "career_position_achievements" ADD CONSTRAINT "cpa_position_fk" FOREIGN KEY ("position_id","workspace_id") REFERENCES "public"."career_positions"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "career_position_achievements" ADD CONSTRAINT "cpa_achievement_fk" FOREIGN KEY ("achievement_id","workspace_id") REFERENCES "public"."achievements"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "career_position_projects" ADD CONSTRAINT "career_position_projects_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "career_position_projects" ADD CONSTRAINT "cpp_position_fk" FOREIGN KEY ("position_id","workspace_id") REFERENCES "public"."career_positions"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "career_position_projects" ADD CONSTRAINT "cpp_project_fk" FOREIGN KEY ("project_id","workspace_id") REFERENCES "public"."projects"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "career_position_skills" ADD CONSTRAINT "career_position_skills_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "career_position_skills" ADD CONSTRAINT "cps_position_fk" FOREIGN KEY ("position_id","workspace_id") REFERENCES "public"."career_positions"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "career_position_skills" ADD CONSTRAINT "cps_skill_fk" FOREIGN KEY ("skill_id","workspace_id") REFERENCES "public"."skills"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "career_positions" ADD CONSTRAINT "career_positions_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "career_positions" ADD CONSTRAINT "career_positions_profile_fk" FOREIGN KEY ("career_profile_id","workspace_id") REFERENCES "public"."career_profiles"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "career_profiles" ADD CONSTRAINT "career_profiles_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "career_profiles" ADD CONSTRAINT "career_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "certifications" ADD CONSTRAINT "certifications_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "certifications" ADD CONSTRAINT "certifications_profile_fk" FOREIGN KEY ("career_profile_id","workspace_id") REFERENCES "public"."career_profiles"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_claims" ADD CONSTRAINT "document_claims_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_claims" ADD CONSTRAINT "document_claims_version_fk" FOREIGN KEY ("document_version_id","workspace_id") REFERENCES "public"."document_versions"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_templates" ADD CONSTRAINT "document_templates_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_versions" ADD CONSTRAINT "document_versions_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_versions" ADD CONSTRAINT "document_versions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_versions" ADD CONSTRAINT "document_versions_doc_fk" FOREIGN KEY ("document_id","workspace_id") REFERENCES "public"."documents"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_versions" ADD CONSTRAINT "document_versions_source_fk" FOREIGN KEY ("source_version_id","workspace_id") REFERENCES "public"."document_versions"("id","workspace_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_versions" ADD CONSTRAINT "document_versions_job_fk" FOREIGN KEY ("job_id","workspace_id") REFERENCES "public"."jobs"("id","workspace_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_template_id_document_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."document_templates"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_profile_fk" FOREIGN KEY ("career_profile_id","workspace_id") REFERENCES "public"."career_profiles"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "educations" ADD CONSTRAINT "educations_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "educations" ADD CONSTRAINT "educations_profile_fk" FOREIGN KEY ("career_profile_id","workspace_id") REFERENCES "public"."career_profiles"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_events" ADD CONSTRAINT "email_events_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_events" ADD CONSTRAINT "email_events_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_events" ADD CONSTRAINT "email_events_integration_fk" FOREIGN KEY ("integration_id","workspace_id") REFERENCES "public"."integrations"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_events" ADD CONSTRAINT "email_events_app_fk" FOREIGN KEY ("application_id","workspace_id") REFERENCES "public"."applications"("id","workspace_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "experiences" ADD CONSTRAINT "experiences_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "experiences" ADD CONSTRAINT "experiences_profile_fk" FOREIGN KEY ("career_profile_id","workspace_id") REFERENCES "public"."career_profiles"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integration_tokens" ADD CONSTRAINT "integration_tokens_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integration_tokens" ADD CONSTRAINT "integration_tokens_integration_fk" FOREIGN KEY ("integration_id","workspace_id") REFERENCES "public"."integrations"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integrations" ADD CONSTRAINT "integrations_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integrations" ADD CONSTRAINT "integrations_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_preferences" ADD CONSTRAINT "job_preferences_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_preferences" ADD CONSTRAINT "job_preferences_profile_fk" FOREIGN KEY ("career_profile_id","workspace_id") REFERENCES "public"."career_profiles"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_requirements" ADD CONSTRAINT "job_requirements_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_requirements" ADD CONSTRAINT "job_requirements_job_fk" FOREIGN KEY ("job_id","workspace_id") REFERENCES "public"."jobs"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_profile_fk" FOREIGN KEY ("career_profile_id","workspace_id") REFERENCES "public"."career_profiles"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_duplicate_fk" FOREIGN KEY ("duplicate_of_job_id","workspace_id") REFERENCES "public"."jobs"("id","workspace_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_assessments" ADD CONSTRAINT "match_assessments_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_assessments" ADD CONSTRAINT "match_assessments_job_fk" FOREIGN KEY ("job_id","workspace_id") REFERENCES "public"."jobs"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_assessments" ADD CONSTRAINT "match_assessments_position_fk" FOREIGN KEY ("career_position_id","workspace_id") REFERENCES "public"."career_positions"("id","workspace_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_profile_fk" FOREIGN KEY ("career_profile_id","workspace_id") REFERENCES "public"."career_profiles"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_experience_fk" FOREIGN KEY ("experience_id","workspace_id") REFERENCES "public"."experiences"("id","workspace_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_app_fk" FOREIGN KEY ("application_id","workspace_id") REFERENCES "public"."applications"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "skills" ADD CONSTRAINT "skills_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "skills" ADD CONSTRAINT "skills_profile_fk" FOREIGN KEY ("career_profile_id","workspace_id") REFERENCES "public"."career_profiles"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "submission_attempts" ADD CONSTRAINT "submission_attempts_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "submission_attempts" ADD CONSTRAINT "submission_attempts_app_fk" FOREIGN KEY ("application_id","workspace_id") REFERENCES "public"."applications"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "submission_attempts" ADD CONSTRAINT "submission_attempts_approval_fk" FOREIGN KEY ("approval_id","workspace_id") REFERENCES "public"."approvals"("id","workspace_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_id_user_id_fk" FOREIGN KEY ("id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_members" ADD CONSTRAINT "workspace_members_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_members" ADD CONSTRAINT "workspace_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspaces" ADD CONSTRAINT "workspaces_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auth"."account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auth"."session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "achievements_profile_idx" ON "achievements" USING btree ("career_profile_id");--> statement-breakpoint
CREATE INDEX "achievements_workspace_idx" ON "achievements" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "achievements_approved_idx" ON "achievements" USING btree ("career_profile_id") WHERE "achievements"."resume_approved";--> statement-breakpoint
CREATE INDEX "ai_runs_workspace_idx" ON "ai_runs" USING btree ("workspace_id","created_at");--> statement-breakpoint
CREATE INDEX "ai_runs_task_idx" ON "ai_runs" USING btree ("workspace_id","task","status");--> statement-breakpoint
CREATE INDEX "application_answers_app_idx" ON "application_answers" USING btree ("application_id");--> statement-breakpoint
CREATE INDEX "application_answers_workspace_idx" ON "application_answers" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "application_documents_app_idx" ON "application_documents" USING btree ("application_id");--> statement-breakpoint
CREATE UNIQUE INDEX "application_documents_unique_key" ON "application_documents" USING btree ("application_id","document_version_id","role");--> statement-breakpoint
CREATE INDEX "application_events_app_idx" ON "application_events" USING btree ("application_id","occurred_at");--> statement-breakpoint
CREATE INDEX "application_events_workspace_idx" ON "application_events" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "applications_status_idx" ON "applications" USING btree ("workspace_id","status");--> statement-breakpoint
CREATE INDEX "applications_applied_idx" ON "applications" USING btree ("workspace_id","applied_at");--> statement-breakpoint
CREATE UNIQUE INDEX "applications_active_job_key" ON "applications" USING btree ("workspace_id","job_id") WHERE "applications"."status" not in ('rejected', 'withdrawn', 'closed', 'no_response');--> statement-breakpoint
CREATE INDEX "approvals_app_idx" ON "approvals" USING btree ("application_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "approvals_one_live_per_app_key" ON "approvals" USING btree ("application_id","approval_type") WHERE "approvals"."consumed_at" is null and "approvals"."revoked_at" is null;--> statement-breakpoint
CREATE INDEX "audit_logs_entity_idx" ON "audit_logs" USING btree ("entity_type","entity_id","created_at");--> statement-breakpoint
CREATE INDEX "audit_logs_workspace_idx" ON "audit_logs" USING btree ("workspace_id","created_at");--> statement-breakpoint
CREATE INDEX "automation_runs_app_idx" ON "automation_runs" USING btree ("application_id","created_at");--> statement-breakpoint
CREATE INDEX "automation_runs_workspace_idx" ON "automation_runs" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "career_positions_workspace_idx" ON "career_positions" USING btree ("workspace_id");--> statement-breakpoint
CREATE UNIQUE INDEX "career_positions_profile_slug_key" ON "career_positions" USING btree ("career_profile_id","slug");--> statement-breakpoint
CREATE UNIQUE INDEX "career_positions_one_default_key" ON "career_positions" USING btree ("career_profile_id") WHERE "career_positions"."is_default";--> statement-breakpoint
CREATE UNIQUE INDEX "career_profiles_workspace_user_key" ON "career_profiles" USING btree ("workspace_id","user_id");--> statement-breakpoint
CREATE INDEX "certifications_workspace_idx" ON "certifications" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "document_claims_version_idx" ON "document_claims" USING btree ("document_version_id");--> statement-breakpoint
CREATE INDEX "document_claims_fact_idx" ON "document_claims" USING btree ("fact_type","fact_id");--> statement-breakpoint
CREATE INDEX "document_claims_workspace_idx" ON "document_claims" USING btree ("workspace_id");--> statement-breakpoint
CREATE UNIQUE INDEX "document_templates_scope_key" ON "document_templates" USING btree ("workspace_id","key");--> statement-breakpoint
CREATE UNIQUE INDEX "document_templates_system_key" ON "document_templates" USING btree ("key") WHERE "document_templates"."is_system";--> statement-breakpoint
CREATE INDEX "document_versions_doc_idx" ON "document_versions" USING btree ("document_id","version_no");--> statement-breakpoint
CREATE UNIQUE INDEX "document_versions_doc_no_key" ON "document_versions" USING btree ("document_id","version_no");--> statement-breakpoint
CREATE INDEX "documents_workspace_kind_idx" ON "documents" USING btree ("workspace_id","kind","updated_at");--> statement-breakpoint
CREATE INDEX "educations_workspace_idx" ON "educations" USING btree ("workspace_id");--> statement-breakpoint
CREATE UNIQUE INDEX "email_events_provider_message_key" ON "email_events" USING btree ("integration_id","provider_message_id");--> statement-breakpoint
CREATE INDEX "email_events_app_idx" ON "email_events" USING btree ("application_id","received_at");--> statement-breakpoint
CREATE INDEX "email_events_review_idx" ON "email_events" USING btree ("workspace_id") WHERE "email_events"."needs_review";--> statement-breakpoint
CREATE INDEX "email_events_workspace_idx" ON "email_events" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "experiences_profile_idx" ON "experiences" USING btree ("career_profile_id","start_date");--> statement-breakpoint
CREATE INDEX "experiences_workspace_idx" ON "experiences" USING btree ("workspace_id");--> statement-breakpoint
CREATE UNIQUE INDEX "integration_tokens_integration_key" ON "integration_tokens" USING btree ("integration_id");--> statement-breakpoint
CREATE INDEX "integrations_workspace_idx" ON "integrations" USING btree ("workspace_id");--> statement-breakpoint
CREATE UNIQUE INDEX "integrations_scope_key" ON "integrations" USING btree ("workspace_id","provider","account_email");--> statement-breakpoint
CREATE UNIQUE INDEX "job_preferences_profile_key" ON "job_preferences" USING btree ("career_profile_id");--> statement-breakpoint
CREATE INDEX "job_requirements_job_idx" ON "job_requirements" USING btree ("job_id","kind");--> statement-breakpoint
CREATE INDEX "job_requirements_hard_idx" ON "job_requirements" USING btree ("job_id") WHERE "job_requirements"."is_hard";--> statement-breakpoint
CREATE INDEX "job_requirements_workspace_idx" ON "job_requirements" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "jobs_discovered_idx" ON "jobs" USING btree ("workspace_id","discovered_at");--> statement-breakpoint
CREATE INDEX "jobs_status_idx" ON "jobs" USING btree ("workspace_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "jobs_external_ref_key" ON "jobs" USING btree ("workspace_id","source","external_id") WHERE "jobs"."external_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "jobs_source_url_key" ON "jobs" USING btree ("workspace_id","source_url") WHERE "jobs"."source_url" is not null;--> statement-breakpoint
CREATE INDEX "match_assessments_job_idx" ON "match_assessments" USING btree ("job_id","created_at");--> statement-breakpoint
CREATE INDEX "match_assessments_score_idx" ON "match_assessments" USING btree ("workspace_id","overall_score");--> statement-breakpoint
CREATE INDEX "projects_profile_idx" ON "projects" USING btree ("career_profile_id");--> statement-breakpoint
CREATE INDEX "projects_workspace_idx" ON "projects" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "reminders_due_idx" ON "reminders" USING btree ("workspace_id","due_at") WHERE "reminders"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "skills_workspace_idx" ON "skills" USING btree ("workspace_id");--> statement-breakpoint
CREATE UNIQUE INDEX "skills_profile_name_key" ON "skills" USING btree ("career_profile_id",lower("name"));--> statement-breakpoint
CREATE INDEX "submission_attempts_app_idx" ON "submission_attempts" USING btree ("application_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "submission_attempts_idempotency_key" ON "submission_attempts" USING btree ("idempotency_key");--> statement-breakpoint
CREATE UNIQUE INDEX "submission_attempts_approval_key" ON "submission_attempts" USING btree ("approval_id") WHERE "submission_attempts"."approval_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_lower_key" ON "users" USING btree (lower("email"));--> statement-breakpoint
CREATE INDEX "workspace_members_user_idx" ON "workspace_members" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "workspaces_slug_key" ON "workspaces" USING btree ("slug");