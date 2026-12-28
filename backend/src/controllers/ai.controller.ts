import { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { logger } from "../utils/logger";
import { getUserId } from "../middleware/auth";
import { parsePositiveIntOrThrow } from "../utils/numbers";
import { ApiError } from "../utils/ApiError";
import { created, ok } from "../utils/response";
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
  // Accept the id from the path first, then from the JSON body so callers
  // using POST /interview/generate with `{ jobId }` work alongside the
  // path-parameter route variant.
  const bodyValue = req.body?.[param];
  const raw = req.params[param] ?? (typeof bodyValue === "string" ? bodyValue : undefined);
  const value = typeof raw === "string" ? raw.trim() : "";
  if (!value) {
    throw ApiError.badRequest(`${ID_PARAM_LABELS[param]} is required.`);
  }
  if (value.length > 64) {
    throw ApiError.badRequest(`${ID_PARAM_LABELS[param]} is invalid.`);
  }
  return value;
}

/**
 * Reads and bounds a job description from the body for handlers that are also
 * callable without the route-level schema (defense in depth).
 */
function requireJobDescription(req: Request): string {
  const { jobDescription } = req.body ?? {};
  if (typeof jobDescription !== "string" || jobDescription.trim().length === 0) {
    throw ApiError.badRequest("Job description is required.");
  }
  const clean = jobDescription.trim();
  if (clean.length > 20000) {
    throw ApiError.badRequest("Job description is too long.");
  }
  return clean;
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
  ok(res, message, result);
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
  ok(res, "Resume analyses fetched successfully", analyses);
});

export const getLatestResumeAnalysis = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  logger.info(`[AI Controller] Fetching latest resume analysis for user ${userId}`);
  const analysis = await resumeAnalysisService.getLatestResumeAnalysis(userId);
  ok(res, "Latest resume analysis fetched successfully", analysis);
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
  const cleanDescription = requireJobDescription(req);
  const rawJobId = req.body?.jobId;
  const jobId =
    typeof rawJobId === "string" && rawJobId.trim().length > 0
      ? rawJobId.trim().slice(0, 64)
      : undefined;

  const analysis = await jobAnalysisService.analyzeJobDescription(
    userId,
    cleanDescription,
    jobId
  );
  ok(res, "Job analysis completed", analysis);
});

export const getJobAnalysis = asyncHandler(async (req: Request, res: Response) => {
  await withIdParam(req, res, "analysisId", "Job analysis fetched successfully",
    (userId, analysisId) => jobAnalysisService.getAnalysisById(analysisId, userId));
});

export const getJobAnalyses = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const analyses = await jobAnalysisService.getUserAnalyses(userId);
  ok(res, "Job analyses fetched successfully", analyses);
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
  const { resumeId } = req.body ?? {};
  const cleanResumeId = typeof resumeId === "string" ? resumeId.trim() : "";
  if (!cleanResumeId || cleanResumeId.length > 64) {
    throw ApiError.badRequest("A valid resumeId is required");
  }
  const cleanDescription = requireJobDescription(req);
  const result = await matchingService.matchResumeAndJob(
    userId,
    cleanResumeId,
    cleanDescription
  );
  ok(res, "Match analysis completed", result);
});

export const getMatchResult = asyncHandler(async (req: Request, res: Response) => {
  await withIdParam(req, res, "matchId", "Match result fetched",
    (userId, matchId) => matchingService.getMatchResult(matchId, userId));
});

export const getTopMatches = asyncHandler(async (req: Request, res: Response) => {
  await withIdParam(req, res, "resumeId", "Top matches fetched successfully", async (userId, resumeId) => {
    // Cap the page size so a single request cannot ask the service to
    // serialize an unbounded number of matches.
    const parsedLimit = Math.min(
      parsePositiveIntOrThrow(req.query.limit, 5, "limit must be a positive integer"),
      50
    );
    return matchingService.getTopMatchesForResume(resumeId, userId, parsedLimit);
  });
});

export const getMatchDetails = asyncHandler(async (req: Request, res: Response) => {
  await withIdParam(req, res, "matchId", "Match detailed breakdown fetched successfully",
    (userId, matchId) => matchingService.getMatchDetails(matchId, userId));
});

export const getRecentMatches = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  // Cap the page size like getTopMatches so a single request cannot ask the
  // service to serialize an unbounded number of matches.
  const parsedLimit = Math.min(
    parsePositiveIntOrThrow(req.query.limit, 5, "limit must be a positive integer"),
    50
  );
  const matches = await matchingService.getRecentMatches(userId, parsedLimit);
  ok(res, "Recent matches fetched successfully", matches);
});

// Interview Prep

export const generateInterview = asyncHandler(async (req: Request, res: Response) => {
  await withIdParam(req, res, "jobId", "Interview questions generated",
    (userId, jobId) => interviewService.generateQuestions(userId, jobId));
});

