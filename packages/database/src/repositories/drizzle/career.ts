import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import type { Database } from "../../drizzle";
import {
  achievements,
  certifications,
  educations,
  experiences,
  projects,
  skills,
} from "../../schema";

export type ExperienceInsert = typeof experiences.$inferInsert;
export type ExperienceUpdate = Partial<
  Omit<ExperienceInsert, "id" | "workspaceId" | "careerProfileId" | "createdAt" | "updatedAt">
>;

export type ProjectInsert = typeof projects.$inferInsert;
export type ProjectUpdate = Partial<
  Omit<ProjectInsert, "id" | "workspaceId" | "careerProfileId" | "createdAt" | "updatedAt">
>;

export async function listExperiences(db: Database, workspaceId: string) {
  return db
    .select()
    .from(experiences)
    .where(eq(experiences.workspaceId, workspaceId))
    .orderBy(desc(experiences.startDate));
}

export async function getExperience(db: Database, workspaceId: string, id: string) {
  const rows = await db
    .select()
    .from(experiences)
    .where(and(eq(experiences.workspaceId, workspaceId), eq(experiences.id, id)))
    .limit(1);
  return rows[0] ?? null;
}

export async function createExperience(db: Database, values: ExperienceInsert) {
  const rows = await db.insert(experiences).values(values).returning();
  return rows[0] ?? null;
}

export async function updateExperience(
  db: Database,
  workspaceId: string,
  id: string,
  patch: ExperienceUpdate,
) {
  if (Object.keys(patch).length === 0) return null;
  const rows = await db
    .update(experiences)
    .set(patch)
    .where(and(eq(experiences.workspaceId, workspaceId), eq(experiences.id, id)))
    .returning();
  return rows[0] ?? null;
}

export async function deleteExperience(
  db: Database,
  workspaceId: string,
  id: string,
): Promise<boolean> {
  const rows = await db
    .delete(experiences)
    .where(and(eq(experiences.workspaceId, workspaceId), eq(experiences.id, id)))
    .returning({ id: experiences.id });
  return rows.length > 0;
}

export async function listProjects(db: Database, workspaceId: string) {
  return db
    .select()
    .from(projects)
    .where(eq(projects.workspaceId, workspaceId))
    .orderBy(sql`${projects.startDate} desc nulls last`, desc(projects.createdAt));
}

export async function createProject(db: Database, values: ProjectInsert) {
  const rows = await db.insert(projects).values(values).returning();
  return rows[0] ?? null;
}

export async function getProject(db: Database, workspaceId: string, id: string) {
  const rows = await db
    .select()
    .from(projects)
    .where(and(eq(projects.workspaceId, workspaceId), eq(projects.id, id)))
    .limit(1);
  return rows[0] ?? null;
}

export async function updateProject(
  db: Database,
  workspaceId: string,
  id: string,
  patch: ProjectUpdate,
) {
  if (Object.keys(patch).length === 0) return null;
  const rows = await db
    .update(projects)
    .set(patch)
    .where(and(eq(projects.workspaceId, workspaceId), eq(projects.id, id)))
    .returning();
  return rows[0] ?? null;
}

export async function deleteProject(
  db: Database,
  workspaceId: string,
  id: string,
): Promise<boolean> {
  const rows = await db
    .delete(projects)
    .where(and(eq(projects.workspaceId, workspaceId), eq(projects.id, id)))
    .returning({ id: projects.id });
  return rows.length > 0;
}

// --------------------------------------------------------------------- skills

export type SkillInsert = typeof skills.$inferInsert;
export type SkillUpdate = Partial<
  Omit<SkillInsert, "id" | "workspaceId" | "careerProfileId" | "createdAt" | "updatedAt">
>;

export async function listSkills(db: Database, workspaceId: string) {
  return db
    .select()
    .from(skills)
    .where(eq(skills.workspaceId, workspaceId))
    .orderBy(desc(skills.isPriority), asc(skills.name));
}

export async function getSkill(db: Database, workspaceId: string, id: string) {
  const rows = await db
    .select()
    .from(skills)
    .where(and(eq(skills.workspaceId, workspaceId), eq(skills.id, id)))
    .limit(1);
  return rows[0] ?? null;
}

export async function createSkill(db: Database, values: SkillInsert) {
  const rows = await db.insert(skills).values(values).returning();
  return rows[0] ?? null;
}

export async function updateSkill(
  db: Database,
  workspaceId: string,
  id: string,
  patch: SkillUpdate,
) {
  if (Object.keys(patch).length === 0) return null;
  const rows = await db
    .update(skills)
    .set(patch)
    .where(and(eq(skills.workspaceId, workspaceId), eq(skills.id, id)))
    .returning();
  return rows[0] ?? null;
}

export async function deleteSkill(
  db: Database,
  workspaceId: string,
  id: string,
): Promise<boolean> {
  const rows = await db
    .delete(skills)
    .where(and(eq(skills.workspaceId, workspaceId), eq(skills.id, id)))
    .returning({ id: skills.id });
  return rows.length > 0;
}

// ------------------------------------------------------------------ education

export type EducationInsert = typeof educations.$inferInsert;
export type EducationUpdate = Partial<
  Omit<EducationInsert, "id" | "workspaceId" | "careerProfileId" | "createdAt" | "updatedAt">
>;

export async function listEducations(db: Database, workspaceId: string) {
  return db
    .select()
    .from(educations)
    .where(eq(educations.workspaceId, workspaceId))
    .orderBy(sql`${educations.endDate} desc nulls last`, desc(educations.startDate));
}

