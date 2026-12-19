import type { Pool } from "pg";
import {
  certificationCreateSchema,
  certificationUpdateSchema,
  educationCreateSchema,
  educationUpdateSchema,
  skillCreateSchema,
  skillUpdateSchema,
  toFieldIssues,
} from "@careeros/validation";
import {
  validateCertificationDates,
  validateEducationDates,
} from "@careeros/core";
import {
  createCertification,
  createEducation,
  createSkill,
  deleteCertification,
  deleteEducation,
  deleteSkill,
  getCertification,
  getEducation,
  getProfileForWorkspace,
  getSkill,
  listCertifications,
  listEducations,
  listSkills,
  updateCertification,
  updateEducation,
  updateSkill,
  withTenantTx,
  type CertificationUpdate,
  type Database,
  type EducationUpdate,
  type SkillUpdate,
} from "@careeros/database/drizzle";
import { ApiError } from "../errors";
import type { AuthContext } from "./context";
import { mapDbError } from "./db-errors";
import { assertInitialVerification, nextVerification, ruleError } from "./verification";

/** numeric columns come back as strings; the API exposes them as numbers. */
function skillView<T extends { yearsExperience: string | null }>(row: T) {
  return {
    ...row,
    yearsExperience: row.yearsExperience === null ? null : Number(row.yearsExperience),
  };
}

async function requireProfileId(db: Database, workspaceId: string): Promise<string> {
  const profile = await getProfileForWorkspace(db, workspaceId);
  if (!profile) {
    throw new ApiError(409, "profile_missing", "Career profile is not provisioned");
  }
  return profile.id;
}

// --------------------------------------------------------------------- skills

export async function listSkillRecords(pool: Pool, context: AuthContext) {
  const rows = await withTenantTx(pool, context.userId, (db) =>
    listSkills(db, context.workspaceId),
  );
  return rows.map(skillView);
}

export async function createSkillRecord(pool: Pool, context: AuthContext, input: unknown) {
  const parsed = skillCreateSchema.safeParse(input);
  if (!parsed.success) throw ApiError.validation(toFieldIssues(parsed.error));
  assertInitialVerification(parsed.data.verification);

  return withTenantTx(pool, context.userId, async (db) => {
    const careerProfileId = await requireProfileId(db, context.workspaceId);
    try {
      const row = await createSkill(db, {
        ...parsed.data,
        yearsExperience:
          parsed.data.yearsExperience === null ? null : String(parsed.data.yearsExperience),
        workspaceId: context.workspaceId,
        careerProfileId,
      });
      return row ? skillView(row) : null;
    } catch (error) {
      mapDbError(error);
    }
  });
}

export async function updateSkillRecord(
  pool: Pool,
  context: AuthContext,
  id: string,
  input: unknown,
) {
  const parsed = skillUpdateSchema.safeParse(input);
  if (!parsed.success) throw ApiError.validation(toFieldIssues(parsed.error));
  if (Object.keys(parsed.data).length === 0) {
    throw ApiError.validation([{ path: [], message: "No fields supplied" }]);
  }

  return withTenantTx(pool, context.userId, async (db) => {
    const current = await getSkill(db, context.workspaceId, id);
    if (!current) return null;

    const verification = nextVerification("skill", skillView(current), parsed.data);

    const { yearsExperience, ...rest } = parsed.data;
    const patch: SkillUpdate = {
      ...rest,
      verification,
      ...(yearsExperience !== undefined
        ? {
            yearsExperience: yearsExperience === null ? null : String(yearsExperience),
          }
        : {}),
    };

    try {
      const row = await updateSkill(db, context.workspaceId, id, patch);
      return row ? skillView(row) : null;
    } catch (error) {
      mapDbError(error);
    }
  });
}

export async function deleteSkillRecord(pool: Pool, context: AuthContext, id: string) {
  return withTenantTx(pool, context.userId, (db) =>
    deleteSkill(db, context.workspaceId, id),
  );
}

// ------------------------------------------------------------------ education

export async function listEducationRecords(pool: Pool, context: AuthContext) {
  return withTenantTx(pool, context.userId, (db) =>
    listEducations(db, context.workspaceId),
  );
}

