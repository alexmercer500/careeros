import { eq } from "drizzle-orm";
import type { Database } from "../../drizzle";
import { careerProfiles, workspaceMembers, workspaces } from "../../schema";

export interface MembershipRecord {
  workspaceId: string;
  workspaceName: string;
  role: "owner" | "admin" | "member";
}

export async function findMembership(
  db: Database,
  userId: string,
): Promise<MembershipRecord | null> {
  const rows = await db
    .select({
      workspaceId: workspaceMembers.workspaceId,
      workspaceName: workspaces.name,
      role: workspaceMembers.role,
    })
    .from(workspaceMembers)
    .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
    .where(eq(workspaceMembers.userId, userId))
    .limit(1);

  return rows[0] ?? null;
}

export async function getProfileForWorkspace(db: Database, workspaceId: string) {
  const rows = await db
    .select()
    .from(careerProfiles)
    .where(eq(careerProfiles.workspaceId, workspaceId))
    .limit(1);

  return rows[0] ?? null;
}

export type ProfilePatch = Partial<typeof careerProfiles.$inferInsert>;

export async function updateProfileForWorkspace(
  db: Database,
  workspaceId: string,
  patch: ProfilePatch,
) {
  const rows = await db
    .update(careerProfiles)
    .set(patch)
    .where(eq(careerProfiles.workspaceId, workspaceId))
    .returning();

  return rows[0] ?? null;
}
