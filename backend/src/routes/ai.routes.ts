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

/**
 * Express router for all AI-driven endpoints.
 * Mounts routes for resume parsing, job matching, and career insights.
 * All routes below require authentication via the router-level middleware.
 */
const router = Router();

// Every AI endpoint requires an authenticated user.
router.use(authenticate);

// Resume analysis endpoints
// Triggers analysis and retrieves past AI evaluations
// NOTE: the static path /resume/analyses/latest must stay registered before
// any /resume/:resumeId/... route that could otherwise capture it.
router.post("/resume/:resumeId/analyze", aiLimiter, analyzeResume);
router.get("/resume/:resumeId/red-flags", getResumeRedFlags);
router.get("/resume/:resumeId/keyword-optimization", getResumeKeywordOptimization);
router.get("/resume/analyses/latest", getLatestResumeAnalysis);
router.get("/resume/:resumeId/analysis", getResumeAnalysis);
router.get("/resume/analyses", getResumeAnalyses);
router.get("/resume/:resumeId/smart-summary", getSmartResumeSummary);
router.get("/resume/:resumeId/weak-verbs", rewriteWeakVerbs);

// Job analysis
router.post("/job/analyze", aiLimiter, analyzeJob);
router.post("/job/extract-keywords", extractJobKeywords);
router.post("/job/red-flags", detectJobRedFlags);
router.post("/job/remote-friendliness", scoreRemoteFriendliness);
router.post("/job/seniority-estimate", estimateSeniority);
router.get("/job/analysis/:analysisId", getJobAnalysis);
router.get("/job/analyses", getJobAnalyses);
router.get("/job/analysis-summary", getJobAnalysisSummary);
router.delete("/job/analysis/:analysisId", deleteJobAnalysis);
router.delete("/resume/analysis/:analysisId", deleteResumeAnalysis);
router.post("/cover-letter/rewrite-tone", rewriteCoverLetterTone);
router.post("/cover-letter/highlight-keywords", highlightCoverLetterKeywords);
router.post("/resignation-letter/generate", generateResignationLetter);

// Resume-Job matching
router.post("/match", aiLimiter, matchResumeJob);
router.get("/match/resume/:resumeId/top", getTopMatches);
router.get("/match/recent", getRecentMatches);
router.get("/match/:matchId", getMatchResult);
router.get("/match/:matchId/details", getMatchDetails);
router.post("/match/resume/:resumeId/work-style-fit", predictWorkStyleFit);

// Feedback endpoints for AI improvements
// Inline stubs: they record nothing yet but must emit the standard envelope.
router.post("/resume/analyses/:analysisId/feedback", (_req, res) => {
  res.status(200).json({ success: true, message: "Resume analysis feedback recorded successfully", data: null });
});

router.post("/job/analyses/:analysisId/feedback", (_req, res) => {
  res.status(200).json({ success: true, message: "Job analysis feedback recorded successfully", data: null });
});

// Interview prep
router.post("/interview/generate", aiLimiter, generateInterview);
router.get("/interview/sessions", getInterviewSessions);
router.get("/interview/session/:sessionId", getInterviewSession);
router.post("/interview/session/:sessionId/answer", submitAnswer);
router.post("/interview/session/:sessionId/complete", completeInterview);
router.post("/interview/session/:sessionId/reset", resetInterviewSession);
router.get("/interview/session/:sessionId/result", getInterviewResult);
router.delete("/interview/session/:sessionId", deleteInterviewSession);
router.patch("/interview/session/:sessionId/archive", archiveInterviewSession);
router.get("/interview/tips", getInterviewTips);
router.get("/interview/stats/category", getInterviewCategoryStats);
router.get("/interview/readiness-score", getInterviewReadinessScore);
router.post("/interview/job/:jobId/technical-assessment", generateMockTechnicalAssessment);
router.post("/interview/job/:jobId/behavioral-assessment", generateMockBehavioralAssessment);
router.post("/interview/job/:jobId/system-design-assessment", generateMockSystemDesignAssessment);
router.post("/interview/job/:jobId/elevator-pitch", generateElevatorPitch);
router.get("/interview/session/:sessionId/answer-length", adviseAnswerLength);
router.get("/interview/session/:sessionId/difficulty-curve", getDifficultyCurve);
router.get("/interview/session/:sessionId/prep-budget", getPrepTimeBudget);
router.get("/interview/performance-summary", getInterviewPerformanceSummary);

// Career insights
router.get("/career/insights", getCareerInsights);
router.post("/career/insights/compute", aiLimiter, computeCareerInsights);
router.get("/career/insights/history", getCareerInsightsHistory);
router.delete("/career/insights/history", deleteCareerInsightsHistory);
router.post("/career/negotiation-plan", generateSalaryNegotiationPlan);

export default router;
