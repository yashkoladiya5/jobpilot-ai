import { z } from "zod";

/**
 * Zod schemas for AI endpoints. Every field that becomes part of a model
 * prompt or an AI job payload is bounded so a single request cannot exhaust
 * tokens or memory.
 */
const jobDescription = z
  .string()
  .trim()
  .min(1, "Job description is required")
  .max(20000, "Job description must not exceed 20000 characters");

/** Validates the `:resumeId` / `:id` path parameter for AI endpoints. */
export const aiIdParamSchema = z.object({
  params: z.object({
    id: z.string().trim().min(1, "ID is required").max(64, "ID is invalid"),
  }),
});

/**
 * Shared query schema for AI history/list endpoints (resume analyses, job
 * analyses, cover letters, interview sessions). `limit` is capped so a client
 * cannot request an unbounded list, and `page` stays 1-based.
 */
export const aiListQuerySchema = z.object({
  query: z.object({
    page: z.coerce.number().int().min(1).max(500).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
  }),
});

export const analyzeJobBodySchema = z.object({
  body: z.object({
    jobDescription,
    jobId: z.string().trim().min(1).max(64).optional(),
  }),
});

export const matchResumeJobSchema = z.object({
  body: z.object({
    resumeId: z.string().trim().min(1, "resumeId is required").max(64),
    jobDescription,
  }),
});

export const submitAnswerSchema = z.object({
  body: z.object({
    questionId: z.string().trim().min(1, "questionId is required").max(64),
    answer: z
      .string()
      .trim()
      .min(1, "answer is required")
      .max(10000, "Answer must not exceed 10000 characters"),
  }),
});

export const rewriteToneSchema = z.object({
  body: z.object({
    currentCoverLetter: z
      .string()
      .trim()
      .min(1, "Cover letter is required")
      .max(50000, "Cover letter must not exceed 50000 characters"),
    targetTone: z
      .string()
      .trim()
      .min(2, "Target tone is required")
      .max(40, "Target tone must not exceed 40 characters"),
  }),
});

export const highlightKeywordsSchema = z.object({
  body: z.object({
    coverLetter: z
      .string()
      .trim()
      .min(1, "Cover letter is required")
      .max(50000, "Cover letter must not exceed 50000 characters"),
    jobDescription,
  }),
});

export const resignationLetterSchema = z.object({
  body: z.object({
    companyName: z
      .string()
      .trim()
      .min(1, "companyName is required")
      .max(200, "companyName must not exceed 200 characters"),
    lastDay: z
      .string()
      .trim()
      .min(1, "lastDay is required")
      .max(40, "lastDay must not exceed 40 characters"),
    reason: z.string().trim().max(500).optional(),
    tone: z.string().trim().min(2).max(40).optional(),
  }),
});

export const salaryNegotiationSchema = z.object({
  body: z.object({
    currentSalary: z.number().finite().min(0).max(1_000_000_000),
    offeredSalary: z.number().finite().min(0).max(1_000_000_000),
  }),
});

export const workStyleFitSchema = z.object({
  body: z.object({
    companyValuesText: z.string().trim().max(5000).optional(),
  }),
});

/** Validates handlers that only need a job description in the body. */
export const jobDescriptionOnlySchema = z.object({
  body: z.object({ jobDescription }),
});

/** Bounds the `:analysisId` parameter used by feedback endpoints. */
export const analysisIdParamSchema = z.object({
  params: z.object({
    analysisId: z
      .string()
      .trim()
      .min(1, "Analysis ID is required.")
      .max(64, "Analysis ID is invalid."),
  }),
});
