import { z } from "zod";
import { boundedText, emptyToUndefined, idString } from "./shared";
import { SUPPORTED_COVER_LETTER_TONES } from "../constants";

/**
 * Zod schemas for cover letter endpoints. Keeping them here means the route
 * layer rejects malformed or oversized payloads before any AI call is made.
 */
const toneSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.enum(SUPPORTED_COVER_LETTER_TONES));

const coverLetterBody = (label: string, max: number) => boundedText(label, max);

/** Validates POST /ai/cover-letter/generate. */
export const generateCoverLetterSchema = z.object({
  body: z.object({
    resumeId: idString("resumeId"),
    jobDescription: coverLetterBody("jobDescription", 20000),
    jobId: z.preprocess(emptyToUndefined, idString("jobId").optional()),
    tone: toneSchema.optional(),
  }),
});

/** Validates PATCH /ai/cover-letter/:id. */
export const updateCoverLetterSchema = z.object({
  body: z.object({
    coverLetterText: coverLetterBody("Cover letter text", 50000),
    tone: toneSchema.optional(),
  }),
});

/** Validates POST /ai/cover-letter/:id/adjust-tone. */
export const adjustToneSchema = z.object({
  body: z.object({
    tone: toneSchema,
  }),
});

/** Validates the :id parameter for per-letter endpoints. */
export const coverLetterIdParamSchema = z.object({
  params: z.object({
    id: idString("Cover letter ID"),
  }),
});

const optionalToneQuery = z.preprocess(emptyToUndefined, toneSchema.optional());

// Accept only real numbers or plain digit strings: z.coerce.number() turned
// booleans, arrays and hex/exponent strings into surprising page sizes.
const queryLimitSchema = z.preprocess(
  (value) => {
    const normalized = emptyToUndefined(value);
    if (typeof normalized === "string" && /^\d+$/.test(normalized.trim())) {
      return Number(normalized.trim());
    }
    return normalized;
  },
  z
    .number({ invalid_type_error: "limit must be a whole number" })
    .int("limit must be a whole number")
    .min(1, "limit must be at least 1")
    .max(100, "limit must not exceed 100")
    .optional(),
);

/**
 * Optional filters for the cover-letter list endpoint. An unknown tone is
 * rejected up front so callers get a precise 400 instead of an empty list.
 */
export const coverLetterListQuerySchema = z.object({
  query: z.object({
    tone: optionalToneQuery,
    limit: queryLimitSchema,
  }),
});
