import { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { logger } from "../utils/logger";
import { getUserId } from "../middleware/auth";
import { parsePositiveIntOrThrow } from "../utils/numbers";
import { ApiError } from "../utils/ApiError";
import { ResumeAnalysisService } from "../services/ai/resume-analysis.service";
import { JobAnalysisService } from "../services/ai/job-analysis.service";
import { matchingService } from "../services/ai/matching.service";
import { interviewService } from "../services/ai/interview.service";
import { careerInsightsService } from "../services/ai/career-insights.service";

/**
 * Controller for AI Operations.
 * Wraps service calls for Resume/Job analysis, matchmaking, and interview prep.
 */
const resumeAnalysisService = new ResumeAnalysisService();
const jobAnalysisService = new JobAnalysisService();

const ID_PARAM_LABELS = {
  jobId: "Job ID",
  resumeId: "Resume ID",
  analysisId: "Analysis ID",
  sessionId: "Session ID",
  matchId: "Match ID",
} as const;

type IdParam = keyof typeof ID_PARAM_LABELS;

/**
 * Reads a required path parameter, throwing a 400 ApiError when it is absent
 * so the global error handler emits the standard error envelope.
 */
function requireIdParam(req: Request, param: IdParam): string {
  const value = req.params[param];
  if (!value) {
    throw ApiError.badRequest(`${ID_PARAM_LABELS[param]} is required.`);
  }
  return value;
}

/**
 * Requires a path parameter, then runs and responds with the given service call.
 * Throws a 400 ApiError when the route parameter is absent.
 */
async function withIdParam<T>(
  req: Request,
  res: Response,
  param: IdParam,
  message: string,
  run: (userId: string, id: string) => Promise<T>
) {
  const userId = getUserId(req);
  const id = requireIdParam(req, param);
  const result = await run(userId, id);
  res.status(200).json({ success: true, message, data: result });
}

// Resume Analysis

export const analyzeResume = asyncHandler(async (req: Request, res: Response) => {
  await withIdParam(req, res, "resumeId", "Resume analysis completed successfully", async (userId, resumeId) => {
    logger.info(`[AI Controller] Starting resume analysis for user ${userId}, resume ${resumeId}`);
    const analysis = await resumeAnalysisService.analyzeResume(userId, resumeId);
    logger.info(`[AI Controller] Finished resume analysis for resume ${resumeId}`);
    return analysis;
  });
});

export const getResumeAnalysis = asyncHandler(async (req: Request, res: Response) => {
  await withIdParam(req, res, "resumeId", "Resume analysis fetched successfully",
    (userId, resumeId) => resumeAnalysisService.getAnalysisByResume(resumeId, userId));
});

export const getResumeAnalyses = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const analyses = await resumeAnalysisService.getUserAnalyses(userId);
  res.status(200).json({ success: true, message: "Resume analyses fetched successfully", data: analyses });
});

export const getLatestResumeAnalysis = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  logger.info(`[AI Controller] Fetching latest resume analysis for user ${userId}`);
  const analysis = await resumeAnalysisService.getLatestResumeAnalysis(userId);
  res.status(200).json({ success: true, message: "Latest resume analysis fetched successfully", data: analysis });
});

export const getResumeRedFlags = asyncHandler(async (req: Request, res: Response) => {
  await withIdParam(req, res, "resumeId", "Resume red flags generated successfully",
    (userId, resumeId) => resumeAnalysisService.getResumeRedFlags(userId, resumeId));
});

export const getResumeKeywordOptimization = asyncHandler(async (req: Request, res: Response) => {
  await withIdParam(req, res, "resumeId", "Resume keyword optimization generated successfully",
    (userId, resumeId) => resumeAnalysisService.getResumeKeywordOptimization(userId, resumeId));
});

export const getSmartResumeSummary = asyncHandler(async (req: Request, res: Response) => {
  await withIdParam(req, res, "resumeId", "Smart resume summary generated successfully",
    (userId, resumeId) => resumeAnalysisService.generateSmartResumeSummary(userId, resumeId));
});

// Job Analysis

