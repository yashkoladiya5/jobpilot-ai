import { z } from "zod";

/**
 * Zod schemas for resume endpoints that mutate files, share links, or pass
 * free text into analysis services. Path-like values are whitelisted because
 * several resume operations derive on-disk filenames from user input.
 */
export const resumeVariationSchema = z.object({
  body: z.object({
    variationType: z
      .string()
      .trim()
      .min(1, "Variation type is required")
      .max(40, "Variation type must not exceed 40 characters")
      .regex(
        /^[A-Za-z0-9 _-]+$/,
        "Variation type may only contain letters, numbers, spaces, dashes, and underscores"
      ),
  }),
});

export const shareResumeSchema = z.object({
  // The body is optional: omitting it uses the default seven-day lifetime.
  body: z
    .object({
      expiresInDays: z.coerce
        .number()
        .int("expiresInDays must be a whole number")
        .min(1, "expiresInDays must be at least 1")
        .max(365, "expiresInDays must not exceed 365")
        .optional(),
    })
    .optional(),
});

export const renameResumeSchema = z.object({
  body: z.object({
    newName: z
      .string()
      .trim()
      .min(1, "New name is required")
      .max(255, "Name must not exceed 255 characters"),
  }),
});

export const translateResumeSchema = z.object({
  body: z.object({
    targetLanguage: z
      .string()
      .trim()
      .min(2, "Target language is required")
      .max(50, "Target language must not exceed 50 characters"),
  }),
});

export const jobDescriptionBodySchema = z.object({
  body: z.object({
    jobDescription: z
      .string()
      .trim()
      .min(1, "Job description is required")
      .max(20000, "Job description must not exceed 20000 characters"),
  }),
});

export const bulkDeleteResumesSchema = z.object({
  body: z.object({
    resumeIds: z
      .array(z.string().trim().min(1).max(64))
      .min(1, "At least one resume ID is required")
      .max(100, "At most 100 resumes can be deleted at once"),
  }),
});

/**
 * Validates the `:id` path parameter shared by every per-resume endpoint.
 * Registered via `router.param` so a malformed id is rejected once instead of
 * being re-validated (or forgotten) in each individual route.
 */
export const resumeIdParamSchema = z.object({
  params: z.object({
    id: z
      .string()
      .trim()
      .min(1, "Resume ID is required.")
      .max(64, "Resume ID is invalid."),
  }),
});
