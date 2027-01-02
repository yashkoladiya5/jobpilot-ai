import { z } from "zod";
import { isValidIsoDateString } from "../utils/dates";
import { boundedText, emptyToUndefined, hasControlChars, idString } from "./shared";

/**
 * Zod schemas for AI endpoints. Every field that becomes part of a model
 * prompt or an AI job payload is bounded so a single request cannot exhaust
 * tokens or memory.
 */

const optionalText = (label: string, max: number) =>
  z.preprocess(emptyToUndefined, boundedText(label, max).optional());

const requiredId = (label: string) => idString(label);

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

/** Validates the `:resumeId` path parameter on AI resume endpoints. */
export const aiResumeIdParamSchema = z.object({
  params: z.object({
    resumeId: requiredId("Resume ID"),
  }),
});

/** Validates the `:sessionId` path parameter on interview endpoints. */
export const aiSessionIdParamSchema = z.object({
  params: z.object({
    sessionId: requiredId("Session ID"),
  }),
});

/** Validates the `:matchId` path parameter on matching endpoints. */
export const aiMatchIdParamSchema = z.object({
  params: z.object({
    matchId: requiredId("Match ID"),
  }),
});

/**
 * Validates the `:jobId` path parameter. The interview generate route
 * declares it optional (`:jobId?`) so older clients can post the job id in
 * the request body instead; an absent parameter passes through untouched and
 * the controller resolves the id from the body. A present-but-blank id is
 * still rejected, matching every other id param schema.
 */
export const aiJobIdParamSchema = z.object({
  params: z.object({
    jobId: requiredId("Job ID").optional(),
  }),
});

/**
 * Accepts a number or plain decimal string, treating a blank string as
 * omitted. Booleans, arrays, hex/exponent strings and other values that
 * `z.coerce.number()` would silently convert stay invalid.
 */
const parseListQueryInt = (value: unknown): unknown => {
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed === "") return undefined;
    if (/^-?\d+(?:\.\d+)?$/.test(trimmed)) return Number(trimmed);
    return value;
  }
  if (typeof value === "number" && Number.isFinite(value)) return value;
  return value;
};

const listQueryInt = (
  label: string,
  min: number,
  max: number,
) =>
  z.preprocess(
    parseListQueryInt,
    z
      .number({ invalid_type_error: `${label} must be a whole number` })
      .int(`${label} must be a whole number`)
      .min(min, `${label} must be at least ${min}`)
      .max(max, `${label} must not exceed ${max}`)
      .optional(),
  );

/**
 * Shared query schema for AI history/list endpoints (resume analyses, job
 * analyses, cover letters, interview sessions). `limit` is capped so a client
 * cannot request an unbounded list, and `page` stays 1-based.
 */
export const aiListQuerySchema = z.object({
  query: z.object({
    page: listQueryInt("page", 1, 500),
    limit: listQueryInt("limit", 1, 100),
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
        (value) => {
          if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return isValidIsoDateString(value);
          // Date.parse accepts bare digit runs like "1" or "2025" as dates;
          // those are not meaningful last-day values.
          if (/^\d+$/.test(value)) return false;
          return !Number.isNaN(Date.parse(value));
        },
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
