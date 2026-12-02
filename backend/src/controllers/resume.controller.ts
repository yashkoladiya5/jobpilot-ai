import { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { ApiError } from "../utils/ApiError";
import { getUserId } from "../middleware/auth";
import { parsePositiveInt } from "../utils/numbers";
import { requireStringArray } from "../utils/request";
import { ResumeService } from "../services/resume.service";

const resumeService = new ResumeService();

export const uploadResume = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const file = req.file;

  if (!file) {
    throw ApiError.badRequest("No file uploaded");
  }

  const resume = await resumeService.uploadResume(userId, file);

  res.status(201).json({
    success: true,
    message: "Resume uploaded successfully",
    data: resume,
  });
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

  res.status(200).json({
    success: true,
    message: "Resume fetched successfully",
    data: resume,
  });
});

export const deleteResume = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;

  await resumeService.deleteResume(userId, id);

  res.status(200).json({
    success: true,
    message: "Resume deleted successfully",
    data: null,
  });
});

export const setPrimaryResume = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const resume = await resumeService.setPrimaryResume(userId, id);
  res.status(200).json({
    success: true,
    message: "Primary resume updated successfully",
    data: resume,
  });
});

export const renameResume = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { newName } = req.body;
  
  if (!newName || typeof newName !== 'string' || newName.trim().length === 0) {
    throw ApiError.badRequest("New name is required and must be a valid string");
  }

  const resume = await resumeService.renameResume(userId, id, newName.trim());
  res.status(200).json({
    success: true,
    message: "Resume renamed successfully",
    data: resume,
  });
});

export const getPrimaryResume = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const resume = await resumeService.getPrimaryResume(userId);
  
  res.status(200).json({
    success: true,
    message: "Primary resume fetched successfully",
    data: resume,
  });
});

export const duplicateResume = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  
  const duplicatedResume = await resumeService.duplicateResume(userId, id);
  
  res.status(201).json({
    success: true,
    message: "Resume duplicated successfully",
    data: duplicatedResume,
  });
});

export const getResumeStats = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const stats = await resumeService.getResumeStats(userId);
  
  res.status(200).json({
    success: true,
    message: "Resume statistics fetched successfully",
    data: stats,
  });
});

export const getRecentResumeActivity = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const activity = await resumeService.getRecentResumeActivity(userId);
  
  res.status(200).json({
    success: true,
    message: "Recent resume activity fetched successfully",
    data: activity,
  });
});

export const getResumeVersionHistory = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  
  const history = await resumeService.getResumeVersionHistory(userId, id);
  
  res.status(200).json({
    success: true,
    message: "Resume version history fetched successfully",
    data: history,
  });
});

export const getResumeQualityScore = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  
  const scoreData = await resumeService.getResumeQualityScore(userId, id);
  
  res.status(200).json({
    success: true,
    message: "Resume quality score generated successfully",
    data: scoreData,
  });
});

export const getAtsOptimizedText = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  
  const atsData = await resumeService.getAtsOptimizedText(userId, id);
  
  res.status(200).json({
    success: true,
    message: "ATS optimized text generated successfully",
    data: atsData,
  });
});

export const analyzeMissingKeywords = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { jobDescription } = req.body;
  
  const analysis = await resumeService.analyzeMissingKeywords(userId, id, jobDescription);
  
  res.status(200).json({
    success: true,
    message: "Missing keywords analyzed successfully",
    data: analysis,
  });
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
  
  res.status(200).json({
    success: true,
    message: "Resume view tracked successfully",
    data: viewLog,
  });
});

export const generateShareableLink = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { expiresInDays } = req.body;
  
  const result = await resumeService.generateShareableLink(userId, id, expiresInDays);
  
  res.status(200).json({
    success: true,
    message: "Shareable link generated successfully",
    data: result,
  });
});

export const generateResumeSummary = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  
  const summaryData = await resumeService.generateResumeSummary(userId, id);
  
  res.status(200).json({
    success: true,
    message: "Resume summary generated successfully",
    data: summaryData,
  });
});

export const exportResumeAsJson = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  
  const jsonData = await resumeService.exportResumeAsJson(userId, id);
  
  res.status(200).json({
    success: true,
    message: "Resume exported as JSON successfully",
    data: jsonData,
  });
});

export const cloneResume = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  
  const clonedResume = await resumeService.cloneResume(userId, id);
  
  res.status(201).json({
    success: true,
    message: "Resume cloned successfully",
    data: clonedResume,
  });
});

export const generateJobTitleMatchReport = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { jobTitle } = req.body;
  
  const report = await resumeService.generateJobTitleMatchReport(userId, id, jobTitle);
  
  res.status(200).json({
    success: true,
    message: "Job title match report generated successfully",
    data: report,
  });
});

export const exportResumeAsPdf = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  
  const pdfData = await resumeService.exportResumeAsPdf(userId, id);
  
  res.status(200).json({
    success: true,
    message: "Resume exported as PDF successfully",
    data: pdfData,
  });
});

export const generateResumeVariations = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { variationType } = req.body;
  
  const variedResume = await resumeService.generateResumeVariations(userId, id, variationType);
  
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
  
  res.status(200).json({
    success: true,
    message: "Resume readability score generated successfully",
    data: scoreData,
  });
});

export const matchResumeKeywords = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { jobDescription } = req.body;
  
  const matchData = await resumeService.matchResumeKeywords(userId, id, jobDescription);
  
  res.status(200).json({
    success: true,
    message: "Resume keywords matched successfully",
    data: matchData,
  });
});

