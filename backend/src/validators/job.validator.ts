import { z } from "zod";
import { ApplicationStatus } from "@prisma/client";

/**
 * Zod validation schemas for job application endpoints.
 * Ensures data integrity when creating or updating job records.
 */
const jobStatusEnum = z.nativeEnum(ApplicationStatus);

const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const ID_PATTERN = /^[A-Za-z0-9_-]+$/;
const SALARY_PATTERN = /^[\p{L}\p{N}\s$€£¥₹.,+\-/()%]+$/u;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const ISO_DATE_TIME_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})?$/;

const hasControlChars = (value: string): boolean => CONTROL_CHARS.test(value);

const emptyToUndefined = (value: unknown): unknown =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

const normalizeStatus = (value: unknown): unknown =>
  typeof value === "string" ? value.trim().toUpperCase() : value;

const jobStatusValue = z.preprocess(normalizeStatus, jobStatusEnum);

const optionalId = () =>
  z.preprocess(
    emptyToUndefined,
    z
      .string()
      .trim()
      .min(1, "ID is required")
      .max(64, "ID is invalid")
      .regex(ID_PATTERN, "ID is invalid")
      .optional(),
  );

const optionalTrimmedText = (max: number, label: string) =>
  z.preprocess(
    emptyToUndefined,
    z
      .string()
      .trim()
      .max(max, `${label} must not exceed ${max} characters`)
      .refine((value) => !hasControlChars(value), `${label} contains invalid characters`)
      .optional(),
  );

/** Accepts only well-formed http(s) URLs; other schemes and malformed hosts are rejected. */
const optionalHttpUrl = () =>
  z.preprocess(
    emptyToUndefined,
    z
      .string()
      .trim()
      .max(2048, "URL must not exceed 2048 characters")
      .refine((value) => !hasControlChars(value), "URL contains invalid characters")
      .refine((value) => {
        try {
          const url = new URL(value);
          return (
            (url.protocol === "http:" || url.protocol === "https:") &&
            url.hostname.length > 0 &&
            url.username === "" &&
            url.password === ""
          );
        } catch {
          return false;
        }
      }, "Job URL must be a valid http:// or https:// URL")
      .optional(),
  );

/** Rejects control characters and symbols that never appear in a salary range. */
const optionalSalaryRange = () =>
  z.preprocess(
    emptyToUndefined,
    z
      .string()
      .trim()
      .max(100, "Salary range must not exceed 100 characters")
      .refine(
        (value) => !hasControlChars(value) && SALARY_PATTERN.test(value),
        "Salary range contains invalid characters",
      )
      .optional(),
  );

const isRealIsoDate = (value: string): boolean => {
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  const isRealDate =
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day;
  if (!isRealDate) return false;
  if (ISO_DATE_PATTERN.test(value)) return true;
  return ISO_DATE_TIME_PATTERN.test(value) && !Number.isNaN(Date.parse(value));
};

/**
 * Optional date filter. Empty values are treated as "no filter"; any other
 * value must be a real ISO 8601 date so typos such as `2026-02-31` are rejected
 * instead of being silently normalized by the Date parser.
 */
const optionalDateFilter = (field: string) =>
  z.preprocess(
    emptyToUndefined,
    z
      .string()
      .trim()
      .max(40, `${field} must not exceed 40 characters`)
      .refine((value) => isRealIsoDate(value), `${field} must be a valid ISO 8601 date`)
      .optional(),
  );

export const createJobSchema = z.object({
  body: z.object({
    companyName: z
      .string()
      .trim()
      .min(1, "Company name is required")
      .max(120, "Company name must not exceed 120 characters")
      .refine((value) => !hasControlChars(value), "Company name contains invalid characters"),
    role: z
      .string()
      .trim()
      .min(1, "Role is required")
      .max(120, "Role must not exceed 120 characters")
      .refine((value) => !hasControlChars(value), "Role contains invalid characters"),
    jobUrl: optionalHttpUrl(),
    salaryRange: optionalSalaryRange(),
    location: optionalTrimmedText(160, "Location"),
    status: jobStatusValue.optional(),
    notes: optionalTrimmedText(2000, "Notes"),
    resumeId: optionalId(),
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
        .refine((value) => !hasControlChars(value), "Company name contains invalid characters")
        .optional(),
      role: z
        .string()
        .trim()
        .min(1)
        .max(120, "Role must not exceed 120 characters")
        .refine((value) => !hasControlChars(value), "Role contains invalid characters")
        .optional(),
      jobUrl: optionalHttpUrl(),
      salaryRange: optionalSalaryRange(),
      location: optionalTrimmedText(160, "Location"),
      status: jobStatusValue.optional(),
      notes: optionalTrimmedText(2000, "Notes"),
      resumeId: optionalId(),
    })
    .refine((body) => Object.values(body).some((value) => value !== undefined), {
      message: "At least one field must be provided for update",
    }),
});

/** Validates the payload of PATCH /jobs/:id/status. */
export const updateJobStatusSchema = z.object({
  body: z.object({
    status: jobStatusValue,
  }),
});

/** Validates the payload of PATCH /jobs/:id/note. */
export const updateJobNoteSchema = z.object({
  body: z.object({
    notes: z
      .string()
      .trim()
      .max(2000, "Notes must not exceed 2000 characters")
      .refine((value) => !hasControlChars(value), "Notes contain invalid characters"),
  }),
});

/** Validates `:id` route params for job endpoints. */
export const jobIdParamSchema = z.object({
  params: z.object({
    id: z
      .string()
      .trim()
      .min(1, "Job id is required")
      .max(64, "Job id is invalid")
      .regex(ID_PATTERN, "Job id is invalid"),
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
      search: optionalTrimmedText(120, "Search"),
      status: jobStatusValue.optional(),
      location: optionalTrimmedText(160, "Location"),
      remoteOnly: z.enum(["true", "false", "1", "0"]).optional(),
      dateFrom: optionalDateFilter("dateFrom"),
      dateTo: optionalDateFilter("dateTo"),
      sortBy: z.enum(["appliedDate", "companyName", "status", "createdAt"]).optional(),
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
      },
    ),
});

/** Validates the payload of PATCH /jobs/bulk/status. */
export const bulkUpdateJobStatusSchema = z.object({
  body: z.object({
    jobIds: z
      .array(
        z
          .string()
          .trim()
          .min(1, "Job ID is required")
          .max(64, "Job ID is invalid")
          .regex(ID_PATTERN, "Job ID is invalid"),
      )
      .min(1, "At least one job ID is required")
      .max(200, "At most 200 jobs can be updated at once")
      .transform((ids) => Array.from(new Set(ids))),
    status: jobStatusValue,
  }),
});
