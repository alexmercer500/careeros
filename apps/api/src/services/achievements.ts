import type { Pool } from "pg";
import {
  achievementCreateSchema,
  achievementUpdateSchema,
  toFieldIssues,
} from "@careeros/validation";
import {
  achievementApprovalIssue,
  achievementVerificationIssue,
  changesFacts,
} from "@careeros/core";
import {
  createAchievement,
  deleteAchievement,
  getAchievement,
  getProfileForWorkspace,
  listAchievements,
  updateAchievement,
  withTenantTx,
  type AchievementUpdate,
  type Database,
} from "@careeros/database/drizzle";
import { ApiError } from "../errors";
import type { AuthContext } from "./context";
import { mapDbError } from "./db-errors";
import { assertInitialVerification, nextVerification, ruleError } from "./verification";

/** `numeric` arrives as a string; the API exposes it as a number. */
function achievementView<T extends { metricValue: string | null }>(row: T) {
  return {
    ...row,
    metricValue: row.metricValue === null ? null : Number(row.metricValue),
  };
}

function metricParam(value: number | null): string | null {
  return value === null ? null : String(value);
}

export async function listAchievementRecords(pool: Pool, context: AuthContext) {
  const rows = await withTenantTx(pool, context.userId, (db) =>
    listAchievements(db, context.workspaceId),
  );
  return rows.map(achievementView);
}

export async function createAchievementRecord(
  pool: Pool,
  context: AuthContext,
  input: unknown,
) {
  const parsed = achievementCreateSchema.safeParse(input);
  if (!parsed.success) throw ApiError.validation(toFieldIssues(parsed.error));
  assertInitialVerification(parsed.data.verification);

  return withTenantTx(pool, context.userId, async (db) => {
    const careerProfileId = await profileId(db, context.workspaceId);
    try {
      const row = await createAchievement(db, {
        ...parsed.data,
        metricValue: metricParam(parsed.data.metricValue),
        workspaceId: context.workspaceId,
        careerProfileId,
      });
      return row ? achievementView(row) : null;
    } catch (error) {
      mapDbError(error);
    }
  });
}

export async function updateAchievementRecord(
  pool: Pool,
  context: AuthContext,
  id: string,
  input: unknown,
) {
  const parsed = achievementUpdateSchema.safeParse(input);
  if (!parsed.success) throw ApiError.validation(toFieldIssues(parsed.error));
  if (Object.keys(parsed.data).length === 0) {
    throw ApiError.validation([{ path: [], message: "No fields supplied" }]);
  }

  return withTenantTx(pool, context.userId, async (db) => {
    const stored = await getAchievement(db, context.workspaceId, id);
    if (!stored) return null;
    const current = achievementView(stored);

    const factsChanged = changesFacts(current, parsed.data);
    if (factsChanged && parsed.data.resumeApproved) {
      throw ruleError({
        field: "resumeApproved",
        message: "Save the change first, then approve the achievement for a resume",
      });
    }

    // Approval covers the exact claim that was reviewed, so an edit revokes it.
    const nextApproved = factsChanged
      ? false
      : (parsed.data.resumeApproved ?? current.resumeApproved);

    if (nextApproved && parsed.data.verification) {
      const blocked = achievementVerificationIssue(
        { verification: current.verification, resumeApproved: nextApproved },
        parsed.data.verification,
      );
      if (blocked) throw ruleError(blocked);
    }
    const verification = nextVerification("achievement", current, parsed.data);

    if (nextApproved) {
      const approval = achievementApprovalIssue({
        verification,
        metricValue:
          parsed.data.metricValue !== undefined
            ? parsed.data.metricValue
            : current.metricValue,
        evidenceUrl:
          parsed.data.evidenceUrl !== undefined
            ? parsed.data.evidenceUrl
            : current.evidenceUrl,
        evidenceNote:
          parsed.data.evidenceNote !== undefined
            ? parsed.data.evidenceNote
            : current.evidenceNote,
      });
      if (approval) throw ruleError(approval);
    }

    const { metricValue, ...rest } = parsed.data;
    const patch: AchievementUpdate = { ...rest, verification };

    if (metricValue !== undefined) {
      patch.metricValue = metricParam(metricValue);
    }

    // Approval metadata is server-owned: clients only send the boolean.
    if (parsed.data.resumeApproved === true) {
      patch.approvedBy = context.userId;
      patch.approvedAt = new Date();
    } else if (!nextApproved) {
      patch.resumeApproved = false;
      patch.approvedBy = null;
      patch.approvedAt = null;
    }

    try {
      const row = await updateAchievement(db, context.workspaceId, id, patch);
      return row ? achievementView(row) : null;
    } catch (error) {
      mapDbError(error);
    }
  });
}

export async function deleteAchievementRecord(
  pool: Pool,
  context: AuthContext,
  id: string,
) {
  return withTenantTx(pool, context.userId, (db) =>
    deleteAchievement(db, context.workspaceId, id),
  );
}

async function profileId(db: Database, workspaceId: string): Promise<string> {
  const profile = await getProfileForWorkspace(db, workspaceId);
  if (!profile) {
    throw new ApiError(409, "profile_missing", "Career profile is not provisioned");
  }
  return profile.id;
}
