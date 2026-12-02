import { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { getUserId } from "../middleware/auth";
import { ApiError } from "../utils/ApiError";
import { CoverLetterService } from "../services/ai/cover-letter.service";

/**
 * Controller for Cover Letter operations.
 * Handles generation and retrieval of AI cover letters.
 */
const coverLetterService = new CoverLetterService();

/**
 * Reads the required :id path parameter, throwing a 400 ApiError when absent
 * so the global error handler emits the standard error envelope.
 */
function requireIdParam(req: Request): string {
  const { id } = req.params;
  if (!id) {
    throw ApiError.badRequest("Cover letter ID is required.");
  }
  return id;
}

export const generateCoverLetter = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { resumeId, jobDescription, jobId, tone } = req.body;
  if (!resumeId || !jobDescription) {
    throw ApiError.badRequest("resumeId and jobDescription are required");
  }
  const result = await coverLetterService.generateCoverLetter(userId, resumeId, jobDescription, jobId, tone);
  res.status(201).json({
    success: true,
    message: "Cover letter generated successfully",
    data: result,
  });
});

export const getCoverLetter = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const id = requireIdParam(req);
  const result = await coverLetterService.getCoverLetter(id, userId);
  res.status(200).json({
    success: true,
    message: "Cover letter fetched successfully",
    data: result,
  });
});

export const getCoverLetters = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await coverLetterService.getUserCoverLetters(userId);
  res.status(200).json({
    success: true,
    message: "Cover letters fetched successfully",
    data: result,
  });
});

export const updateCoverLetter = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const id = requireIdParam(req);
  const { coverLetterText, tone } = req.body;

  if (!coverLetterText) {
    throw ApiError.badRequest("Cover letter text is required for update");
  }

  const result = await coverLetterService.updateCoverLetter(userId, id, coverLetterText, tone);
  res.status(200).json({
    success: true,
    message: "Cover letter manually updated successfully",
    data: result,
  });
});

export const deleteCoverLetter = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const id = requireIdParam(req);

  await coverLetterService.deleteCoverLetter(id, userId);

  res.status(200).json({
    success: true,
    message: "Cover letter deleted successfully",
    data: null,
  });
});

export const adjustTone = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const id = requireIdParam(req);
  const { tone } = req.body;

  if (!tone) {
    throw ApiError.badRequest("Tone is required for adjustment");
  }

  const result = await coverLetterService.adjustCoverLetterTone(userId, id, tone);

  res.status(200).json({
    success: true,
    message: `Cover letter tone adjusted to ${tone} successfully`,
    data: result,
  });
});

export const scoreLetterSpecificity = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const id = requireIdParam(req);

  const result = await coverLetterService.scoreLetterSpecificity(userId, id);

  res.status(200).json({
    success: true,
    message: "Cover letter specificity scored successfully",
    data: result,
  });
});

export const checkCallToAction = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const id = requireIdParam(req);

  const result = await coverLetterService.checkCallToAction(userId, id);

  res.status(200).json({
    success: true,
    message: "Call to action checked successfully",
    data: result,
  });
});

export const checkLengthConstraints = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const id = requireIdParam(req);

  const result = await coverLetterService.checkLengthConstraints(userId, id);

  res.status(200).json({
    success: true,
    message: "Cover letter length constraints checked successfully",
    data: result,
  });
});

export const scoreOpeningHook = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const id = requireIdParam(req);

  const result = await coverLetterService.scoreOpeningHook(userId, id);

  res.status(200).json({
    success: true,
    message: "Opening hook scored successfully",
    data: result,
  });
});

export const getCoverLetterStatistics = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await coverLetterService.getCoverLetterStatistics(userId);

  res.status(200).json({
    success: true,
    message: "Cover letter statistics fetched successfully",
    data: result,
  });
});

export const getCoverLetterReadinessScore = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const id = requireIdParam(req);
  const result = await coverLetterService.auditReadinessScore(userId, id);

  res.status(200).json({
    success: true,
    message: "Cover letter readiness score audited successfully",
    data: result,
  });
});
