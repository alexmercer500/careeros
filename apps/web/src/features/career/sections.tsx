"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type {
  AchievementView,
  CertificationView,
  EducationView,
  ExperienceView,
  ProjectView,
  SkillView,
} from "@/lib/career-types";
import { recordPath, submitJson } from "./client";
import {
  AchievementForm,
  CertificationForm,
  EducationForm,
  ExperienceForm,
  ProjectForm,
  SkillForm,
} from "./forms";
import {
  DeleteButton,
  RecordCard,
  Section,
  VerificationActions,
  VerificationBadge,
  formatRange,
} from "./records";

function Actions({ collection, id, verification }: { collection: string; id: string; verification: SkillView["verification"] }) {
  return (
    <>
      <VerificationActions collection={collection} id={id} verification={verification} />
      <DeleteButton collection={collection} id={id} />
    </>
  );
}

export function ExperienceSection({ records }: { records: ExperienceView[] }) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<ExperienceView | null>(null);

  function add() {
    setEditing(null);
    setOpen(true);
  }

  function close() {
    setOpen(false);
    setEditing(null);
  }

  return (
    <Section
      title="Employment"
      description="Only roles you add here are used. CareerOS never invents employment history."
      count={records.length}
      emptyText="No employment records yet."
      addLabel="Add employment"
      onAdd={add}
    >
      {open ? (
        <ExperienceForm key={editing?.id ?? "new"} initial={editing ?? undefined} onDone={close} onCancel={close} />
      ) : null}

      {records.map((record) => (
        <RecordCard
          key={record.id}
          title={`${record.designation} · ${record.company}`}
          subtitle={[formatRange(record.startDate, record.isCurrent ? null : record.endDate), record.location]
            .filter(Boolean)
            .join(" · ")}
          badges={<VerificationBadge status={record.verification} />}
          details={
            <>
              {record.summary ? <p>{record.summary}</p> : null}
              {record.responsibilities.length > 0 ? (
                <ul className="list-disc space-y-0.5 pl-5 text-muted-foreground">
                  {record.responsibilities.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              ) : null}
            </>
          }
          actions={
            <>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setEditing(record);
                  setOpen(true);
                }}
              >
                Edit
              </Button>
              <Actions collection="experiences" id={record.id} verification={record.verification} />
            </>
          }
        />
      ))}
    </Section>
  );
}

export function ProjectSection({
  records,
  experiences,
}: {
  records: ProjectView[];
  experiences: ExperienceView[];
}) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<ProjectView | null>(null);

  function close() {
    setOpen(false);
    setEditing(null);
  }

  return (
    <Section
      title="Projects"
      description="Work you can describe concretely, linked to the role it happened in."
      count={records.length}
      emptyText="No projects yet."
      addLabel="Add project"
      onAdd={() => {
        setEditing(null);
        setOpen(true);
      }}
    >
      {open ? (
        <ProjectForm
          key={editing?.id ?? "new"}
          initial={editing ?? undefined}
          experiences={experiences}
          onDone={close}
          onCancel={close}
        />
      ) : null}

      {records.map((record) => (
        <RecordCard
          key={record.id}
          title={record.name}
          subtitle={[record.role, formatRange(record.startDate, record.endDate)]
            .filter(Boolean)
            .join(" · ")}
          badges={<VerificationBadge status={record.verification} />}
          details={
            <>
              {record.summary ? <p>{record.summary}</p> : null}
              {record.metrics.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {record.metrics.map((metric) => (
                    <Badge key={metric.label} variant="muted">
                      {metric.label}
                      {metric.value ? `: ${metric.value}` : ""}
                    </Badge>
                  ))}
                </div>
              ) : null}
              {record.technologies.length > 0 ? (
                <p className="text-xs text-muted-foreground">{record.technologies.join(" · ")}</p>
              ) : null}
            </>
          }
          actions={
            <>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setEditing(record);
                  setOpen(true);
                }}
              >
                Edit
              </Button>
              <Actions collection="projects" id={record.id} verification={record.verification} />
            </>
          }
        />
      ))}
    </Section>
  );
}

export function SkillSection({ records }: { records: SkillView[] }) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<SkillView | null>(null);

  function close() {
    setOpen(false);
    setEditing(null);
  }

  return (
    <Section
      title="Skills"
      description="What you can do, and how confidently. Duplicates are rejected."
      count={records.length}
      emptyText="No skills yet."
      addLabel="Add skill"
      onAdd={() => {
        setEditing(null);
        setOpen(true);
      }}
    >
      {open ? (
        <SkillForm key={editing?.id ?? "new"} initial={editing ?? undefined} onDone={close} onCancel={close} />
      ) : null}

      {records.map((record) => (
        <RecordCard
          key={record.id}
          title={record.name}
          subtitle={[
            record.category,
            record.proficiency ? `Proficiency ${record.proficiency}/5` : null,
            record.yearsExperience !== null ? `${record.yearsExperience} yrs` : null,
          ]
            .filter(Boolean)
            .join(" · ")}
          badges={
            <>
              {record.isPriority ? <Badge variant="default">Priority</Badge> : null}
              <VerificationBadge status={record.verification} />
            </>
          }
          actions={
            <>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setEditing(record);
                  setOpen(true);
                }}
              >
                Edit
              </Button>
              <Actions collection="skills" id={record.id} verification={record.verification} />
            </>
          }
        />
      ))}
    </Section>
  );
}

