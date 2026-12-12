import { z } from "zod";
import { ApplicationStatus } from "@prisma/client";

/**
 * Zod validation schemas for job application endpoints.
 * Ensures data integrity when creating or updating job records.
 */
/** Standardized enum of all possible job application states. */
const jobStatusEnum = z.nativeEnum(ApplicationStatus);

/** Accepts only http(s) links; `z.string().url()` alone allows ftp/file etc. */
const optionalHttpUrl = () =>
  z
    .string()
    .trim()
    .max(2048, "URL must not exceed 2048 characters")
    .refine(
      (value) => value === "" || /^https?:\/\//i.test(value),
      "Job URL must start with http:// or https://",
    )
    .optional()
    .or(z.literal(""));

const optionalTrimmedText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Must not exceed ${max} characters`)
    .optional()
    .or(z.literal(""));

/**
 * Optional date filter. Empty strings are allowed and treated as "no filter";
 * any other value must parse as a real date so the service never silently
 * ignores a typo such as `2026-02-31`.
 */
const optionalDateFilter = (field: string) =>
  z
    .string()
    .trim()
    .max(40, `${field} must not exceed 40 characters`)
    .refine(
      (value) => value === "" || !Number.isNaN(Date.parse(value)),
      `${field} must be a valid date`
    )
    .optional();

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
    jobUrl: optionalHttpUrl(),
    salaryRange: optionalTrimmedText(100),
    location: optionalTrimmedText(160),
    status: jobStatusEnum.optional(),
    notes: optionalTrimmedText(2000),
    resumeId: z.string().trim().min(1).max(64).optional(),
  }),
});

export const updateJobSchema = z.object({
  body: z
    .object({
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
    jobUrl: optionalHttpUrl(),
    salaryRange: optionalTrimmedText(100),
    location: optionalTrimmedText(160),
    status: jobStatusEnum.optional(),
    notes: optionalTrimmedText(2000),
    resumeId: z.string().trim().min(1).max(64).optional(),
    })
    // An empty PATCH would otherwise produce a pointless write and a success
    // message even though nothing changed.
    .refine((body) => Object.keys(body).length > 0, {
      message: "At least one field must be provided for update",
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

/** Validates `:id` route params for job endpoints. */
export const jobIdParamSchema = z.object({
  params: z.object({
    id: z.string().trim().min(1, "Job id is required").max(64),
  }),
});

/**
 * Validates the query string accepted by the job list/search endpoint. Every
 * field the controller reads must be declared here: the validation middleware
 * writes the parsed query back, which strips unknown keys.
 */
export const jobListQuerySchema = z.object({
  query: z
    .object({
      search: z.string().trim().max(120).optional(),
      status: jobStatusEnum.optional(),
      location: z.string().trim().max(160).optional(),
      remoteOnly: z
        .enum(["true", "false", "1", "0"])
        .optional(),
      dateFrom: optionalDateFilter("dateFrom"),
      dateTo: optionalDateFilter("dateTo"),
      sortBy: z.enum(["appliedDate", "companyName", "status"]).optional(),
      sortOrder: z.enum(["asc", "desc"]).optional(),
      page: z.coerce.number().int().min(1).max(500).optional(),
      limit: z.coerce.number().int().min(1).max(100).optional(),
    })
    .refine(
      (query) => {
        if (!query.dateFrom || !query.dateTo) return true;
        return Date.parse(query.dateFrom) <= Date.parse(query.dateTo);
      },
      {
        message: "dateFrom must be on or before dateTo",
        path: ["dateTo"],
      }
    ),
});

/** Validates the payload of PATCH /jobs/bulk/status. */
export const bulkUpdateJobStatusSchema = z.object({
  body: z.object({
    jobIds: z
      .array(z.string().trim().min(1).max(64))
      .min(1, "At least one job ID is required")
      .max(200, "At most 200 jobs can be updated at once"),
    status: jobStatusEnum,
  }),
});
