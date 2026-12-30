import { z } from "zod";
import { config } from "../config";
import { boundedText, emptyToUndefined, hasControlChars, idString } from "./shared";
import {
  RESUME_MIME_ALLOWLIST,
  isAllowedResumeFile,
  isResumeExtension,
  resumeExtensionOf,
} from "../utils/mime";

/**
 * Zod schemas for resume endpoints that mutate files, share links, or pass
 * free text into analysis services. Path-like values are whitelisted because
 * several resume operations derive on-disk filenames from user input.
 */
const PATH_SEPARATORS = /[\\/]/;
// Unlike free-text bodies, names must not contain tabs or newlines either:
// those characters would survive into a stored display name or log line.
const NAME_CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

const hasNameControlChars = (value: string): boolean => NAME_CONTROL_CHARS.test(value);

const resumeId = idString("Resume ID");

const resumeName = z
  .string()
  .trim()
  .min(1, "New name is required")
  .max(255, "Name must not exceed 255 characters")
  .refine(
    (value) => !hasNameControlChars(value) && !PATH_SEPARATORS.test(value),
    "Name must not contain path separators or control characters",
  );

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

// Accept only real numbers or plain digit strings: z.coerce.number() turned
// booleans and single-element arrays into 1/14, and accepted "0x10" / "1e2".
const expiryDaysSchema = z.preprocess(
  (value) => {
    const normalized = emptyToUndefined(value);
    if (typeof normalized === "string" && /^\d+$/.test(normalized.trim())) {
      return Number(normalized.trim());
    }
    return normalized;
  },
  z
    .number({ invalid_type_error: "expiresInDays must be a whole number" })
    .int("expiresInDays must be a whole number")
    .min(1, "expiresInDays must be at least 1")
    .max(365, "expiresInDays must not exceed 365")
    .optional(),
);

export const shareResumeSchema = z.object({
  // The body is optional: omitting it uses the default seven-day lifetime.
  body: z
    .object({
      expiresInDays: expiryDaysSchema,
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

/**
 * Bounded document text shared by the resume/cover-letter analysis
 * endpoints. These strings feed regex-heavy analysis, so an unbounded body
 * would let a single request pin the event loop for seconds.
 */
const analysisDocumentText = boundedText("Document text", 20000);

/** Bounded keyword phrase list for the density and gap endpoints. */
const keywordList = (label: string) =>
  z
    .array(boundedText(label, 100))
    .min(1, `At least one ${label.toLowerCase()} is required`)
    .max(20, `At most 20 ${label.toLowerCase()}s can be analyzed at once`);

/** Validates POST /resumes/:id/track-view; source is optional. */
export const trackResumeViewSchema = z.object({
  body: z.object({
    source: z.preprocess(emptyToUndefined, boundedText("Source", 100).optional()),
  }),
});

/** Validates POST /resumes/:id/title-match-report. */
export const jobTitleMatchSchema = z.object({
  body: z.object({
    jobTitle: boundedText("Job title", 200),
  }),
});

/**
 * Validates POST /resumes/:id/grammar-check. The minimum mirrors the
 * service contract: text shorter than 50 characters cannot be analyzed.
 */
export const coverLetterGrammarSchema = z.object({
  body: z.object({
    coverLetterText: boundedText("Cover letter text", 50000, 50),
  }),
});

/** Validates the documentText-only analysis endpoints (tone, densities, ...). */
export const documentTextSchema = z.object({
  body: z.object({
    documentText: analysisDocumentText,
  }),
});

/**
 * Validates POST /resumes/:id/keyword-density. The keyword array must be a
 * real array of bounded phrases: the service maps over it directly, so a
 * string or number payload would otherwise crash with a 500.
 */
export const keywordDensitySchema = z.object({
  body: z.object({
    documentText: analysisDocumentText,
    targetKeywords: keywordList("Keyword"),
  }),
});

/** Validates POST /resumes/:id/keyword-gap. */
export const keywordGapSchema = z.object({
  body: z.object({
    documentText: analysisDocumentText,
    jobKeywords: keywordList("Job keyword"),
  }),
});

/** Validates POST /resumes/:id/generate-objective. */
export const targetRoleSchema = z.object({
  body: z.object({
    targetRole: boundedText("Target role", 200),
  }),
});

export const jobDescriptionBodySchema = z.object({
  body: z.object({
    jobDescription: boundedText("Job description", 20000),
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
        (value) => !hasNameControlChars(value) && !PATH_SEPARATORS.test(value),
        "File name must not contain path separators or control characters",
      )
      .refine(
        (value) => isResumeExtension(value),
        "Unsupported file extension",
      ),
    mimeType: z.preprocess(
      (value) => (typeof value === "string" ? value.trim().toLowerCase() : value),
      z.enum(RESUME_MIME_ALLOWLIST),
    ),
    size: z.number().int().min(1).max(config.maxFileSize),
  })
  .superRefine((file, ctx) => {
    if (isAllowedResumeFile(file.mimeType, file.originalName)) return;
    const extension = resumeExtensionOf(file.originalName);
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["mimeType"],
      message: extension
        ? "File extension does not match the declared MIME type"
        : "File must have a supported extension",
    });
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
