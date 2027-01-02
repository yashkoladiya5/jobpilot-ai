import { z } from "zod";
import { ApplicationStatus } from "@prisma/client";
import { isValidIsoDateString } from "../utils/dates";
import {
  ID_PATTERN,
  boundedText,
  emptyToUndefined,
  hasControlChars,
  idString,
  isHttpUrl,
} from "./shared";

/**
 * Zod validation schemas for job application endpoints.
 * Ensures data integrity when creating or updating job records.
 */
const jobStatusEnum = z.nativeEnum(ApplicationStatus);

const SALARY_PATTERN = /^[\p{L}\p{N}\s$€£¥₹.,+\-/()%]+$/u;

const normalizeStatus = (value: unknown): unknown =>
  typeof value === "string" ? value.trim().toUpperCase() : value;

/**
 * Accepts a real number or a plain decimal string. Rejects booleans, arrays,
 * hex/exponent strings, and other values that z.coerce.number() silently
 * converts into surprising integers.
 */
const parseStrictNumeric = (value: unknown): unknown => {
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (/^-?\d+(?:\.\d+)?$/.test(trimmed)) return Number(trimmed);
  }
  return value;
};

const requiredInt = (
  min: number,
  max: number,
  wholeMessage: string,
  minMessage = wholeMessage,
  maxMessage = wholeMessage,
) =>
  z.preprocess(
    parseStrictNumeric,
    z
      .number({ invalid_type_error: wholeMessage })
      .int(wholeMessage)
      .min(min, minMessage)
      .max(max, maxMessage),
  );

const optionalInt = (
  min: number,
  max: number,
  wholeMessage: string,
  minMessage = wholeMessage,
  maxMessage = wholeMessage,
) =>
  z.preprocess(
    (value) => parseStrictNumeric(emptyToUndefined(value)),
    z
      .number({ invalid_type_error: wholeMessage })
      .int(wholeMessage)
      .min(min, minMessage)
      .max(max, maxMessage)
      .optional(),
  );

const jobStatusValue = z.preprocess(normalizeStatus, jobStatusEnum);

const optionalId = () =>
  z.preprocess(emptyToUndefined, idString("ID").optional());