export const analyzeJob = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { jobDescription, jobId } = req.body;

  if (!jobDescription || typeof jobDescription !== "string" || jobDescription.trim().length === 0) {
    throw ApiError.badRequest("jobDescription is required");
  }

  const analysis = await jobAnalysisService.analyzeJobDescription(userId, jobDescription, jobId);
  res.status(200).json({ success: true, message: "Job analysis completed", data: analysis });
});

export const getJobAnalysis = asyncHandler(async (req: Request, res: Response) => {
  await withIdParam(req, res, "analysisId", "Job analysis fetched successfully",
    (userId, analysisId) => jobAnalysisService.getAnalysisById(analysisId, userId));
});

export const getJobAnalyses = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const analyses = await jobAnalysisService.getUserAnalyses(userId);
  res.status(200).json({ success: true, message: "Job analyses fetched successfully", data: analyses });
});

export const deleteJobAnalysis = asyncHandler(async (req: Request, res: Response) => {
  await withIdParam(req, res, "analysisId", "Job analysis deleted successfully",
    async (userId, analysisId) => {
      await jobAnalysisService.deleteJobAnalysis(analysisId, userId);
      return null;
    });
});

export const deleteResumeAnalysis = asyncHandler(async (req: Request, res: Response) => {
  await withIdParam(req, res, "analysisId", "Resume analysis deleted successfully",
    async (userId, analysisId) => {
      await resumeAnalysisService.deleteResumeAnalysis(analysisId, userId);
      return null;
    });
});

// Resume Matching

export const matchResumeJob = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { resumeId, jobDescription } = req.body;
  if (!resumeId || !jobDescription) {
    throw ApiError.badRequest("resumeId and jobDescription are required");
  }
  const result = await matchingService.matchResumeAndJob(userId, resumeId, jobDescription);
  res.status(200).json({ success: true, message: "Match analysis completed", data: result });
});

export const getMatchResult = asyncHandler(async (req: Request, res: Response) => {
  await withIdParam(req, res, "matchId", "Match result fetched",
    (userId, matchId) => matchingService.getMatchResult(matchId, userId));
});

export const getTopMatches = asyncHandler(async (req: Request, res: Response) => {
  await withIdParam(req, res, "resumeId", "Top matches fetched successfully", async (userId, resumeId) => {
    const parsedLimit = parsePositiveIntOrThrow(req.query.limit, 5, "limit must be a positive integer");
    return matchingService.getTopMatchesForResume(resumeId, userId, parsedLimit);
  });
});

export const getMatchDetails = asyncHandler(async (req: Request, res: Response) => {
  await withIdParam(req, res, "matchId", "Match detailed breakdown fetched successfully",
    (userId, matchId) => matchingService.getMatchDetails(matchId, userId));
});

export const getRecentMatches = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const parsedLimit = parsePositiveIntOrThrow(req.query.limit, 5, "limit must be a positive integer");
  const matches = await matchingService.getRecentMatches(userId, parsedLimit);
  res.status(200).json({ success: true, message: "Recent matches fetched successfully", data: matches });
});

// Interview Prep

export const generateInterview = asyncHandler(async (req: Request, res: Response) => {
  await withIdParam(req, res, "jobId", "Interview questions generated",
    (userId, jobId) => interviewService.generateQuestions(userId, jobId));
});

export const getInterviewSessions = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await interviewService.getSessions(userId);
  res.status(200).json({ success: true, message: "Interview sessions fetched", data: result });
});

export const getInterviewSession = asyncHandler(async (req: Request, res: Response) => {
  await withIdParam(req, res, "sessionId", "Interview session fetched",
    (userId, sessionId) => interviewService.getSession(sessionId, userId));
});

export const submitAnswer = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { questionId, answer } = req.body;
  if (!questionId || !answer) {
    throw ApiError.badRequest("questionId and answer are required");
  }
  const result = await interviewService.submitAnswer(questionId, answer, userId);
  res.status(200).json({ success: true, message: "Answer submitted", data: result });
});

export const completeInterview = asyncHandler(async (req: Request, res: Response) => {
  await withIdParam(req, res, "sessionId", "Interview completed",
    (userId, sessionId) => interviewService.completeSession(sessionId, userId));
});

export const getInterviewResult = asyncHandler(async (req: Request, res: Response) => {
  await withIdParam(req, res, "sessionId", "Interview result fetched",
    (userId, sessionId) => interviewService.getResult(sessionId, userId));
});

