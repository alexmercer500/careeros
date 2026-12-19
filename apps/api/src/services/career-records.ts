import type { Pool } from "pg";
import {
  experienceCreateSchema,
  experienceUpdateSchema,
  projectCreateSchema,
  projectUpdateSchema,
  toFieldIssues,
} from "@careeros/validation";
import {
  validateExperienceDates,
  validateProjectDates,
} from "@careeros/core";
import {
  createExperience,
  createProject,
  deleteExperience,
  deleteProject,
  getExperience,
  getProfileForWorkspace,
  getProject,
  listExperiences,
  listProjects,
  resetLinkedReviews,
  updateExperience,
  updateProject,
  withTenantTx,
  type ProjectInsert,
} from "@careeros/database/drizzle";
import { ApiError } from "../errors";
import type { AuthContext } from "./context";
import { mapDbError } from "./db-errors";
import { assertInitialVerification, nextVerification, ruleError } from "./verification";

export async function listExperienceRecords(pool: Pool, context: AuthContext) {
  return withTenantTx(pool, context.userId, (db) => listExperiences(db, context.workspaceId));
}

export async function createExperienceRecord(
  pool: Pool,
  context: AuthContext,
  input: unknown,
) {
  const parsed = experienceCreateSchema.safeParse(input);
  if (!parsed.success) throw ApiError.validation(toFieldIssues(parsed.error));

  const dateIssue = validateExperienceDates(parsed.data);
  if (dateIssue) throw ruleError(dateIssue);
  assertInitialVerification(parsed.data.verification);

  return withTenantTx(pool, context.userId, async (db) => {
    const profile = await getProfileForWorkspace(db, context.workspaceId);
    if (!profile) {
      throw new ApiError(409, "profile_missing", "Career profile is not provisioned");
    }

    try {
      return await createExperience(db, {
        ...parsed.data,
        workspaceId: context.workspaceId,
        careerProfileId: profile.id,
      });
    } catch (error) {
      mapDbError(error);
    }
  });
}

export async function updateExperienceRecord(
  pool: Pool,
  context: AuthContext,
  id: string,
  input: unknown,
) {
  const parsed = experienceUpdateSchema.safeParse(input);
  if (!parsed.success) throw ApiError.validation(toFieldIssues(parsed.error));
  if (Object.keys(parsed.data).length === 0) {
    throw ApiError.validation([{ path: [], message: "No fields supplied" }]);
  }

  return withTenantTx(pool, context.userId, async (db) => {
    const current = await getExperience(db, context.workspaceId, id);
    if (!current) return null;

    const dates = {
      startDate: parsed.data.startDate ?? current.startDate,
      endDate: parsed.data.endDate === undefined ? current.endDate : parsed.data.endDate,
      isCurrent: parsed.data.isCurrent ?? current.isCurrent,
    };
    const dateIssue = validateExperienceDates(dates);
    if (dateIssue) throw ruleError(dateIssue);

    const verification = nextVerification("experience", current, parsed.data);

    try {
      return await updateExperience(db, context.workspaceId, id, {
        ...parsed.data,
        verification,
      });
    } catch (error) {
      mapDbError(error);
    }
  });
}

export async function deleteExperienceRecord(pool: Pool, context: AuthContext, id: string) {
  return withTenantTx(pool, context.userId, async (db) => {
    // Losing the link changes what the dependent records claim.
    await resetLinkedReviews(db, context.workspaceId, { experienceId: id }, "needs_evidence");
    return deleteExperience(db, context.workspaceId, id);
  });
}

export async function listProjectRecords(pool: Pool, context: AuthContext) {
  return withTenantTx(pool, context.userId, (db) => listProjects(db, context.workspaceId));
}

export async function createProjectRecord(pool: Pool, context: AuthContext, input: unknown) {
  const parsed = projectCreateSchema.safeParse(input);
  if (!parsed.success) throw ApiError.validation(toFieldIssues(parsed.error));

  const dateIssue = validateProjectDates(parsed.data);
  if (dateIssue) throw ruleError(dateIssue);
  assertInitialVerification(parsed.data.verification);

  return withTenantTx(pool, context.userId, async (db) => {
    const profile = await getProfileForWorkspace(db, context.workspaceId);
    if (!profile) {
      throw new ApiError(409, "profile_missing", "Career profile is not provisioned");
    }

    try {
      return await createProject(db, {
        ...parsed.data,
        metrics: parsed.data.metrics as ProjectInsert["metrics"],
        workspaceId: context.workspaceId,
        careerProfileId: profile.id,
      });
    } catch (error) {
      mapDbError(error);
    }
  });
}

export async function updateProjectRecord(
  pool: Pool,
  context: AuthContext,
  id: string,
  input: unknown,
) {
  const parsed = projectUpdateSchema.safeParse(input);
  if (!parsed.success) throw ApiError.validation(toFieldIssues(parsed.error));
  if (Object.keys(parsed.data).length === 0) {
    throw ApiError.validation([{ path: [], message: "No fields supplied" }]);
  }

  return withTenantTx(pool, context.userId, async (db) => {
    const current = await getProject(db, context.workspaceId, id);
    if (!current) return null;

    const dates = {
      startDate:
        parsed.data.startDate === undefined ? current.startDate : parsed.data.startDate,
      endDate: parsed.data.endDate === undefined ? current.endDate : parsed.data.endDate,
    };
    const dateIssue = validateProjectDates(dates);
    if (dateIssue) throw ruleError(dateIssue);

    const verification = nextVerification("project", current, parsed.data);

    const patch = {
      ...parsed.data,
      verification,
      ...(parsed.data.metrics
        ? { metrics: parsed.data.metrics as ProjectInsert["metrics"] }
        : {}),
    };

    try {
      return await updateProject(db, context.workspaceId, id, patch);
    } catch (error) {
      mapDbError(error);
    }
  });
}

export async function deleteProjectRecord(pool: Pool, context: AuthContext, id: string) {
  return withTenantTx(pool, context.userId, async (db) => {
    // Losing the link changes what the dependent records claim.
    await resetLinkedReviews(db, context.workspaceId, { projectId: id }, "needs_evidence");
    return deleteProject(db, context.workspaceId, id);
  });
}
