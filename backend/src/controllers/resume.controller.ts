import { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { ApiError } from "../utils/ApiError";
import { getUserId } from "../middleware/auth";
import { parsePositiveInt } from "../utils/numbers";
import { requireStringArray } from "../utils/request";
import { ResumeService } from "../services/resume.service";

const resumeService = new ResumeService();

/** Uniform success envelope: 200 for successful operations. */
const ok = (res: Response, message: string, data: unknown): void => {
  res.status(200).json({ success: true, message, data });
};

/** Uniform success envelope: 201 for successful operations. */
const created = (res: Response, message: string, data: unknown): void => {
  res.status(201).json({ success: true, message, data });
};


export const uploadResume = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const file = req.file;

  if (!file) {
    throw ApiError.badRequest("No file uploaded");
  }

  const resume = await resumeService.uploadResume(userId, file);

  created(res, "Resume uploaded successfully", resume);
});

export const getResumes = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { limit, offset } = req.query;

  // Optional pagination parsing
  const parsedLimit = parsePositiveInt(limit, undefined);
  const parsedOffset = parsePositiveInt(offset, undefined);

  if ((parsedLimit !== undefined && (isNaN(parsedLimit) || parsedLimit < 1)) ||
      (parsedOffset !== undefined && (isNaN(parsedOffset) || parsedOffset < 0))) {
    throw ApiError.badRequest("Limit must be a positive integer and offset must be a non-negative integer");
  }

  const allResumes = await resumeService.getResumes(userId);

  // Apply the requested pagination window before responding.
  const start = parsedOffset ?? 0;
  const resumes =
    parsedLimit !== undefined
      ? allResumes.slice(start, start + parsedLimit)
      : allResumes.slice(start);

  res.status(200).json({
    success: true,
    message: "Resumes fetched successfully",
    data: resumes,
    meta: {
       totalCount: allResumes.length,
       limit: parsedLimit ?? allResumes.length,
       offset: start,
    }
  });
});

export const getResume = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;

  const resume = await resumeService.getResumeById(userId, id);

  ok(res, "Resume fetched successfully", resume);
});

export const deleteResume = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;

  await resumeService.deleteResume(userId, id);

  ok(res, "Resume deleted successfully", null);
});

export const setPrimaryResume = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const resume = await resumeService.setPrimaryResume(userId, id);
  ok(res, "Primary resume updated successfully", resume);
});

export const renameResume = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { newName } = req.body;
  
  if (!newName || typeof newName !== 'string' || newName.trim().length === 0) {
    throw ApiError.badRequest("New name is required and must be a valid string");
  }

  const resume = await resumeService.renameResume(userId, id, newName.trim());
  ok(res, "Resume renamed successfully", resume);
});

export const getPrimaryResume = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const resume = await resumeService.getPrimaryResume(userId);
  
  ok(res, "Primary resume fetched successfully", resume);
});

export const duplicateResume = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  
  const duplicatedResume = await resumeService.duplicateResume(userId, id);
  
  created(res, "Resume duplicated successfully", duplicatedResume);
});

export const getResumeStats = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const stats = await resumeService.getResumeStats(userId);
  
  ok(res, "Resume statistics fetched successfully", stats);
});

export const getRecentResumeActivity = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const activity = await resumeService.getRecentResumeActivity(userId);
  
  ok(res, "Recent resume activity fetched successfully", activity);
});

export const getResumeVersionHistory = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  
  const history = await resumeService.getResumeVersionHistory(userId, id);
  
  ok(res, "Resume version history fetched successfully", history);
});

export const getResumeQualityScore = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  
  const scoreData = await resumeService.getResumeQualityScore(userId, id);
  
  ok(res, "Resume quality score generated successfully", scoreData);
});

export const getAtsOptimizedText = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  
  const atsData = await resumeService.getAtsOptimizedText(userId, id);
  
  ok(res, "ATS optimized text generated successfully", atsData);
});

export const analyzeMissingKeywords = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { jobDescription } = req.body;
  
  const analysis = await resumeService.analyzeMissingKeywords(userId, id, jobDescription);
  
  ok(res, "Missing keywords analyzed successfully", analysis);
});

export const translateResume = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { targetLanguage } = req.body;
  
  const translation = await resumeService.translateResume(userId, id, targetLanguage);
  
  res.status(200).json({
    success: true,
    message: `Resume translated to ${targetLanguage} successfully`,
    data: translation,
  });
});

export const trackResumeView = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { source } = req.body;
  
  const viewLog = await resumeService.trackResumeView(userId, id, source);
  
  ok(res, "Resume view tracked successfully", viewLog);
});

export const generateShareableLink = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { expiresInDays } = req.body;

  if (
    expiresInDays !== undefined &&
    (typeof expiresInDays !== "number" || !Number.isFinite(expiresInDays))
  ) {
    throw ApiError.badRequest("expiresInDays must be a number");
  }

  const result = await resumeService.generateShareableLink(
    userId,
    id,
    expiresInDays,
  );
  
  ok(res, "Shareable link generated successfully", result);
});

export const generateResumeSummary = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  
  const summaryData = await resumeService.generateResumeSummary(userId, id);
  
  ok(res, "Resume summary generated successfully", summaryData);
});

export const exportResumeAsJson = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  
  const jsonData = await resumeService.exportResumeAsJson(userId, id);
  
  ok(res, "Resume exported as JSON successfully", jsonData);
});

export const cloneResume = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  
  const clonedResume = await resumeService.cloneResume(userId, id);
  
  created(res, "Resume cloned successfully", clonedResume);
});

export const generateJobTitleMatchReport = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { jobTitle } = req.body;
  
  const report = await resumeService.generateJobTitleMatchReport(userId, id, jobTitle);
  
  ok(res, "Job title match report generated successfully", report);
});

