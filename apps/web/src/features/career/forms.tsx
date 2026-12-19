"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { verificationAfterEdit, type CareerRecordKind } from "@careeros/core";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type {
  AchievementView,
  CertificationView,
  EducationView,
  ExperienceView,
  ProjectView,
  SkillView,
  VerificationStatus,
} from "@/lib/career-types";
import {
  fieldError,
  lines,
  optionalNumber,
  optionalText,
  recordPath,
  submitJson,
  type ApiIssue,
} from "./client";
import { VERIFICATION_LABEL } from "./records";

const EMPLOYMENT_TYPES = [
  ["full_time", "Full-time"],
  ["part_time", "Part-time"],
  ["contract", "Contract"],
  ["internship", "Internship"],
  ["freelance", "Freelance"],
  ["unspecified", "Other / unspecified"],
] as const;

const WORK_MODES = [
  ["onsite", "On-site"],
  ["hybrid", "Hybrid"],
  ["remote", "Remote"],
  ["unspecified", "Not specified"],
] as const;

const OWNERSHIP = [
  ["implementation", "Implementation"],
  ["technical_decisions", "Technical decisions"],
  ["project_coordination", "Project coordination"],
  ["client_communication", "Client communication"],
  ["product_ownership", "Product ownership"],
  ["people_management", "People management"],
] as const;

function numberField(data: FormData, key: string, label: string): number | null {
  const value = optionalNumber(String(data.get(key) ?? ""));
  if (value === "invalid") throw new Error(`${label} must be a non-negative number.`);
  return value;
}

function textField(data: FormData, key: string): string {
  return String(data.get(key) ?? "");
}

function dateValue(value: string | null | undefined): string {
  return value ? value.slice(0, 10) : "";
}