export async function createEducationRecord(
  pool: Pool,
  context: AuthContext,
  input: unknown,
) {
  const parsed = educationCreateSchema.safeParse(input);
  if (!parsed.success) throw ApiError.validation(toFieldIssues(parsed.error));

  const dateIssue = validateEducationDates(parsed.data);
  if (dateIssue) throw ruleError(dateIssue);
  assertInitialVerification(parsed.data.verification);

  return withTenantTx(pool, context.userId, async (db) => {
    const careerProfileId = await requireProfileId(db, context.workspaceId);
    try {
      return await createEducation(db, {
        ...parsed.data,
        workspaceId: context.workspaceId,
        careerProfileId,
      });
    } catch (error) {
      mapDbError(error);
    }
  });
}

export async function updateEducationRecord(
  pool: Pool,
  context: AuthContext,
  id: string,
  input: unknown,
) {
  const parsed = educationUpdateSchema.safeParse(input);
  if (!parsed.success) throw ApiError.validation(toFieldIssues(parsed.error));
  if (Object.keys(parsed.data).length === 0) {
    throw ApiError.validation([{ path: [], message: "No fields supplied" }]);
  }

  return withTenantTx(pool, context.userId, async (db) => {
    const current = await getEducation(db, context.workspaceId, id);
    if (!current) return null;

    const dates = {
      startDate:
        parsed.data.startDate === undefined ? current.startDate : parsed.data.startDate,
      endDate: parsed.data.endDate === undefined ? current.endDate : parsed.data.endDate,
    };
    const dateIssue = validateEducationDates(dates);
    if (dateIssue) throw ruleError(dateIssue);

    const verification = nextVerification("education", current, parsed.data);

    try {
      return await updateEducation(
        db,
        context.workspaceId,
        id,
        { ...parsed.data, verification } as EducationUpdate,
      );
    } catch (error) {
      mapDbError(error);
    }
  });
}

export async function deleteEducationRecord(pool: Pool, context: AuthContext, id: string) {
  return withTenantTx(pool, context.userId, (db) =>
    deleteEducation(db, context.workspaceId, id),
  );
}

// -------------------------------------------------------------- certifications

export async function listCertificationRecords(pool: Pool, context: AuthContext) {
  return withTenantTx(pool, context.userId, (db) =>
    listCertifications(db, context.workspaceId),
  );
}

export async function createCertificationRecord(
  pool: Pool,
  context: AuthContext,
  input: unknown,
) {
  const parsed = certificationCreateSchema.safeParse(input);
  if (!parsed.success) throw ApiError.validation(toFieldIssues(parsed.error));

  const dateIssue = validateCertificationDates(parsed.data);
  if (dateIssue) throw ruleError(dateIssue);
  assertInitialVerification(parsed.data.verification);

  return withTenantTx(pool, context.userId, async (db) => {
    const careerProfileId = await requireProfileId(db, context.workspaceId);
    try {
      return await createCertification(db, {
        ...parsed.data,
        workspaceId: context.workspaceId,
        careerProfileId,
      });
    } catch (error) {
      mapDbError(error);
    }
  });
}

export async function updateCertificationRecord(
  pool: Pool,
  context: AuthContext,
  id: string,
  input: unknown,
) {
  const parsed = certificationUpdateSchema.safeParse(input);
  if (!parsed.success) throw ApiError.validation(toFieldIssues(parsed.error));
  if (Object.keys(parsed.data).length === 0) {
    throw ApiError.validation([{ path: [], message: "No fields supplied" }]);
  }

  return withTenantTx(pool, context.userId, async (db) => {
    const current = await getCertification(db, context.workspaceId, id);
    if (!current) return null;

    const dates = {
      issuedOn: parsed.data.issuedOn === undefined ? current.issuedOn : parsed.data.issuedOn,
      expiresOn:
        parsed.data.expiresOn === undefined ? current.expiresOn : parsed.data.expiresOn,
    };
    const dateIssue = validateCertificationDates(dates);
    if (dateIssue) throw ruleError(dateIssue);

    const verification = nextVerification("certification", current, parsed.data);

    try {
      return await updateCertification(
        db,
        context.workspaceId,
        id,
        { ...parsed.data, verification } as CertificationUpdate,
      );
    } catch (error) {
      mapDbError(error);
    }
  });
}

export async function deleteCertificationRecord(
  pool: Pool,
  context: AuthContext,
  id: string,
) {
  return withTenantTx(pool, context.userId, (db) =>
    deleteCertification(db, context.workspaceId, id),
  );
}