const optionalTrimmedText = (max: number, label: string) =>
  z.preprocess(
    emptyToUndefined,
    boundedText(label, max, 0).optional(),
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
      .refine(isHttpUrl, "Job URL must be a valid http:// or https:// URL")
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

/**
 * Update payload variants of the optional fields. Unlike create, an explicit
 * blank string is meaningful on update: the service maps it to null so a
 * client can clear a stored URL, salary range, note, location, or resume link.
 */
const clearableHttpUrl = () =>
  z
    .string()
    .trim()
    .max(2048, "URL must not exceed 2048 characters")
    .refine((value) => !hasControlChars(value), "URL contains invalid characters")
    .refine(
      (value) => value === "" || isHttpUrl(value),
      "Job URL must be a valid http:// or https:// URL",
    )
    .optional();

const clearableSalaryRange = () =>
  z
    .string()
    .trim()
    .max(100, "Salary range must not exceed 100 characters")
    .refine(
      (value) => value === "" || (!hasControlChars(value) && SALARY_PATTERN.test(value)),
      "Salary range contains invalid characters",
    )
    .optional();

const clearableTrimmedText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} must not exceed ${max} characters`)
    .refine((value) => !hasControlChars(value), `${label} contains invalid characters`)
    .optional();

const clearableId = () =>
  z
    .string()
    .trim()
    .max(64, "ID is invalid")
    .refine((value) => value === "" || ID_PATTERN.test(value), "ID is invalid")
    .optional();

/**
 * Optional date filter. Empty values are treated as "no filter"; any other
 * value must be a real ISO 8601 date so typos such as `2026-02-31` are rejected
 * instead of being silently normalized by the Date parser. The strict
 * calendar check lives in `isValidIsoDateString`, shared with the analytics
 * validators.
 */
const optionalDateFilter = (field: string) =>
  z.preprocess(
    emptyToUndefined,
    z
      .string()
      .trim()
      .max(40, `${field} must not exceed 40 characters`)
      .refine((value) => isValidIsoDateString(value), `${field} must be a valid ISO 8601 date`)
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
      jobUrl: clearableHttpUrl(),
      salaryRange: clearableSalaryRange(),
      location: clearableTrimmedText(160, "Location"),
      status: jobStatusValue.optional(),
      notes: clearableTrimmedText(2000, "Notes"),
      resumeId: clearableId(),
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
/**
 * Lower-cases and trims lower-case enum-like query values so `?sortOrder=%20ASC%20`
 * and `?remoteOnly=TRUE` are accepted consistently with `status` normalization.
 */
const normalizeQueryEnum = (value: unknown): unknown =>
  typeof value === "string" ? value.trim().toLowerCase() : value;

const SORT_FIELDS = [
  "appliedDate",
  "companyName",
  "status",
  "createdAt",
] as const;

/** Case-insensitive match back to the canonical camelCase sort field. */
const normalizeSortBy = (value: unknown): unknown => {
  if (typeof value !== "string") return value;
  const lowered = value.trim().toLowerCase();
  return (
    SORT_FIELDS.find((field) => field.toLowerCase() === lowered) ?? lowered
  );
};

export const jobListQuerySchema = z.object({
  query: z
    .object({
      search: optionalTrimmedText(120, "Search"),
      status: jobStatusValue.optional(),
      location: optionalTrimmedText(160, "Location"),
      remoteOnly: z
        .preprocess(normalizeQueryEnum, z.enum(["true", "false", "1", "0"]))
        .optional(),
      dateFrom: optionalDateFilter("dateFrom"),
      dateTo: optionalDateFilter("dateTo"),
      sortBy: z
        .preprocess(
          normalizeSortBy,
          z.enum(["appliedDate", "companyName", "status", "createdAt"]),
        )
        .optional(),
      sortOrder: z
        .preprocess(normalizeQueryEnum, z.enum(["asc", "desc"]))
        .optional(),
      page: optionalInt(1, 500, "page must be a whole number"),
      limit: optionalInt(1, 100, "limit must be a whole number"),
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

const jobIdList = z
  .array(
    z
      .string()
      .trim()
      .min(1, "Job ID is required")
      .max(64, "Job ID is invalid")
      .regex(ID_PATTERN, "Job ID is invalid"),
  )
  .min(1, "At least one job ID is required")
  .max(200, "At most 200 jobs can be processed at once")
  .transform((ids) => Array.from(new Set(ids)));

/** Validates the payload of PATCH /jobs/bulk/status. */
export const bulkUpdateJobStatusSchema = z.object({
  body: z.object({
    jobIds: jobIdList,
    status: jobStatusValue,
  }),
});

/** Validates bulk archive/delete payloads that carry only a list of ids. */
export const bulkJobIdsSchema = z.object({
  body: z.object({
    jobIds: jobIdList,
  }),
});

/** Validates the archive-old-applications window (bounded to ten years). */
export const archiveOldApplicationsSchema = z.object({
  body: z.object({
    olderThanDays: optionalInt(
      1,
      3650,
      "olderThanDays must be a whole number",
      "olderThanDays must be at least 1",
      "olderThanDays must not exceed 3650",
    ),
  }),
});

/** Validates GET /jobs/salary-estimates; the role is echoed into the report. */
export const salaryEstimatesQuerySchema = z.object({
  query: z.object({
    role: boundedText("Role", 120),
  }),
});

/** Validates GET /jobs/skills/demand-report; matches the controller cap. */
export const demandedSkillsQuerySchema = z.object({
  query: z.object({
    limit: optionalInt(1, 50, "limit must be a whole number"),
  }),
});

/** Validates GET /jobs/follow-up-digest; matches the controller cap. */
export const followUpDigestQuerySchema = z.object({
  query: z.object({
    quietDays: optionalInt(1, 365, "quietDays must be a whole number"),
  }),
});

/** Validates POST /jobs/check-duplication; both fields reach the result message. */
export const checkDuplicationSchema = z.object({
  body: z.object({
    companyName: boundedText("Company name", 200),
    role: boundedText("Role", 200),
  }),
});

const emailValue = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, "Email must not exceed 254 characters")
  .email("A valid email is required")
  .refine((value) => !hasControlChars(value), "Email contains invalid characters");

/**
 * Validates POST /jobs/:id/schedule-interview. The date must be a real
 * ISO 8601 date (the service's Date parser would otherwise accept strings
 * like "March 5" with a year-dependent result), and every field is bounded
 * because all of them are appended to the job notes.
 */
export const scheduleInterviewSchema = z.object({
  body: z.object({
    date: z
      .string()
      .trim()
      .max(40, "Interview date must not exceed 40 characters")
      .refine(
        (value) => isValidIsoDateString(value),
        "Interview date must be a valid ISO 8601 date",
      ),
    type: boundedText("Interview type", 100),
    interviewer: z.preprocess(
      emptyToUndefined,
      boundedText("Interviewer", 120).optional(),
    ),
    link: optionalHttpUrl(),
  }),
});

/** Validates POST /jobs/:id/interview-feedback; notes are appended to the job. */
export const interviewFeedbackSchema = z.object({
  body: z.object({
    rating: requiredInt(
      1,
      5,
      "Rating must be a whole number",
      "Rating must be between 1 and 5",
      "Rating must be between 1 and 5",
    ),
    notes: boundedText("Feedback notes", 2000),
  }),
});

/** Validates POST /jobs/:id/contact; every field is appended to the job notes. */
export const addJobContactSchema = z.object({
  body: z.object({
    name: boundedText("Contact name", 120),
    email: z.preprocess(emptyToUndefined, emailValue.optional()),
    role: boundedText("Contact role", 120),
    linkedin: optionalHttpUrl(),
  }),
});

/** Validates POST /jobs/:id/detect-red-flags; mirrors the service minimum. */
export const detectRedFlagsSchema = z.object({
  body: z.object({
    jobDescriptionText: boundedText("Job description", 20000, 50),
  }),
});

/** Validates POST /jobs/:id/salary-competitiveness; a real positive number. */
export const salaryCompetitivenessSchema = z.object({
  body: z.object({
    offeredSalary: z
      .number()
      .finite("offeredSalary must be a finite number")
      .positive("offeredSalary must be greater than 0")
      .max(1_000_000_000, "offeredSalary is unrealistically large"),
  }),
});