export const parseResumeSections = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  
  const parsedData = await resumeService.parseResumeSections(userId, id);
  
  res.status(200).json({
    success: true,
    message: "Resume sections parsed successfully",
    data: parsedData,
  });
});

export const generateResumeATSFormattingTips = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  
  const formattingTips = await resumeService.generateResumeATSFormattingTips(userId, id);
  
  res.status(200).json({
    success: true,
    message: "ATS formatting tips generated successfully",
    data: formattingTips,
  });
});

export const checkCoverLetterGrammar = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { coverLetterText } = req.body;
  
  const grammarData = await resumeService.checkCoverLetterGrammar(userId, id, coverLetterText);
  
  res.status(200).json({
    success: true,
    message: "Cover letter grammar checked successfully",
    data: grammarData,
  });
});

export const analyzeTone = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { documentText } = req.body;
  
  const toneData = await resumeService.analyzeTone(userId, id, documentText);
  
  res.status(200).json({
    success: true,
    message: "Resume/Cover letter tone analyzed successfully",
    data: toneData,
  });
});

export const calculateKeywordDensity = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { documentText, targetKeywords } = req.body;
  
  const densityData = await resumeService.calculateKeywordDensity(userId, id, documentText, targetKeywords);
  
  res.status(200).json({
    success: true,
    message: "Keyword density calculated successfully",
    data: densityData,
  });
});

export const calculateActionVerbDensity = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { documentText } = req.body;
  
  const verbData = await resumeService.calculateActionVerbDensity(userId, id, documentText);
  
  res.status(200).json({
    success: true,
    message: "Action verb density calculated successfully",
    data: verbData,
  });
});

export const calculateReadTime = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { documentText } = req.body;
  
  const readTimeData = await resumeService.calculateReadTime(userId, id, documentText);
  
  res.status(200).json({
    success: true,
    message: "Resume read time calculated successfully",
    data: readTimeData,
  });
});

export const estimateATSScore = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { documentText } = req.body;
  
  const atsData = await resumeService.estimateATSScore(userId, id, documentText);
  
  res.status(200).json({
    success: true,
    message: "ATS score estimated successfully",
    data: atsData,
  });
});

export const suggestActionVerbs = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { documentText } = req.body;
  
  const result = await resumeService.suggestActionVerbs(userId, id, documentText);
  
  res.status(200).json({
    success: true,
    message: "Action verbs suggested successfully",
    data: result,
  });
});

export const suggestSummaryStatement = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { documentText } = req.body;
  
  const result = await resumeService.suggestSummaryStatement(userId, id, documentText);
  
  res.status(200).json({
    success: true,
    message: "Summary statement suggested successfully",
    data: result,
  });
});

export const generateObjectiveStatement = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { targetRole } = req.body;
  
  const result = await resumeService.generateObjectiveStatement(userId, id, targetRole);
  
  res.status(200).json({
    success: true,
    message: "Objective statement generated successfully",
    data: result,
  });
});

export const calculateGrammarScore = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { documentText } = req.body;
  
  const result = await resumeService.calculateGrammarScore(userId, id, documentText);
  
  res.status(200).json({
    success: true,
    message: "Grammar score calculated successfully",
    data: result,
  });
});

export const extractKeyEntities = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { documentText } = req.body;
  
  const result = await resumeService.extractKeyEntities(userId, id, documentText);
  
  res.status(200).json({
    success: true,
    message: "Key entities extracted successfully",
    data: result,
  });
});

export const estimateReadTime = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { documentText } = req.body;
  
  const result = await resumeService.estimateReadTime(userId, id, documentText);
  
  res.status(200).json({
    success: true,
    message: "Read time estimated successfully",
    data: result,
  });
});

export const analyzeKeywordGap = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { documentText, jobKeywords } = req.body;

  const result = await resumeService.analyzeKeywordGap(userId, id, documentText, jobKeywords);

  res.status(200).json({
    success: true,
    message: "Keyword gap analyzed successfully",
    data: result,
  });
});

export const scoreResumeCompleteness = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { documentText } = req.body;

  const result = await resumeService.scoreResumeCompleteness(userId, id, documentText);

  res.status(200).json({
    success: true,
    message: "Resume completeness scored successfully",
    data: result,
  });
});

export const analyzeBulletImpact = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { documentText } = req.body;

  const result = await resumeService.analyzeBulletImpact(userId, id, documentText);

  res.status(200).json({
    success: true,
    message: "Bullet impact analyzed successfully",
    data: result,
  });
});

export const analyzeSectionBalance = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { documentText } = req.body;

  const result = await resumeService.analyzeSectionBalance(userId, id, documentText);

  res.status(200).json({
    success: true,
    message: "Section balance analyzed successfully",
    data: result,
  });
});

export const getKeywordDensityHeatmap = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { documentText } = req.body;

  const result = await resumeService.getKeywordDensityHeatmap(userId, id, documentText);

  res.status(200).json({
    success: true,
    message: "Keyword density heatmap generated successfully",
    data: result
  });
});

export const runAtsFormatChecklist = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { documentText } = req.body;

  const result = await resumeService.runAtsFormatChecklist(userId, id, documentText);

  res.status(200).json({
    success: true,
    message: "ATS format checklist completed successfully",
    data: result
  });
});