export function EducationSection({ records }: { records: EducationView[] }) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<EducationView | null>(null);

  function close() {
    setOpen(false);
    setEditing(null);
  }

  return (
    <Section
      title="Education"
      description="Degrees and formal study."
      count={records.length}
      emptyText="No education records yet."
      addLabel="Add education"
      onAdd={() => {
        setEditing(null);
        setOpen(true);
      }}
    >
      {open ? (
        <EducationForm key={editing?.id ?? "new"} initial={editing ?? undefined} onDone={close} onCancel={close} />
      ) : null}

      {records.map((record) => (
        <RecordCard
          key={record.id}
          title={record.institution}
          subtitle={[record.degree, record.fieldOfStudy, formatRange(record.startDate, record.endDate)]
            .filter(Boolean)
            .join(" · ")}
          badges={<VerificationBadge status={record.verification} />}
          details={record.grade ? <p className="text-muted-foreground">Grade: {record.grade}</p> : null}
          actions={
            <>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setEditing(record);
                  setOpen(true);
                }}
              >
                Edit
              </Button>
              <Actions collection="educations" id={record.id} verification={record.verification} />
            </>
          }
        />
      ))}
    </Section>
  );
}

export function CertificationSection({ records }: { records: CertificationView[] }) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<CertificationView | null>(null);

  function close() {
    setOpen(false);
    setEditing(null);
  }

  return (
    <Section
      title="Certifications"
      description="Credentials with an issuer and, where applicable, an expiry date."
      count={records.length}
      emptyText="No certifications yet."
      addLabel="Add certification"
      onAdd={() => {
        setEditing(null);
        setOpen(true);
      }}
    >
      {open ? (
        <CertificationForm key={editing?.id ?? "new"} initial={editing ?? undefined} onDone={close} onCancel={close} />
      ) : null}

      {records.map((record) => (
        <RecordCard
          key={record.id}
          title={record.name}
          subtitle={[record.issuer, record.issuedOn ? `Issued ${record.issuedOn}` : null, record.expiresOn ? `Expires ${record.expiresOn}` : "No expiry"]
            .filter(Boolean)
            .join(" · ")}
          badges={<VerificationBadge status={record.verification} />}
          details={
            record.credentialUrl ? (
              <a
                className="text-xs text-primary underline underline-offset-2"
                href={record.credentialUrl}
                target="_blank"
                rel="noreferrer"
              >
                View credential
              </a>
            ) : null
          }
          actions={
            <>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setEditing(record);
                  setOpen(true);
                }}
              >
                Edit
              </Button>
              <Actions collection="certifications" id={record.id} verification={record.verification} />
            </>
          }
        />
      ))}
    </Section>
  );
}

function ApprovalButton({ achievement }: { achievement: AchievementView }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  const verified =
    achievement.verification === "user_confirmed" || achievement.verification === "verified";
  const hasEvidence =
    achievement.metricValue === null ||
    Boolean(achievement.evidenceUrl) ||
    Boolean(achievement.evidenceNote);
  const eligible = verified && hasEvidence;

  const reason = achievement.resumeApproved
    ? undefined
    : !verified
      ? "Confirm or verify this achievement before approving it."
      : !hasEvidence
        ? "This achievement has a metric but no evidence. Add an evidence note or URL first."
        : undefined;

  async function toggle() {
    setBusy(true);
    const result = await submitJson("PATCH", recordPath("achievements", achievement.id), {
      resumeApproved: !achievement.resumeApproved,
    });
    setBusy(false);
    if (!result.ok) {
      window.alert(result.message ?? "Could not change the approval.");
      return;
    }
    router.refresh();
  }

  return (
    <Button
      size="sm"
      variant={achievement.resumeApproved ? "ghost" : "default"}
      disabled={busy || (!achievement.resumeApproved && !eligible)}
      title={reason}
      onClick={toggle}
    >
      {achievement.resumeApproved ? "Remove approval" : "Approve for resume"}
    </Button>
  );
}

export function AchievementSection({
  records,
  experiences,
  projects,
}: {
  records: AchievementView[];
  experiences: ExperienceView[];
  projects: ProjectView[];
}) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<AchievementView | null>(null);

  function close() {
    setOpen(false);
    setEditing(null);
  }

  return (
    <Section
      title="Achievements"
      description="Measurable outcomes. Approving one for a resume requires verification and, for metrics, evidence."
      count={records.length}
      emptyText="No achievements yet."
      addLabel="Add achievement"
      onAdd={() => {
        setEditing(null);
        setOpen(true);
      }}
    >
      {open ? (
        <AchievementForm
          key={editing?.id ?? "new"}
          initial={editing ?? undefined}
          experiences={experiences}
          projects={projects}
          onDone={close}
          onCancel={close}
        />
      ) : null}

      {records.map((record) => (
        <RecordCard
          key={record.id}
          title={record.description}
          subtitle={[
            record.metricValue !== null
              ? `${record.metricValue}${record.metricUnit ? ` ${record.metricUnit}` : ""}`
              : null,
            record.metricContext,
          ]
            .filter(Boolean)
            .join(" · ")}
          badges={
            <>
              {record.resumeApproved ? <Badge variant="success">On resume</Badge> : null}
              <VerificationBadge status={record.verification} />
            </>
          }
          details={
            record.evidenceUrl || record.evidenceNote ? (
              <p className="text-xs text-muted-foreground">
                Evidence: {record.evidenceNote ?? record.evidenceUrl}
              </p>
            ) : record.metricValue !== null ? (
              <p className="text-xs text-amber-700">No evidence attached yet.</p>
            ) : null
          }
          actions={
            <>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setEditing(record);
                  setOpen(true);
                }}
              >
                Edit
              </Button>
              <ApprovalButton achievement={record} />
              <Actions collection="achievements" id={record.id} verification={record.verification} />
            </>
          }
        />
      ))}
    </Section>
  );
}
