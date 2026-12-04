import { z } from "zod";
import { ApplicationStatus } from "@prisma/client";

/**
 * Zod validation schemas for job application endpoints.
 * Ensures data integrity when creating or updating job records.
 */
/** Standardized enum of all possible job application states. */
const jobStatusEnum = z.nativeEnum(ApplicationStatus);

const optionalTrimmedText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Must not exceed ${max} characters`)
    .optional()
    .or(z.literal(""));

export const createJobSchema = z.object({
  body: z.object({
    companyName: z
      .string()
      .trim()
      .min(1, "Company name is required")
      .max(120, "Company name must not exceed 120 characters"),
    role: z
      .string()
      .trim()
      .min(1, "Role is required")
      .max(120, "Role must not exceed 120 characters"),
    jobUrl: z.string().url().optional().or(z.literal("")),
    salaryRange: optionalTrimmedText(100),
    location: optionalTrimmedText(160),
    status: jobStatusEnum.optional(),
    notes: optionalTrimmedText(2000),
    resumeId: z.string().optional(),
  }),
});

export const updateJobSchema = z.object({
  body: z.object({
    companyName: z
      .string()
      .trim()
      .min(1)
      .max(120, "Company name must not exceed 120 characters")
      .optional(),
    role: z
      .string()
      .trim()
      .min(1)
      .max(120, "Role must not exceed 120 characters")
      .optional(),
    jobUrl: z.string().url().optional().or(z.literal("")),
    salaryRange: optionalTrimmedText(100),
    location: optionalTrimmedText(160),
    status: jobStatusEnum.optional(),
    notes: optionalTrimmedText(2000),
    resumeId: z.string().optional(),
  }),
});

/** Validates the payload of PATCH /jobs/:id/status. */
export const updateJobStatusSchema = z.object({
  body: z.object({
    status: jobStatusEnum,
  }),
});

/** Validates the payload of PATCH /jobs/:id/note. */
export const updateJobNoteSchema = z.object({
  body: z.object({
    notes: z
      .string()
      .max(2000, "Notes must not exceed 2000 characters"),
  }),
});