export const getInterviewSessions = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await interviewService.getSessions(userId);
  ok(res, "Interview sessions fetched", result);
});

export const getInterviewSession = asyncHandler(async (req: Request, res: Response) => {
  await withIdParam(req, res, "sessionId", "Interview session fetched",
    (userId, sessionId) => interviewService.getSession(sessionId, userId));
});

export const submitAnswer = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { questionId, answer } = req.body ?? {};
  const cleanQuestionId =
    typeof questionId === "string" ? questionId.trim() : "";
  const cleanAnswer = typeof answer === "string" ? answer.trim() : "";
  if (!cleanQuestionId || cleanQuestionId.length > 64) {
    throw ApiError.badRequest("A valid questionId is required");
  }
  if (!cleanAnswer) {
    throw ApiError.badRequest("An answer is required");
  }
  if (cleanAnswer.length > 10000) {
    throw ApiError.badRequest("Answer is too long");
  }
  const result = await interviewService.submitAnswer(
    cleanQuestionId,
    cleanAnswer,
    userId
  );
  ok(res, "Answer submitted", result);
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
  ok(res, "Interview tips generated successfully", tips);
});

export const getInterviewCategoryStats = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const stats = await interviewService.getInterviewCategoryStats(userId);
  ok(res, "Interview category stats generated successfully", stats);
});

export const getInterviewReadinessScore = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const score = await interviewService.getInterviewReadinessScore(userId);
  ok(res, "Interview readiness score generated successfully", score);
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
    ok(res, "Career insights computed", result);
    return;
  }
  ok(res, "Career insights fetched", insights);
});

export const computeCareerInsights = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  // Force a re-computation of insights rather than using cached
  logger.info(`[AI Controller] Forcing compute career insights for user ${userId}`);
  const result = await careerInsightsService.computeInsights(userId, { forceRefresh: true });
  ok(res, "Career insights forcefully re-computed", result);
});

export const getCareerInsightsHistory = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await careerInsightsService.getInsightsHistory(userId);
  ok(res, "Career insights history fetched", result);
});

export const deleteCareerInsightsHistory = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  logger.info(`[AI Controller] Deleting career insights history for user ${userId}`);
  const result = await careerInsightsService.deleteInsightsHistory(userId);
  ok(res, "Career insights history deleted successfully", result);
});

export const extractJobKeywords = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const jobDescription = requireJobDescription(req);

  const keywords = await interviewService.extractJobKeywords(userId, jobDescription);
  ok(res, "Job keywords extracted successfully", keywords);
});

export const detectJobRedFlags = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const jobDescription = requireJobDescription(req);

  const result = await jobAnalysisService.detectJobRedFlags(userId, jobDescription);
  ok(res, "Job red flags detected successfully", result);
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
  ok(res, "Cover letter tone adjusted successfully", result);
});

export const highlightCoverLetterKeywords = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { coverLetter, jobDescription } = req.body;

  if (!coverLetter || !jobDescription) {
    throw ApiError.badRequest("Cover letter and job description are required.");
  }

  const result = await jobAnalysisService.highlightCoverLetterKeywords(userId, coverLetter, jobDescription);
  ok(res, "Cover letter keywords highlighted successfully", result);
});

export const generateResignationLetter = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await jobAnalysisService.generateResignationLetter(userId, req.body);
  ok(res, "Resignation letter generated successfully", result);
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
  ok(res, "Salary negotiation plan generated", result);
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
  const jobDescription = requireJobDescription(req);

  const result = await jobAnalysisService.scoreRemoteFriendliness(userId, jobDescription);
  ok(res, "Remote friendliness scored", result);
});

export const getDifficultyCurve = asyncHandler(async (req: Request, res: Response) => {
  await withIdParam(req, res, "sessionId", "Difficulty curve generated",
    (userId, sessionId) => interviewService.getDifficultyCurve(userId, sessionId));
});

export const estimateSeniority = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const jobDescription = requireJobDescription(req);

  const result = await jobAnalysisService.estimateSeniority(userId, jobDescription);
  ok(res, "Seniority estimated", result);
});

export const getPrepTimeBudget = asyncHandler(async (req: Request, res: Response) => {
  await withIdParam(req, res, "sessionId", "Prep time budget allocated", async (userId, sessionId) => {
    // Cap the budget window: minutes only allocate study time per question,
    // and an unbounded value has no meaning for a prep session.
    const totalMinutes = Math.min(
      parsePositiveIntOrThrow(req.query.minutes, 60, "minutes must be a positive integer"),
      480
    );
    return interviewService.getPrepTimeBudget(userId, sessionId, totalMinutes);
  });
});

export const getInterviewPerformanceSummary = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await interviewService.getInterviewPerformanceSummary(userId);
  ok(res, "Interview performance summary fetched successfully", result);
});

export const getJobAnalysisSummary = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await jobAnalysisService.getJobAnalysisSummary(userId);
  ok(res, "Job analysis summary fetched successfully", result);
});
