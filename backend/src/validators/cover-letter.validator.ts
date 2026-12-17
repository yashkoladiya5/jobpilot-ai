import { z } from "zod";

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

const emptyToUndefined = (value: unknown): unknown =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

const toneSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.enum(SUPPORTED_COVER_LETTER_TONES));

/** Validates POST /ai/cover-letter/generate. */
export const generateCoverLetterSchema = z.object({
  body: z.object({
    resumeId: z.string().trim().min(1, "resumeId is required").max(64),
    jobDescription: z
      .string()
      .trim()
      .min(1, "jobDescription is required")
      .max(20000, "jobDescription must not exceed 20000 characters"),
    jobId: z.preprocess(
      emptyToUndefined,
      z.string().trim().min(1, "jobId must not be empty").max(64, "jobId must not exceed 64 characters").optional(),
    ),
    tone: toneSchema.optional(),
  }),
});

/** Validates PATCH /ai/cover-letter/:id. */
export const updateCoverLetterSchema = z.object({
  body: z.object({
    coverLetterText: z
      .string()
      .trim()
      .min(1, "Cover letter text is required for update")
      .max(50000, "Cover letter text must not exceed 50000 characters"),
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
    id: z.string().trim().min(1, "Cover letter ID is required.").max(64),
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
