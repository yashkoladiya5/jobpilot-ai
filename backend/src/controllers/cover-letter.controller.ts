import { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { getUserId } from "../middleware/auth";
import { ApiError } from "../utils/ApiError";
import { CoverLetterService } from "../services/ai/cover-letter.service";
import {
  created as createdResponse,
  ok as okResponse,
} from "../utils/response";

/**
 * Controller for Cover Letter operations.
 * Handles generation and retrieval of AI cover letters.
 */
const coverLetterService = new CoverLetterService();

/**
 * Cover letters are private per-user content, so every success envelope opts
 * into `no-store` caching.
 */
const ok = (res: Response, message: string, data: unknown): void =>
  okResponse(res, message, data, { noStore: true });

const created = (res: Response, message: string, data: unknown): void =>
  createdResponse(res, message, data, { noStore: true });


/**
 * Reads the required :id path parameter, throwing a 400 ApiError when absent
 * so the global error handler emits the standard error envelope.
 */
function requireIdParam(req: Request): string {
  const id = typeof req.params.id === "string" ? req.params.id.trim() : "";
  if (!id) {
    throw ApiError.badRequest("Cover letter ID is required.");
  }
  if (id.length > 64) {
    throw ApiError.badRequest("Cover letter ID is invalid.");
  }
  return id;
}

export const generateCoverLetter = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { resumeId, jobDescription, jobId, tone } = req.body;
  if (typeof resumeId !== "string" || typeof jobDescription !== "string") {
    throw ApiError.badRequest("resumeId and jobDescription are required");
  }
  const cleanResumeId = resumeId.trim();
  const cleanDescription = jobDescription.trim();
  if (!cleanResumeId || !cleanDescription) {
    throw ApiError.badRequest("resumeId and jobDescription are required");
  }
  if (cleanDescription.length > 20000) {
    throw ApiError.badRequest("Job description is too long");
  }
  const result = await coverLetterService.generateCoverLetter(
    userId,
    cleanResumeId,
    cleanDescription,
    typeof jobId === "string" ? jobId.trim() : undefined,
    typeof tone === "string" ? tone.trim() : undefined
  );
  created(res, "Cover letter generated successfully", result);
});

export const getCoverLetter = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const id = requireIdParam(req);
  const result = await coverLetterService.getCoverLetter(id, userId);
  ok(res, "Cover letter fetched successfully", result);
});

export const getCoverLetters = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  // The route schema normalizes tone and bounds limit to 1..100, so both
  // arrive as clean optional values (or are absent when the caller sends
  // no filters). Reading them by type keeps the controller safe even if a
  // future route forgets the schema.
  const rawTone = req.query.tone;
  const rawLimit = req.query.limit;
  const result = await coverLetterService.getUserCoverLetters(userId, {
    tone: typeof rawTone === "string" && rawTone.trim() ? rawTone : undefined,
    limit:
      typeof rawLimit === "number" && Number.isInteger(rawLimit) && rawLimit > 0
        ? rawLimit
        : undefined,
  });
  ok(res, "Cover letters fetched successfully", result);
});

export const updateCoverLetter = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const id = requireIdParam(req);
  const { coverLetterText, tone } = req.body;

  if (typeof coverLetterText !== "string" || coverLetterText.trim().length === 0) {
    throw ApiError.badRequest("Cover letter text is required for update");
  }
  if (coverLetterText.length > 50000) {
    throw ApiError.badRequest("Cover letter text is too long");
  }

  const result = await coverLetterService.updateCoverLetter(
    userId,
    id,
    coverLetterText.trim(),
    typeof tone === "string" ? tone.trim() : undefined
  );
  ok(res, "Cover letter manually updated successfully", result);
});

export const deleteCoverLetter = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const id = requireIdParam(req);

  await coverLetterService.deleteCoverLetter(id, userId);

  ok(res, "Cover letter deleted successfully", null);
});

export const adjustTone = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const id = requireIdParam(req);
  const { tone } = req.body;

  if (typeof tone !== "string" || tone.trim().length === 0) {
    throw ApiError.badRequest("Tone is required for adjustment");
  }

  const result = await coverLetterService.adjustCoverLetterTone(
    userId,
    id,
    tone.trim()
  );

  ok(res, `Cover letter tone adjusted to ${tone} successfully`, result);
});

export const scoreLetterSpecificity = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const id = requireIdParam(req);

  const result = await coverLetterService.scoreLetterSpecificity(userId, id);

  ok(res, "Cover letter specificity scored successfully", result);
});

export const checkCallToAction = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const id = requireIdParam(req);

  const result = await coverLetterService.checkCallToAction(userId, id);

  ok(res, "Call to action checked successfully", result);
});

export const checkLengthConstraints = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const id = requireIdParam(req);

  const result = await coverLetterService.checkLengthConstraints(userId, id);

  ok(res, "Cover letter length constraints checked successfully", result);
});

export const scoreOpeningHook = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const id = requireIdParam(req);

  const result = await coverLetterService.scoreOpeningHook(userId, id);

  ok(res, "Opening hook scored successfully", result);
});

export const getCoverLetterStatistics = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await coverLetterService.getCoverLetterStatistics(userId);

  ok(res, "Cover letter statistics fetched successfully", result);
});

export const getCoverLetterReadinessScore = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const id = requireIdParam(req);
  const result = await coverLetterService.auditReadinessScore(userId, id);

  ok(res, "Cover letter readiness score audited successfully", result);
});
