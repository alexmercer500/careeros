import { z } from "zod";
import { optionalHttpUrl } from "./common";

/**
 * Career-record schemas.
 *
 * Field names are camelCase at the API boundary; the repository maps them to
 * columns. Dates are `YYYY-MM-DD` strings so they match the `date` columns
 * without timezone ambiguity.
 */

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD")
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  }, "Not a real calendar date");

const optionalText = (max: number) => z.string().trim().max(max).nullable();

const textList = (maxItems: number, maxLength: number) =>
  z.array(z.string().trim().min(1).max(maxLength)).max(maxItems);

export const employmentTypeSchema = z.enum([
  "full_time",
  "part_time",
  "contract",
  "internship",
  "freelance",
  "unspecified",
]);

export const workModeSchema = z.enum(["onsite", "hybrid", "remote", "unspecified"]);

export const ownershipScopeSchema = z.enum([
  "implementation",
  "technical_decisions",
  "project_coordination",
  "client_communication",
  "product_ownership",
  "people_management",
]);

export const verificationSchema = z.enum([
  "verified",
  "user_confirmed",
  "needs_evidence",
  "excluded",
]);

export const experienceCreateSchema = z
  .object({
    company: z.string().trim().min(1).max(200),
    companyUrl: optionalHttpUrl.nullable().default(null),
    designation: z.string().trim().min(1).max(200),
    employmentType: employmentTypeSchema.default("full_time"),
    location: optionalText(200).default(null),
    workMode: workModeSchema.default("unspecified"),
    startDate: isoDate,
    endDate: isoDate.nullable().default(null),
    isCurrent: z.boolean().default(false),
    clientName: optionalText(200).default(null),
    clientInvolvement: optionalText(2000).default(null),
    responsibilities: textList(30, 300).default([]),
    technologies: textList(50, 80).default([]),
    ownershipScope: z.array(ownershipScopeSchema).max(6).default([]),
    summary: optionalText(4000).default(null),
    verification: verificationSchema.default("needs_evidence"),
  })
  .strict();

export const experienceUpdateSchema = z
  .object({
    company: z.string().trim().min(1).max(200),
    companyUrl: optionalHttpUrl.nullable(),
    designation: z.string().trim().min(1).max(200),
    employmentType: employmentTypeSchema,
    location: optionalText(200),
    workMode: workModeSchema,
    startDate: isoDate,
    endDate: isoDate.nullable(),
    isCurrent: z.boolean(),
    clientName: optionalText(200),
    clientInvolvement: optionalText(2000),
    responsibilities: textList(30, 300),
    technologies: textList(50, 80),
    ownershipScope: z.array(ownershipScopeSchema).max(6),
    summary: optionalText(4000),
    verification: verificationSchema,
  })
  .partial()
  .strict();

export const projectMetricSchema = z
  .object({
    label: z.string().trim().min(1).max(120),
    value: z.string().trim().max(120).optional(),
  })
  .strict();

export const projectCreateSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    role: optionalText(160).default(null),
    summary: optionalText(2000).default(null),
    description: optionalText(8000).default(null),
    url: optionalHttpUrl.nullable().default(null),
    experienceId: z.string().uuid().nullable().default(null),
    startDate: isoDate.nullable().default(null),
    endDate: isoDate.nullable().default(null),
    technologies: textList(50, 80).default([]),
    metrics: z.array(projectMetricSchema).max(20).default([]),
    verification: verificationSchema.default("needs_evidence"),
  })
  .strict();

export const projectUpdateSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    role: optionalText(160),
    summary: optionalText(2000),
    description: optionalText(8000),
    url: optionalHttpUrl.nullable(),
    experienceId: z.string().uuid().nullable(),
    startDate: isoDate.nullable(),
    endDate: isoDate.nullable(),
    technologies: textList(50, 80),
    metrics: z.array(projectMetricSchema).max(20),
    verification: verificationSchema,
  })
  .partial()
  .strict();

export type ExperienceCreateInput = z.infer<typeof experienceCreateSchema>;
export type ExperienceUpdateInput = z.infer<typeof experienceUpdateSchema>;
export type ProjectCreateInput = z.infer<typeof projectCreateSchema>;
export type ProjectUpdateInput = z.infer<typeof projectUpdateSchema>;
export type VerificationStatus = z.infer<typeof verificationSchema>;