export const resetInterviewSession = asyncHandler(async (req: Request, res: Response) => {
  await withIdParam(req, res, "sessionId", "Interview session reset successfully",
    (userId, sessionId) => interviewService.resetSession(sessionId, userId));
});

export const deleteInterviewSession = asyncHandler(async (req: Request, res: Response) => {
  await withIdParam(req, res, "sessionId", "Interview session permanently deleted",
    (userId, sessionId) => interviewService.deleteSession(sessionId, userId));
});

export const archiveInterviewSession = asyncHandler(async (req: Request, res: Response) => {
  await withIdParam(req, res, "sessionId", "Interview session archived successfully",
    (userId, sessionId) => interviewService.archiveInterviewSession(sessionId, userId));
});

export const getInterviewTips = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  logger.info(`[AI Controller] Fetching interview tips for user ${userId}`);
  const tips = await interviewService.getInterviewTips(userId);
  res.status(200).json({ success: true, message: "Interview tips generated successfully", data: tips });
});

export const getInterviewCategoryStats = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const stats = await interviewService.getInterviewCategoryStats(userId);
  res.status(200).json({ success: true, message: "Interview category stats generated successfully", data: stats });
});

export const getInterviewReadinessScore = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const score = await interviewService.getInterviewReadinessScore(userId);
  res.status(200).json({ success: true, message: "Interview readiness score generated successfully", data: score });
});

export const generateMockTechnicalAssessment = asyncHandler(async (req: Request, res: Response) => {
  await withIdParam(req, res, "jobId", "Mock technical assessment generated successfully",
    (userId, jobId) => interviewService.generateMockTechnicalAssessment(userId, jobId));
});

export const generateMockBehavioralAssessment = asyncHandler(async (req: Request, res: Response) => {
  await withIdParam(req, res, "jobId", "Mock behavioral assessment generated successfully",
    (userId, jobId) => interviewService.generateMockBehavioralAssessment(userId, jobId));
});

export const generateMockSystemDesignAssessment = asyncHandler(async (req: Request, res: Response) => {
  await withIdParam(req, res, "jobId", "Mock system design assessment generated successfully",
    (userId, jobId) => interviewService.generateMockSystemDesignAssessment(userId, jobId));
});

// Career Insights

export const getCareerInsights = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const insights = await careerInsightsService.getLatestInsights(userId);
  if (!insights) {
    const result = await careerInsightsService.computeInsights(userId);
    res.status(200).json({ success: true, message: "Career insights computed", data: result });
    return;
  }
  res.status(200).json({ success: true, message: "Career insights fetched", data: insights });
});

export const computeCareerInsights = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  // Force a re-computation of insights rather than using cached
  logger.info(`[AI Controller] Forcing compute career insights for user ${userId}`);
  const result = await careerInsightsService.computeInsights(userId, { forceRefresh: true });
  res.status(200).json({ success: true, message: "Career insights forcefully re-computed", data: result });
});

export const getCareerInsightsHistory = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await careerInsightsService.getInsightsHistory(userId);
  res.status(200).json({ success: true, message: "Career insights history fetched", data: result });
});

export const deleteCareerInsightsHistory = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  logger.info(`[AI Controller] Deleting career insights history for user ${userId}`);
  const result = await careerInsightsService.deleteInsightsHistory(userId);
  res.status(200).json({ success: true, message: "Career insights history deleted successfully", data: result });
});

export const extractJobKeywords = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { jobDescription } = req.body;

  if (!jobDescription) {
    throw ApiError.badRequest("Job description is required.");
  }

  const keywords = await interviewService.extractJobKeywords(userId, jobDescription);
  res.status(200).json({ success: true, message: "Job keywords extracted successfully", data: keywords });
});

export const detectJobRedFlags = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { jobDescription } = req.body;

  if (!jobDescription) {
    throw ApiError.badRequest("Job description is required.");
  }

  const result = await jobAnalysisService.detectJobRedFlags(userId, jobDescription);
  res.status(200).json({ success: true, message: "Job red flags detected successfully", data: result });
});

export const generateElevatorPitch = asyncHandler(async (req: Request, res: Response) => {
  await withIdParam(req, res, "jobId", "Elevator pitch generated successfully",
    (userId, jobId) => interviewService.generateElevatorPitch(userId, jobId));
});

