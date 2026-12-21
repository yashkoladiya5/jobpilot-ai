import { z } from "zod";
import { emptyToUndefined, hasControlChars, idString } from "./shared";

/**
 * Zod schemas for cover letter endpoints. Keeping them here means the route
 * layer rejects malformed or oversized payloads before any AI call is made.
 */
export const SUPPORTED_COVER_LETTER_TONES = [
  "professional",
  "enthusiastic",
  "confident",
  "humorous",
  "formal",
] as const;

const toneSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.enum(SUPPORTED_COVER_LETTER_TONES));

const coverLetterBody = (label: string, max: number) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required`)
    .max(max, `${label} must not exceed ${max} characters`)
    .refine((value) => !hasControlChars(value), `${label} contains invalid characters`);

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

/**
 * Optional filters for the cover-letter list endpoint. An unknown tone is
 * rejected up front so callers get a precise 400 instead of an empty list.
 */
export const coverLetterListQuerySchema = z.object({
  query: z.object({
    tone: toneSchema.optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
  }),
});