export const exportResumeAsPdf = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  
  const pdfData = await resumeService.exportResumeAsPdf(userId, id);
  
  ok(res, "Resume exported as PDF successfully", pdfData);
});

export const generateResumeVariations = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { variationType } = req.body;

  if (typeof variationType !== "string" || variationType.trim().length === 0) {
    throw ApiError.badRequest("Variation type is required");
  }

  const variedResume = await resumeService.generateResumeVariations(
    userId,
    id,
    variationType,
  );
  
  res.status(201).json({
    success: true,
    message: `Resume variation '${variationType}' generated successfully`,
    data: variedResume,
  });
});

export const bulkDeleteResumes = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { resumeIds } = req.body;

  const validatedResumeIds = requireStringArray(resumeIds, "A valid array of resume IDs is required.");

  const result = await resumeService.bulkDeleteResumes(userId, validatedResumeIds);
  
  res.status(200).json({
    success: true,
    message: result.message,
    data: result,
  });
});

export const generateResumeReadabilityScore = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  
  const scoreData = await resumeService.generateResumeReadabilityScore(userId, id);
  
  ok(res, "Resume readability score generated successfully", scoreData);
});

export const matchResumeKeywords = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { jobDescription } = req.body;
  
  const matchData = await resumeService.matchResumeKeywords(userId, id, jobDescription);
  
  ok(res, "Resume keywords matched successfully", matchData);
});

export const parseResumeSections = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  
  const parsedData = await resumeService.parseResumeSections(userId, id);
  
  ok(res, "Resume sections parsed successfully", parsedData);
});

export const generateResumeATSFormattingTips = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  
  const formattingTips = await resumeService.generateResumeATSFormattingTips(userId, id);
  
  ok(res, "ATS formatting tips generated successfully", formattingTips);
});

export const checkCoverLetterGrammar = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { coverLetterText } = req.body;
  
  const grammarData = await resumeService.checkCoverLetterGrammar(userId, id, coverLetterText);
  
  ok(res, "Cover letter grammar checked successfully", grammarData);
});

export const analyzeTone = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { documentText } = req.body;
  
  const toneData = await resumeService.analyzeTone(userId, id, documentText);
  
  ok(res, "Resume/Cover letter tone analyzed successfully", toneData);
});

export const calculateKeywordDensity = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { documentText, targetKeywords } = req.body;
  
  const densityData = await resumeService.calculateKeywordDensity(userId, id, documentText, targetKeywords);
  
  ok(res, "Keyword density calculated successfully", densityData);
});

export const calculateActionVerbDensity = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { documentText } = req.body;
  
  const verbData = await resumeService.calculateActionVerbDensity(userId, id, documentText);
  
  ok(res, "Action verb density calculated successfully", verbData);
});

export const calculateReadTime = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { documentText } = req.body;
  
  const readTimeData = await resumeService.calculateReadTime(userId, id, documentText);
  
  ok(res, "Resume read time calculated successfully", readTimeData);
});

export const estimateATSScore = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { documentText } = req.body;
  
  const atsData = await resumeService.estimateATSScore(userId, id, documentText);
  
  ok(res, "ATS score estimated successfully", atsData);
});

export const suggestActionVerbs = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { documentText } = req.body;
  
  const result = await resumeService.suggestActionVerbs(userId, id, documentText);
  
  ok(res, "Action verbs suggested successfully", result);
});

export const suggestSummaryStatement = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { documentText } = req.body;
  
  const result = await resumeService.suggestSummaryStatement(userId, id, documentText);
  
  ok(res, "Summary statement suggested successfully", result);
});

export const generateObjectiveStatement = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { targetRole } = req.body;
  
  const result = await resumeService.generateObjectiveStatement(userId, id, targetRole);
  
  ok(res, "Objective statement generated successfully", result);
});

export const calculateGrammarScore = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { documentText } = req.body;
  
  const result = await resumeService.calculateGrammarScore(userId, id, documentText);
  
  ok(res, "Grammar score calculated successfully", result);
});

export const extractKeyEntities = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { documentText } = req.body;
  
  const result = await resumeService.extractKeyEntities(userId, id, documentText);
  
  ok(res, "Key entities extracted successfully", result);
});

export const estimateReadTime = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { documentText } = req.body;
  
  const result = await resumeService.estimateReadTime(userId, id, documentText);
  
  ok(res, "Read time estimated successfully", result);
});

export const analyzeKeywordGap = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { documentText, jobKeywords } = req.body;

  const result = await resumeService.analyzeKeywordGap(userId, id, documentText, jobKeywords);

  ok(res, "Keyword gap analyzed successfully", result);
});

export const scoreResumeCompleteness = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { documentText } = req.body;

  const result = await resumeService.scoreResumeCompleteness(userId, id, documentText);

  ok(res, "Resume completeness scored successfully", result);
});

export const analyzeBulletImpact = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { documentText } = req.body;

  const result = await resumeService.analyzeBulletImpact(userId, id, documentText);

  ok(res, "Bullet impact analyzed successfully", result);
});

export const analyzeSectionBalance = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { documentText } = req.body;

  const result = await resumeService.analyzeSectionBalance(userId, id, documentText);

  ok(res, "Section balance analyzed successfully", result);
});

export const getKeywordDensityHeatmap = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { documentText } = req.body;

  const result = await resumeService.getKeywordDensityHeatmap(userId, id, documentText);

  ok(res, "Keyword density heatmap generated successfully", result);
});

export const runAtsFormatChecklist = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { documentText } = req.body;

  const result = await resumeService.runAtsFormatChecklist(userId, id, documentText);

  ok(res, "ATS format checklist completed successfully", result);
});
