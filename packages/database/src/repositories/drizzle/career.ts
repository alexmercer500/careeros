import { and, desc, eq, sql } from "drizzle-orm";
import type { Database } from "../../drizzle";
import { experiences, projects } from "../../schema";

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
