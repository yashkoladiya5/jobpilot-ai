import { Router } from "express";
import {
  analyzeResume,
  getResumeAnalysis,
  getResumeAnalyses,
  getLatestResumeAnalysis,
  deleteResumeAnalysis,
  getResumeRedFlags,
  getResumeKeywordOptimization,
  getSmartResumeSummary,
  analyzeJob,
  getJobAnalysis,
  getJobAnalyses,
  deleteJobAnalysis,
  matchResumeJob,
  getMatchResult,
  getTopMatches,
  getMatchDetails,
  getRecentMatches,
  generateInterview,
  getInterviewSessions,
  getInterviewSession,
  submitAnswer,
  completeInterview,
  getInterviewResult,
  resetInterviewSession,
  deleteInterviewSession,
  archiveInterviewSession,
  getInterviewTips,
  getInterviewCategoryStats,
  getInterviewReadinessScore,
  generateMockTechnicalAssessment,
  generateMockBehavioralAssessment,
  generateMockSystemDesignAssessment,
  getCareerInsights,
  computeCareerInsights,
  getCareerInsightsHistory,
  deleteCareerInsightsHistory,
  extractJobKeywords,
  detectJobRedFlags,
  generateElevatorPitch,
  adviseAnswerLength,
  generateSalaryNegotiationPlan,
  predictWorkStyleFit,
  rewriteWeakVerbs,
  scoreRemoteFriendliness,
  estimateSeniority,
  getDifficultyCurve,
  getPrepTimeBudget,
  getInterviewPerformanceSummary,
  getJobAnalysisSummary,
  rewriteCoverLetterTone,
  highlightCoverLetterKeywords,
  generateResignationLetter,
} from "../controllers/ai.controller";
import { authenticate } from "../middleware/auth";
import { aiLimiter } from "../middleware/rateLimiter";
import { validate } from "../middleware/validate";
import {
  aiJobIdParamSchema,
  aiListQuerySchema,
  aiMatchIdParamSchema,
  aiResumeIdParamSchema,
  aiSessionIdParamSchema,
  analysisIdParamSchema,
  analyzeJobBodySchema,
  highlightKeywordsSchema,
  jobDescriptionOnlySchema,
  matchResumeJobSchema,
  resignationLetterSchema,
  rewriteToneSchema,
  salaryNegotiationSchema,
  submitAnswerSchema,
  workStyleFitSchema,
} from "../validators/ai.validator";

/**
 * Express router for all AI-driven endpoints.
 * Mounts routes for resume parsing, job matching, and career insights.
 * All routes below require authentication via the router-level middleware.
 */
const router = Router();

// Every AI endpoint requires an authenticated user.
router.use(authenticate);

// Path ids are validated once per parameter name, so a malformed id never
// reaches a controller or Prisma on any of the ~40 AI endpoints below.
// `jobId` tolerates an absent value because /interview/generate/:jobId?
// also accepts the id in the request body for older clients.
router.param("resumeId", validate(aiResumeIdParamSchema));
router.param("sessionId", validate(aiSessionIdParamSchema));
router.param("matchId", validate(aiMatchIdParamSchema));
router.param("analysisId", validate(analysisIdParamSchema));
router.param("jobId", validate(aiJobIdParamSchema));

// Resume analysis endpoints
// Triggers analysis and retrieves past AI evaluations
// NOTE: the static path /resume/analyses/latest must stay registered before
// any /resume/:resumeId/... route that could otherwise capture it.
router.post("/resume/:resumeId/analyze", aiLimiter, analyzeResume);
router.get("/resume/:resumeId/red-flags", getResumeRedFlags);
router.get("/resume/:resumeId/keyword-optimization", getResumeKeywordOptimization);
router.get("/resume/analyses/latest", getLatestResumeAnalysis);
router.get("/resume/:resumeId/analysis", getResumeAnalysis);
router.get("/resume/analyses", validate(aiListQuerySchema), getResumeAnalyses);
router.get("/resume/:resumeId/smart-summary", getSmartResumeSummary);
router.get("/resume/:resumeId/weak-verbs", rewriteWeakVerbs);

