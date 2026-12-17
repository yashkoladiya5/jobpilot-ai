import { z } from "zod";
import { isValidIsoDateString } from "../utils/dates";

/**
 * Zod schemas for AI endpoints. Every field that becomes part of a model
 * prompt or an AI job payload is bounded so a single request cannot exhaust
 * tokens or memory.
 */
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const ID_PATTERN = /^[A-Za-z0-9_-]+$/;

const hasControlChars = (value: string): boolean => CONTROL_CHARS.test(value);

const emptyToUndefined = (value: unknown): unknown =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

const boundedText = (label: string, max: number, min = 1) =>
  z
    .string()
    .trim()
    .min(min, `${label} must be at least ${min} character${min === 1 ? "" : "s"}`)
    .max(max, `${label} must not exceed ${max} characters`)
    .refine((value) => !hasControlChars(value), `${label} contains invalid characters`);

const optionalText = (label: string, max: number) =>
  z.preprocess(emptyToUndefined, boundedText(label, max).optional());

const requiredId = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required`)
    .max(64, `${label} is invalid`)
    .regex(ID_PATTERN, `${label} is invalid`);

const optionalId = (label: string) =>
  z.preprocess(emptyToUndefined, requiredId(label).optional());

const jobDescription = boundedText("Job description", 20000);
const coverLetterText = boundedText("Cover letter", 50000, 50);

const toneValue = z.preprocess(
  (value) => (typeof value === "string" ? value.trim().toLowerCase() : value),
  z.enum(["professional", "enthusiastic", "confident", "humorous", "formal"]),
);

const resignationTone = z.preprocess(
  emptyToUndefined,
  z
    .string()
    .trim()
    .regex(/^[A-Za-z ]{2,40}$/, "Tone is invalid")
    .optional(),
);

/** Validates the `:resumeId` / `:id` path parameter for AI endpoints. */
export const aiIdParamSchema = z.object({
  params: z.object({
    id: requiredId("ID"),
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
    jobId: optionalId("Job ID"),
  }),
});

export const matchResumeJobSchema = z.object({
  body: z.object({
    resumeId: requiredId("resumeId"),
    jobDescription,
  }),
});

export const submitAnswerSchema = z.object({
  body: z.object({
    questionId: requiredId("questionId"),
    answer: boundedText("Answer", 10000),
  }),
});

export const rewriteToneSchema = z.object({
  body: z.object({
    currentCoverLetter: coverLetterText,
    targetTone: toneValue,
  }),
});

export const highlightKeywordsSchema = z.object({
  body: z.object({
    coverLetter: coverLetterText,
    jobDescription,
  }),
});

export const resignationLetterSchema = z.object({
  body: z.object({
    companyName: boundedText("companyName", 200),
    lastDay: boundedText("lastDay", 40)
      .refine(
        (value) => /^[A-Za-z0-9 ,.\/-]+$/.test(value),
        "lastDay contains invalid characters",
      )
      .refine(
        (value) =>
          /^\d{4}-\d{2}-\d{2}$/.test(value)
            ? isValidIsoDateString(value)
            : !Number.isNaN(Date.parse(value)),
        "lastDay must be a valid date",
      ),
    reason: optionalText("Reason", 500),
    tone: resignationTone,
  }),
});

const salaryAmount = z.number().finite().min(0).max(1_000_000_000);

export const salaryNegotiationSchema = z.object({
  body: z.object({
    currentSalary: salaryAmount,
    offeredSalary: salaryAmount.positive("offeredSalary must be greater than 0"),
  }),
});

export const workStyleFitSchema = z.object({
  body: z.object({
    companyValuesText: optionalText("Company values", 5000),
  }),
});

/** Validates handlers that only need a job description in the body. */
export const jobDescriptionOnlySchema = z.object({
  body: z.object({ jobDescription }),
});

/** Bounds the `:analysisId` parameter used by feedback endpoints. */
export const analysisIdParamSchema = z.object({
  params: z.object({
    analysisId: requiredId("Analysis ID"),
  }),
});