export function Field({
  label,
  htmlFor,
  hint,
  error,
  children,
  className,
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  error?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`space-y-1.5 ${className ?? ""}`}>
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {hint && !error ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      {error ? (
        <p className="text-xs text-danger" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** Says up front what saving an edit does to a reviewed record. */
function reviewNotice(
  kind: CareerRecordKind,
  initial: { verification: VerificationStatus; resumeApproved?: boolean } | undefined,
): string | undefined {
  if (!initial) return undefined;
  const next = verificationAfterEdit(kind, initial.verification);
  if (next === initial.verification) return undefined;
  const approval = initial.resumeApproved ? " and remove its resume approval" : "";
  return `Changing these details will set this record back to "${VERIFICATION_LABEL[next]}"${approval}.`;
}

function RecordForm({
  notice,
  method,
  path,
  submitLabel,
  onDone,
  onCancel,
  buildBody,
  children,
}: {
  notice?: string;
  method: "POST" | "PATCH";
  path: string;
  submitLabel: string;
  onDone: () => void;
  onCancel?: () => void;
  buildBody: (data: FormData) => unknown;
  children: (issues: ApiIssue[] | undefined) => ReactNode;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [issues, setIssues] = useState<ApiIssue[] | undefined>();

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setIssues(undefined);

    let body: unknown;
    try {
      body = buildBody(new FormData(event.currentTarget));
    } catch (caught) {
      setError((caught as Error).message);
      return;
    }

    setBusy(true);
    const result = await submitJson(method, path, body);
    setBusy(false);

    if (!result.ok) {
      setError(result.message ?? "Could not save the record.");
      setIssues(result.issues);
      return;
    }

    onDone();
    router.refresh();
  }

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      className="space-y-4 rounded-[var(--radius-card)] border border-border bg-muted/40 p-4"
    >
      {notice ? <p className="text-sm text-muted-foreground">{notice}</p> : null}

      {children(issues)}

      {error ? (
        <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          {error}
        </div>
      ) : null}

      <div className="flex items-center gap-2">
        <Button type="submit" size="sm" disabled={busy}>
          {busy ? "Saving…" : submitLabel}
        </Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

export function ExperienceForm({
  initial,
  onDone,
  onCancel,
}: {
  initial?: ExperienceView;
  onDone: () => void;
  onCancel: () => void;
}) {
  return (
    <RecordForm
      notice={reviewNotice("experience", initial)}
      method={initial ? "PATCH" : "POST"}
      path={recordPath("experiences", initial?.id)}
      submitLabel={initial ? "Save changes" : "Add employment"}
      onDone={onDone}
      onCancel={onCancel}
      buildBody={(data) => {
        const isCurrent = data.get("isCurrent") === "on";
        return {
          company: textField(data, "company"),
          companyUrl: optionalText(textField(data, "companyUrl")),
          designation: textField(data, "designation"),
          employmentType: textField(data, "employmentType"),
          location: optionalText(textField(data, "location")),
          workMode: textField(data, "workMode"),
          startDate: textField(data, "startDate"),
          endDate: isCurrent ? null : optionalText(textField(data, "endDate")),
          isCurrent,
          clientName: optionalText(textField(data, "clientName")),
          clientInvolvement: optionalText(textField(data, "clientInvolvement")),
          responsibilities: lines(textField(data, "responsibilities")),
          technologies: lines(textField(data, "technologies")),
          ownershipScope: data.getAll("ownershipScope").map(String),
          summary: optionalText(textField(data, "summary")),
        };
      }}
    >
      {(issues) => (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Company" htmlFor="company" error={fieldError(issues, "company")}>
              <Input id="company" name="company" required defaultValue={initial?.company ?? ""} />
            </Field>
            <Field label="Designation" htmlFor="designation" error={fieldError(issues, "designation")}>
              <Input
                id="designation"
                name="designation"
                required
                defaultValue={initial?.designation ?? ""}
              />
            </Field>
            <Field label="Employment type" htmlFor="employmentType">
              <Select id="employmentType" name="employmentType" defaultValue={initial?.employmentType ?? "full_time"}>
                {EMPLOYMENT_TYPES.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Work mode" htmlFor="workMode">
              <Select id="workMode" name="workMode" defaultValue={initial?.workMode ?? "unspecified"}>
                {WORK_MODES.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Start date" htmlFor="startDate" error={fieldError(issues, "startDate")}>
              <Input
                id="startDate"
                name="startDate"
                type="date"
                required
                defaultValue={dateValue(initial?.startDate)}
              />
            </Field>
            <Field label="End date" htmlFor="endDate" hint="Leave blank if this is your current role." error={fieldError(issues, "endDate")}>
              <Input id="endDate" name="endDate" type="date" defaultValue={dateValue(initial?.endDate)} />
            </Field>
            <Field label="Location" htmlFor="location">
              <Input id="location" name="location" defaultValue={initial?.location ?? ""} />
            </Field>
            <Field label="Company website" htmlFor="companyUrl" hint="Full URL including https://." error={fieldError(issues, "companyUrl")}>
              <Input id="companyUrl" name="companyUrl" defaultValue={initial?.companyUrl ?? ""} />
            </Field>
            <Field label="Client name" htmlFor="clientName">
              <Input id="clientName" name="clientName" defaultValue={initial?.clientName ?? ""} />
            </Field>
            <Field label="Client involvement" htmlFor="clientInvolvement">
              <Input
                id="clientInvolvement"
                name="clientInvolvement"
                defaultValue={initial?.clientInvolvement ?? ""}
              />
            </Field>
          </div>

          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="isCurrent" defaultChecked={initial?.isCurrent ?? false} />
            This is my current role
          </label>

          <Field label="Summary" htmlFor="summary">
            <Textarea id="summary" name="summary" rows={3} defaultValue={initial?.summary ?? ""} />
          </Field>
          <Field label="Responsibilities" htmlFor="responsibilities" hint="One per line.">
            <Textarea
              id="responsibilities"
              name="responsibilities"
              rows={4}
              defaultValue={(initial?.responsibilities ?? []).join("\n")}
            />
          </Field>
          <Field label="Technologies" htmlFor="technologies" hint="One per line.">
            <Textarea
              id="technologies"
              name="technologies"
              rows={3}
              defaultValue={(initial?.technologies ?? []).join("\n")}
            />
          </Field>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Ownership scope</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {OWNERSHIP.map(([value, label]) => (
                <label key={value} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    name="ownershipScope"
                    value={value}
                    defaultChecked={initial?.ownershipScope.includes(value) ?? false}
                  />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
        </>
      )}
    </RecordForm>
  );
}

export function ProjectForm({
  initial,
  experiences,
  onDone,
  onCancel,
}: {
  initial?: ProjectView;
  experiences: ExperienceView[];
  onDone: () => void;
  onCancel: () => void;
}) {
  return (
    <RecordForm
      notice={reviewNotice("project", initial)}
      method={initial ? "PATCH" : "POST"}
      path={recordPath("projects", initial?.id)}
      submitLabel={initial ? "Save changes" : "Add project"}
      onDone={onDone}
      onCancel={onCancel}
      buildBody={(data) => ({
        name: textField(data, "name"),
        role: optionalText(textField(data, "role")),
        summary: optionalText(textField(data, "summary")),
        description: optionalText(textField(data, "description")),
        url: optionalText(textField(data, "url")),
        experienceId: optionalText(textField(data, "experienceId")),
        startDate: optionalText(textField(data, "startDate")),
        endDate: optionalText(textField(data, "endDate")),
        technologies: lines(textField(data, "technologies")),
        metrics: lines(textField(data, "metrics")).map((line) => {
          const [label, ...rest] = line.split(":");
          return { label: (label ?? "").trim(), value: rest.join(":").trim() || undefined };
        }),
      })}
    >
      {(issues) => (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Project name" htmlFor="name" error={fieldError(issues, "name")}>
              <Input id="name" name="name" required defaultValue={initial?.name ?? ""} />
            </Field>
            <Field label="Your role" htmlFor="role">
              <Input id="role" name="role" defaultValue={initial?.role ?? ""} />
            </Field>
            <Field label="Start date" htmlFor="startDate">
              <Input id="startDate" name="startDate" type="date" defaultValue={dateValue(initial?.startDate)} />
            </Field>
            <Field label="End date" htmlFor="endDate" error={fieldError(issues, "endDate")}>
              <Input id="endDate" name="endDate" type="date" defaultValue={dateValue(initial?.endDate)} />
            </Field>
            <Field label="Project URL" htmlFor="url" error={fieldError(issues, "url")}>
              <Input id="url" name="url" defaultValue={initial?.url ?? ""} />
            </Field>
            <Field label="Related employment" htmlFor="experienceId">
              <Select id="experienceId" name="experienceId" defaultValue={initial?.experienceId ?? ""}>
                <option value="">Not linked</option>
                {experiences.map((experience) => (
                  <option key={experience.id} value={experience.id}>
                    {experience.designation} · {experience.company}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          <Field label="Summary" htmlFor="summary">
            <Textarea id="summary" name="summary" rows={2} defaultValue={initial?.summary ?? ""} />
          </Field>
          <Field label="Description" htmlFor="description">
            <Textarea
              id="description"
              name="description"
              rows={4}
              defaultValue={initial?.description ?? ""}
            />
          </Field>
          <Field label="Technologies" htmlFor="technologies" hint="One per line.">
            <Textarea
              id="technologies"
              name="technologies"
              rows={3}
              defaultValue={(initial?.technologies ?? []).join("\n")}
            />
          </Field>
          <Field
            label="Metrics"
            htmlFor="metrics"
            hint="One per line, formatted as label: value. Evidence is attached in Achievements."
          >
            <Textarea
              id="metrics"
              name="metrics"
              rows={2}
              defaultValue={(initial?.metrics ?? [])
                .map((metric) => `${metric.label}${metric.value ? `: ${metric.value}` : ""}`)
                .join("\n")}
            />
          </Field>
        </>
      )}
    </RecordForm>
  );
}

export function SkillForm({
  initial,
  onDone,
  onCancel,
}: {
  initial?: SkillView;
  onDone: () => void;
  onCancel: () => void;
}) {
  return (
    <RecordForm
      notice={reviewNotice("skill", initial)}
      method={initial ? "PATCH" : "POST"}
      path={recordPath("skills", initial?.id)}
      submitLabel={initial ? "Save changes" : "Add skill"}
      onDone={onDone}
      onCancel={onCancel}
      buildBody={(data) => ({
        name: textField(data, "name"),
        category: optionalText(textField(data, "category")),
        proficiency: numberField(data, "proficiency", "Proficiency"),
        yearsExperience: numberField(data, "yearsExperience", "Years of experience"),
        lastUsed: optionalText(textField(data, "lastUsed")),
        isPriority: data.get("isPriority") === "on",
      })}
    >
      {(issues) => (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Skill" htmlFor="name" error={fieldError(issues, "name")}>
              <Input id="name" name="name" required defaultValue={initial?.name ?? ""} />
            </Field>
            <Field label="Category" htmlFor="category" hint="For example: backend, design, leadership.">
              <Input id="category" name="category" defaultValue={initial?.category ?? ""} />
            </Field>
            <Field label="Proficiency (1–5)" htmlFor="proficiency" error={fieldError(issues, "proficiency")}>
              <Select id="proficiency" name="proficiency" defaultValue={initial?.proficiency?.toString() ?? ""}>
                <option value="">Not rated</option>
                {[1, 2, 3, 4, 5].map((level) => (
                  <option key={level} value={level}>
                    {level}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Years of experience" htmlFor="yearsExperience">
              <Input
                id="yearsExperience"
                name="yearsExperience"
                type="number"
                min={0}
                step="0.5"
                defaultValue={initial?.yearsExperience?.toString() ?? ""}
              />
            </Field>
            <Field label="Last used" htmlFor="lastUsed">
              <Input id="lastUsed" name="lastUsed" type="date" defaultValue={dateValue(initial?.lastUsed)} />
            </Field>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="isPriority" defaultChecked={initial?.isPriority ?? false} />
            Highlight this skill
          </label>
        </>
      )}
    </RecordForm>
  );
}

export function EducationForm({
  initial,
  onDone,
  onCancel,
}: {
  initial?: EducationView;
  onDone: () => void;
  onCancel: () => void;
}) {
  return (
    <RecordForm
      notice={reviewNotice("education", initial)}
      method={initial ? "PATCH" : "POST"}
      path={recordPath("educations", initial?.id)}
      submitLabel={initial ? "Save changes" : "Add education"}
      onDone={onDone}
      onCancel={onCancel}
      buildBody={(data) => ({
        institution: textField(data, "institution"),
        degree: optionalText(textField(data, "degree")),
        fieldOfStudy: optionalText(textField(data, "fieldOfStudy")),
        startDate: optionalText(textField(data, "startDate")),
        endDate: optionalText(textField(data, "endDate")),
        grade: optionalText(textField(data, "grade")),
      })}
    >
      {(issues) => (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Institution" htmlFor="institution" error={fieldError(issues, "institution")}>
              <Input id="institution" name="institution" required defaultValue={initial?.institution ?? ""} />
            </Field>
            <Field label="Degree" htmlFor="degree">
              <Input id="degree" name="degree" defaultValue={initial?.degree ?? ""} />
            </Field>
            <Field label="Field of study" htmlFor="fieldOfStudy">
              <Input id="fieldOfStudy" name="fieldOfStudy" defaultValue={initial?.fieldOfStudy ?? ""} />
            </Field>
            <Field label="Grade" htmlFor="grade">
              <Input id="grade" name="grade" defaultValue={initial?.grade ?? ""} />
            </Field>
            <Field label="Start date" htmlFor="startDate">
              <Input id="startDate" name="startDate" type="date" defaultValue={dateValue(initial?.startDate)} />
            </Field>
            <Field label="End date" htmlFor="endDate" error={fieldError(issues, "endDate")}>
              <Input id="endDate" name="endDate" type="date" defaultValue={dateValue(initial?.endDate)} />
            </Field>
          </div>
        </>
      )}
    </RecordForm>
  );
}

export function CertificationForm({
  initial,
  onDone,
  onCancel,
}: {
  initial?: CertificationView;
  onDone: () => void;
  onCancel: () => void;
}) {
  return (
    <RecordForm
      notice={reviewNotice("certification", initial)}
      method={initial ? "PATCH" : "POST"}
      path={recordPath("certifications", initial?.id)}
      submitLabel={initial ? "Save changes" : "Add certification"}
      onDone={onDone}
      onCancel={onCancel}
      buildBody={(data) => ({
        name: textField(data, "name"),
        issuer: optionalText(textField(data, "issuer")),
        issuedOn: optionalText(textField(data, "issuedOn")),
        expiresOn: optionalText(textField(data, "expiresOn")),
        credentialUrl: optionalText(textField(data, "credentialUrl")),
        credentialId: optionalText(textField(data, "credentialId")),
      })}
    >
      {(issues) => (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Certification" htmlFor="name" error={fieldError(issues, "name")}>
            <Input id="name" name="name" required defaultValue={initial?.name ?? ""} />
          </Field>
          <Field label="Issuer" htmlFor="issuer">
            <Input id="issuer" name="issuer" defaultValue={initial?.issuer ?? ""} />
          </Field>
          <Field label="Issued on" htmlFor="issuedOn">
            <Input id="issuedOn" name="issuedOn" type="date" defaultValue={dateValue(initial?.issuedOn)} />
          </Field>
          <Field label="Expires on" htmlFor="expiresOn" error={fieldError(issues, "expiresOn")}>
            <Input id="expiresOn" name="expiresOn" type="date" defaultValue={dateValue(initial?.expiresOn)} />
          </Field>
          <Field label="Credential URL" htmlFor="credentialUrl" error={fieldError(issues, "credentialUrl")}>
            <Input id="credentialUrl" name="credentialUrl" defaultValue={initial?.credentialUrl ?? ""} />
          </Field>
          <Field label="Credential ID" htmlFor="credentialId">
            <Input id="credentialId" name="credentialId" defaultValue={initial?.credentialId ?? ""} />
          </Field>
        </div>
      )}
    </RecordForm>
  );
}

export function AchievementForm({
  initial,
  experiences,
  projects,
  onDone,
  onCancel,
}: {
  initial?: AchievementView;
  experiences: ExperienceView[];
  projects: ProjectView[];
  onDone: () => void;
  onCancel: () => void;
}) {
  return (
    <RecordForm
      notice={reviewNotice("achievement", initial)}
      method={initial ? "PATCH" : "POST"}
      path={recordPath("achievements", initial?.id)}
      submitLabel={initial ? "Save changes" : "Add achievement"}
      onDone={onDone}
      onCancel={onCancel}
      buildBody={(data) => ({
        description: textField(data, "description"),
        metricValue: numberField(data, "metricValue", "Metric value"),
        metricUnit: optionalText(textField(data, "metricUnit")),
        metricContext: optionalText(textField(data, "metricContext")),
        evidenceUrl: optionalText(textField(data, "evidenceUrl")),
        evidenceNote: optionalText(textField(data, "evidenceNote")),
        experienceId: optionalText(textField(data, "experienceId")),
        projectId: optionalText(textField(data, "projectId")),
      })}
    >
      {(issues) => (
        <>
          <Field label="Achievement" htmlFor="description" error={fieldError(issues, "description")}>
            <Textarea
              id="description"
              name="description"
              rows={3}
              required
              defaultValue={initial?.description ?? ""}
            />
          </Field>

          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Metric value" htmlFor="metricValue" error={fieldError(issues, "metricValue")}>
              <Input
                id="metricValue"
                name="metricValue"
                type="number"
                min={0}
                step="0.01"
                defaultValue={initial?.metricValue?.toString() ?? ""}
              />
            </Field>
            <Field label="Unit" htmlFor="metricUnit">
              <Input id="metricUnit" name="metricUnit" defaultValue={initial?.metricUnit ?? ""} />
            </Field>
            <Field label="Context" htmlFor="metricContext">
              <Input id="metricContext" name="metricContext" defaultValue={initial?.metricContext ?? ""} />
            </Field>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              label="Evidence URL"
              htmlFor="evidenceUrl"
              hint="A link that proves the claim."
              error={fieldError(issues, "evidenceUrl")}
            >
              <Input id="evidenceUrl" name="evidenceUrl" defaultValue={initial?.evidenceUrl ?? ""} />
            </Field>
            <Field
              label="Evidence note"
              htmlFor="evidenceNote"
              hint="Who confirmed it, or where the record lives."
              error={fieldError(issues, "evidenceNote")}
            >
              <Input id="evidenceNote" name="evidenceNote" defaultValue={initial?.evidenceNote ?? ""} />
            </Field>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Related employment" htmlFor="experienceId">
              <Select id="experienceId" name="experienceId" defaultValue={initial?.experienceId ?? ""}>
                <option value="">Not linked</option>
                {experiences.map((experience) => (
                  <option key={experience.id} value={experience.id}>
                    {experience.designation} · {experience.company}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Related project" htmlFor="projectId">
              <Select id="projectId" name="projectId" defaultValue={initial?.projectId ?? ""}>
                <option value="">Not linked</option>
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        </>
      )}
    </RecordForm>
  );
}