// Job analysis
router.post(
  "/job/analyze",
  aiLimiter,
  validate(analyzeJobBodySchema),
  analyzeJob
);
// These endpoints also invoke the model, so they share the AI quota.
router.post(
  "/job/extract-keywords",
  aiLimiter,
  validate(jobDescriptionOnlySchema),
  extractJobKeywords
);
router.post(
  "/job/red-flags",
  aiLimiter,
  validate(jobDescriptionOnlySchema),
  detectJobRedFlags
);
router.post(
  "/job/remote-friendliness",
  aiLimiter,
  validate(jobDescriptionOnlySchema),
  scoreRemoteFriendliness
);
router.post(
  "/job/seniority-estimate",
  aiLimiter,
  validate(jobDescriptionOnlySchema),
  estimateSeniority
);
router.get("/job/analysis/:analysisId", getJobAnalysis);
router.get("/job/analyses", validate(aiListQuerySchema), getJobAnalyses);
router.get("/job/analysis-summary", getJobAnalysisSummary);
router.delete("/job/analysis/:analysisId", deleteJobAnalysis);
router.delete("/resume/analysis/:analysisId", deleteResumeAnalysis);
router.post(
  "/cover-letter/rewrite-tone",
  aiLimiter,
  validate(rewriteToneSchema),
  rewriteCoverLetterTone
);
router.post(
  "/cover-letter/highlight-keywords",
  aiLimiter,
  validate(highlightKeywordsSchema),
  highlightCoverLetterKeywords
);
router.post(
  "/resignation-letter/generate",
  aiLimiter,
  validate(resignationLetterSchema),
  generateResignationLetter
);

// Resume-Job matching
router.post("/match", aiLimiter, validate(matchResumeJobSchema), matchResumeJob);
router.get("/match/resume/:resumeId/top", validate(aiListQuerySchema), getTopMatches);
router.get("/match/recent", validate(aiListQuerySchema), getRecentMatches);
router.get("/match/:matchId", getMatchResult);
router.get("/match/:matchId/details", getMatchDetails);
router.post(
  "/match/resume/:resumeId/work-style-fit",
  aiLimiter,
  validate(workStyleFitSchema),
  predictWorkStyleFit
);

// Feedback endpoints for AI improvements
// Inline stubs: they record nothing yet but must emit the standard envelope.
// The :analysisId param is validated by the router-level param middleware.
router.post("/resume/analyses/:analysisId/feedback", (_req, res) => {
  res.status(200).json({ success: true, message: "Resume analysis feedback recorded successfully", data: null });
});

router.post("/job/analyses/:analysisId/feedback", (_req, res) => {
  res.status(200).json({ success: true, message: "Job analysis feedback recorded successfully", data: null });
});

// Interview prep
// The job id may arrive either as a path segment (mobile client) or in the
// request body (older clients); the controller accepts both.
router.post("/interview/generate/:jobId?", aiLimiter, generateInterview);
router.get("/interview/sessions", validate(aiListQuerySchema), getInterviewSessions);
router.get("/interview/session/:sessionId", getInterviewSession);
router.post(
  "/interview/session/:sessionId/answer",
  validate(submitAnswerSchema),
  submitAnswer
);
// Compatibility alias used by clients that submit answers without a session
// id in the path; the handler resolves the question's session from questionId.
router.post(
  "/interview/answer",
  validate(submitAnswerSchema),
  submitAnswer
);
router.post("/interview/session/:sessionId/complete", completeInterview);
router.post("/interview/session/:sessionId/reset", resetInterviewSession);
router.get("/interview/session/:sessionId/result", getInterviewResult);
router.delete("/interview/session/:sessionId", deleteInterviewSession);
router.patch("/interview/session/:sessionId/archive", archiveInterviewSession);
router.get("/interview/tips", getInterviewTips);
router.get("/interview/stats/category", getInterviewCategoryStats);
router.get("/interview/readiness-score", getInterviewReadinessScore);
router.post(
  "/interview/job/:jobId/technical-assessment",
  aiLimiter,
  generateMockTechnicalAssessment
);
router.post(
  "/interview/job/:jobId/behavioral-assessment",
  aiLimiter,
  generateMockBehavioralAssessment
);
router.post(
  "/interview/job/:jobId/system-design-assessment",
  aiLimiter,
  generateMockSystemDesignAssessment
);
router.post(
  "/interview/job/:jobId/elevator-pitch",
  aiLimiter,
  generateElevatorPitch
);
router.get("/interview/session/:sessionId/answer-length", adviseAnswerLength);
router.get("/interview/session/:sessionId/difficulty-curve", getDifficultyCurve);
router.get("/interview/session/:sessionId/prep-budget", getPrepTimeBudget);
router.get("/interview/performance-summary", getInterviewPerformanceSummary);

// Career insights
router.get("/career/insights", getCareerInsights);
router.post("/career/insights/compute", aiLimiter, computeCareerInsights);
router.get("/career/insights/history", validate(aiListQuerySchema), getCareerInsightsHistory);
router.delete("/career/insights/history", deleteCareerInsightsHistory);
router.post(
  "/career/negotiation-plan",
  aiLimiter,
  validate(salaryNegotiationSchema),
  generateSalaryNegotiationPlan
);

export default router;