export async function getEducation(db: Database, workspaceId: string, id: string) {
  const rows = await db
    .select()
    .from(educations)
    .where(and(eq(educations.workspaceId, workspaceId), eq(educations.id, id)))
    .limit(1);
  return rows[0] ?? null;
}

export async function createEducation(db: Database, values: EducationInsert) {
  const rows = await db.insert(educations).values(values).returning();
  return rows[0] ?? null;
}

export async function updateEducation(
  db: Database,
  workspaceId: string,
  id: string,
  patch: EducationUpdate,
) {
  if (Object.keys(patch).length === 0) return null;
  const rows = await db
    .update(educations)
    .set(patch)
    .where(and(eq(educations.workspaceId, workspaceId), eq(educations.id, id)))
    .returning();
  return rows[0] ?? null;
}

export async function deleteEducation(
  db: Database,
  workspaceId: string,
  id: string,
): Promise<boolean> {
  const rows = await db
    .delete(educations)
    .where(and(eq(educations.workspaceId, workspaceId), eq(educations.id, id)))
    .returning({ id: educations.id });
  return rows.length > 0;
}

// -------------------------------------------------------------- certifications

export type CertificationInsert = typeof certifications.$inferInsert;
export type CertificationUpdate = Partial<
  Omit<
    CertificationInsert,
    "id" | "workspaceId" | "careerProfileId" | "createdAt" | "updatedAt"
  >
>;

export async function listCertifications(db: Database, workspaceId: string) {
  return db
    .select()
    .from(certifications)
    .where(eq(certifications.workspaceId, workspaceId))
    .orderBy(sql`${certifications.issuedOn} desc nulls last`, asc(certifications.name));
}

export async function getCertification(db: Database, workspaceId: string, id: string) {
  const rows = await db
    .select()
    .from(certifications)
    .where(and(eq(certifications.workspaceId, workspaceId), eq(certifications.id, id)))
    .limit(1);
  return rows[0] ?? null;
}

export async function createCertification(db: Database, values: CertificationInsert) {
  const rows = await db.insert(certifications).values(values).returning();
  return rows[0] ?? null;
}

export async function updateCertification(
  db: Database,
  workspaceId: string,
  id: string,
  patch: CertificationUpdate,
) {
  if (Object.keys(patch).length === 0) return null;
  const rows = await db
    .update(certifications)
    .set(patch)
    .where(and(eq(certifications.workspaceId, workspaceId), eq(certifications.id, id)))
    .returning();
  return rows[0] ?? null;
}

export async function deleteCertification(
  db: Database,
  workspaceId: string,
  id: string,
): Promise<boolean> {
  const rows = await db
    .delete(certifications)
    .where(and(eq(certifications.workspaceId, workspaceId), eq(certifications.id, id)))
    .returning({ id: certifications.id });
  return rows.length > 0;
}

// -------------------------------------------------------------- achievements

export type AchievementInsert = typeof achievements.$inferInsert;
export type AchievementUpdate = Partial<
  Omit<AchievementInsert, "id" | "workspaceId" | "careerProfileId" | "createdAt" | "updatedAt">
>;

export async function listAchievements(db: Database, workspaceId: string) {
  return db
    .select()
    .from(achievements)
    .where(eq(achievements.workspaceId, workspaceId))
    .orderBy(desc(achievements.resumeApproved), desc(achievements.createdAt));
}

export async function getAchievement(db: Database, workspaceId: string, id: string) {
  const rows = await db
    .select()
    .from(achievements)
    .where(and(eq(achievements.workspaceId, workspaceId), eq(achievements.id, id)))
    .limit(1);
  return rows[0] ?? null;
}

export async function createAchievement(db: Database, values: AchievementInsert) {
  const rows = await db.insert(achievements).values(values).returning();
  return rows[0] ?? null;
}

export async function updateAchievement(
  db: Database,
  workspaceId: string,
  id: string,
  patch: AchievementUpdate,
) {
  if (Object.keys(patch).length === 0) return null;
  const rows = await db
    .update(achievements)
    .set(patch)
    .where(and(eq(achievements.workspaceId, workspaceId), eq(achievements.id, id)))
    .returning();
  return rows[0] ?? null;
}

export async function deleteAchievement(
  db: Database,
  workspaceId: string,
  id: string,
): Promise<boolean> {
  const rows = await db
    .delete(achievements)
    .where(and(eq(achievements.workspaceId, workspaceId), eq(achievements.id, id)))
    .returning({ id: achievements.id });
  return rows.length > 0;
}

/**
 * Sends reviewed records that depend on a job or project back to `status`, and
 * revokes resume approval. Call it before deleting that job or project.
 */
export async function resetLinkedReviews(
  db: Database,
  workspaceId: string,
  link: { experienceId: string } | { projectId: string },
  status: AchievementInsert["verification"],
): Promise<void> {
  const reviewed = ["verified", "user_confirmed"] as const;

  await db
    .update(achievements)
    .set({ verification: status, resumeApproved: false, approvedBy: null, approvedAt: null })
    .where(
      and(
        eq(achievements.workspaceId, workspaceId),
        "experienceId" in link
          ? eq(achievements.experienceId, link.experienceId)
          : eq(achievements.projectId, link.projectId),
        inArray(achievements.verification, reviewed),
      ),
    );

  if ("experienceId" in link) {
    await db
      .update(projects)
      .set({ verification: status })
      .where(
        and(
          eq(projects.workspaceId, workspaceId),
          eq(projects.experienceId, link.experienceId),
          inArray(projects.verification, reviewed),
        ),
      );
  }
}