export const rewriteCoverLetterTone = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { currentCoverLetter, targetTone } = req.body;

  if (!currentCoverLetter || !targetTone) {
    throw ApiError.badRequest("Cover letter and target tone are required.");
  }

  const result = await jobAnalysisService.rewriteCoverLetterTone(userId, currentCoverLetter, targetTone);
  res.status(200).json({ success: true, message: "Cover letter tone adjusted successfully", data: result });
});

export const highlightCoverLetterKeywords = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { coverLetter, jobDescription } = req.body;

  if (!coverLetter || !jobDescription) {
    throw ApiError.badRequest("Cover letter and job description are required.");
  }

  const result = await jobAnalysisService.highlightCoverLetterKeywords(userId, coverLetter, jobDescription);
  res.status(200).json({ success: true, message: "Cover letter keywords highlighted successfully", data: result });
});

export const generateResignationLetter = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await jobAnalysisService.generateResignationLetter(userId, req.body);
  res.status(200).json({ success: true, message: "Resignation letter generated successfully", data: result });
});

export const adviseAnswerLength = asyncHandler(async (req: Request, res: Response) => {
  await withIdParam(req, res, "sessionId", "Answer length advice generated",
    (userId, sessionId) => interviewService.adviseAnswerLength(userId, sessionId));
});

export const generateSalaryNegotiationPlan = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { currentSalary, offeredSalary } = req.body ?? {};

  if (typeof currentSalary !== "number" || !Number.isFinite(currentSalary) ||
      typeof offeredSalary !== "number" || !Number.isFinite(offeredSalary)) {
    throw ApiError.badRequest("currentSalary and offeredSalary must be finite numbers");
  }

  const result = await careerInsightsService.generateSalaryNegotiationPlan(userId, currentSalary, offeredSalary);
  res.status(200).json({ success: true, message: "Salary negotiation plan generated", data: result });
});

export const predictWorkStyleFit = asyncHandler(async (req: Request, res: Response) => {
  await withIdParam(req, res, "resumeId", "Work-style fit predicted", async (userId, resumeId) => {
    const { companyValuesText } = req.body ?? {};
    return matchingService.predictWorkStyleFit(userId, resumeId, companyValuesText);
  });
});

export const rewriteWeakVerbs = asyncHandler(async (req: Request, res: Response) => {
  await withIdParam(req, res, "resumeId", "Weak verb report generated",
    (userId, resumeId) => resumeAnalysisService.rewriteWeakVerbs(userId, resumeId));
});

export const scoreRemoteFriendliness = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { jobDescription } = req.body;

  if (!jobDescription) {
    throw ApiError.badRequest("Job description is required.");
  }

  const result = await jobAnalysisService.scoreRemoteFriendliness(userId, jobDescription);
  res.status(200).json({ success: true, message: "Remote friendliness scored", data: result });
});

export const getDifficultyCurve = asyncHandler(async (req: Request, res: Response) => {
  await withIdParam(req, res, "sessionId", "Difficulty curve generated",
    (userId, sessionId) => interviewService.getDifficultyCurve(userId, sessionId));
});

export const estimateSeniority = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { jobDescription } = req.body;

  if (!jobDescription) {
    throw ApiError.badRequest("Job description is required.");
  }

  const result = await jobAnalysisService.estimateSeniority(userId, jobDescription);
  res.status(200).json({ success: true, message: "Seniority estimated", data: result });
});

export const getPrepTimeBudget = asyncHandler(async (req: Request, res: Response) => {
  await withIdParam(req, res, "sessionId", "Prep time budget allocated", async (userId, sessionId) => {
    const totalMinutes = parsePositiveIntOrThrow(req.query.minutes, 60, "minutes must be a positive integer");
    return interviewService.getPrepTimeBudget(userId, sessionId, totalMinutes);
  });
});

export const getInterviewPerformanceSummary = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await interviewService.getInterviewPerformanceSummary(userId);
  res.status(200).json({ success: true, message: "Interview performance summary fetched successfully", data: result });
});

export const getJobAnalysisSummary = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await jobAnalysisService.getJobAnalysisSummary(userId);
  res.status(200).json({ success: true, message: "Job analysis summary fetched successfully", data: result });
});
