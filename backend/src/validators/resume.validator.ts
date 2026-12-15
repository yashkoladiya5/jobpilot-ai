import { z } from "zod";
import { config } from "../config";

/**
 * Zod schemas for resume endpoints that mutate files, share links, or pass
 * free text into analysis services. Path-like values are whitelisted because
 * several resume operations derive on-disk filenames from user input.
 */
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const PATH_SEPARATORS = /[\\/]/;
const ID_PATTERN = /^[A-Za-z0-9_-]+$/;

const hasControlChars = (value: string): boolean => CONTROL_CHARS.test(value);

const resumeId = z
  .string()
  .trim()
  .min(1, "Resume ID is required.")
  .max(64, "Resume ID is invalid.")
  .regex(ID_PATTERN, "Resume ID is invalid.");

const resumeName = z
  .string()
  .trim()
  .min(1, "New name is required")
  .max(255, "Name must not exceed 255 characters")
  .refine(
    (value) => !hasControlChars(value) && !PATH_SEPARATORS.test(value),
    "Name must not contain path separators or control characters",
  );

export const RESUME_MIME_ALLOWLIST = [
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
] as const;

const MIME_EXTENSION_MAP: Readonly<
  Record<(typeof RESUME_MIME_ALLOWLIST)[number], readonly string[]>
> = {
  "application/pdf": [".pdf"],
  "application/msword": [".doc"],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"],
  "text/plain": [".txt"],
};

const RESUME_EXTENSIONS = new Set(Object.values(MIME_EXTENSION_MAP).flat());

export const resumeVariationSchema = z.object({
  body: z.object({
    variationType: z
      .string()
      .trim()
      .min(1, "Variation type is required")
      .max(40, "Variation type must not exceed 40 characters")
      .regex(
        /^[A-Za-z0-9 _-]+$/,
        "Variation type may only contain letters, numbers, spaces, dashes, and underscores",
      ),
  }),
});

export const shareResumeSchema = z.object({
  // The body is optional: omitting it uses the default seven-day lifetime.
  body: z
    .object({
      expiresInDays: z.preprocess(
        (value) => (value === "" || value === null ? undefined : value),
        z.coerce
          .number()
          .int("expiresInDays must be a whole number")
          .min(1, "expiresInDays must be at least 1")
          .max(365, "expiresInDays must not exceed 365")
          .optional(),
      ),
    })
    .optional(),
});

export const renameResumeSchema = z.object({
  body: z.object({
    newName: resumeName,
  }),
});

export const translateResumeSchema = z.object({
  body: z.object({
    targetLanguage: z
      .string()
      .trim()
      .min(2, "Target language is required")
      .max(50, "Target language must not exceed 50 characters")
      .refine(
        (value) => !hasControlChars(value) && /^[\p{L}\p{M}\s().-]+$/u.test(value),
        "Target language contains invalid characters",
      ),
  }),
});

export const jobDescriptionBodySchema = z.object({
  body: z.object({
    jobDescription: z
      .string()
      .trim()
      .min(1, "Job description is required")
      .max(20000, "Job description must not exceed 20000 characters")
      .refine((value) => !hasControlChars(value), "Job description contains invalid characters"),
  }),
});

export const bulkDeleteResumesSchema = z.object({
  body: z.object({
    resumeIds: z
      .array(resumeId)
      .min(1, "At least one resume ID is required")
      .max(100, "At most 100 resumes can be deleted at once")
      .transform((ids) => Array.from(new Set(ids))),
  }),
});

/** Bounds the pagination query accepted by the resume list endpoint. */
export const resumeListQuerySchema = z.object({
  query: z.object({
    limit: z.coerce.number().int().min(1).max(100).optional(),
    offset: z.coerce.number().int().min(0).max(100_000).optional(),
  }),
});

/**
 * Validates resume file metadata using the same MIME/extension allowlist as
 * the upload middleware, so a spoofed MIME type or path-like filename cannot
 * pass one layer while being rejected by the other.
 */
export const resumeFileMetadataSchema = z
  .object({
    originalName: z
      .string()
      .trim()
      .min(1, "File name is required")
      .max(255, "File name must not exceed 255 characters")
      .refine(
        (value) => !hasControlChars(value) && !PATH_SEPARATORS.test(value),
        "File name must not contain path separators or control characters",
      )
      .refine(
        (value) => RESUME_EXTENSIONS.has(value.slice(value.lastIndexOf(".")).toLowerCase()),
        "Unsupported file extension",
      ),
    mimeType: z.enum(RESUME_MIME_ALLOWLIST),
    size: z.number().int().min(1).max(config.maxFileSize),
  })
  .superRefine((file, ctx) => {
    const extension = file.originalName.slice(file.originalName.lastIndexOf(".")).toLowerCase();
    if (!MIME_EXTENSION_MAP[file.mimeType].includes(extension)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["mimeType"],
        message: "File extension does not match the declared MIME type",
      });
    }
  });

/**
 * Validates the `:id` path parameter shared by every per-resume endpoint.
 * Registered via `router.param` so a malformed id is rejected once instead of
 * being re-validated (or forgotten) in each individual route.
 */
export const resumeIdParamSchema = z.object({
  params: z.object({
    id: resumeId,
  }),
});
