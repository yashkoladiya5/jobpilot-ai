import { Router } from "express";
import { authenticate } from "../middleware/auth";
import { apiLimiter } from "../middleware/rateLimiter";
import { validate } from "../middleware/validate";
import { customRangeQuerySchema, followUpDueQuerySchema, loginDurationSchema, monthlyFunnelQuerySchema } from "../validators/analytics.validator";
import {
  getPipelineAnalytics,
  getTimelineData,
  getSkillMatchAnalytics,
  getRejectionAnalytics,
  getOfferAnalytics,
  getInterviewAnalytics,
  getWeeklyActivitySummary,
  getResumeAnalytics,
  getInterviewTrends,
  getJobSourceAnalytics,
  getSkillsGapAnalytics,
  getOfferNegotiationInsights,
  getCareerGrowthPotential,
  getPeerComparisonAnalytics,
  getOfferPredictor,
  getNetworkingROI,
  getJobSearchEffectiveness,
  getApplicationGhostingPredictor,
  trackLoginDuration,
  getCustomDateRangeStats,
  exportAnalyticsReport as getExportAnalyticsReport,
  getSkillDemandForecast,
  getApplicationConversionFunnel,
  getInterviewSuccessRate,
  getJobSearchDuration,
  getOfferNegotiationLeverage,
  getApplicationChannelEffectiveness,
  getProfileVisibilityScore,
  getProfileViewsHistory,
  getUserRetentionStats,
  getTimeToHirePredictor,
  predictOfferProbability,
  getApplicationFrequencyHeatmap,
  getApplicationTimelineReport,
  getWeeklyProductivityScore,
  getApplicationVelocityTrend,
  getInterviewSuccessRateTrend,
  getKeywordMatchTrend,
  getApplicationChannelROI,
  getApplicationStrategy,
  getApplicationTrendDirection,
  getApplicationVelocityStatus,
  getApplicationTimeOfDayStats,
  getApplicationStreakReport,
  getStageVelocityBreakdown,
  getResponseTimeBenchmark,
  getMonthlyFunnelTrend,
  getPipelineMixShift,
  getApplicationHealthScorecard,
  getApplicationDayOfWeekHeatmap,
  getFollowUpDueReport,
} from "../controllers/analytics.controller";

/**
 * Express router for analytics and reporting endpoints.
 * Handles fetching pipeline metrics and timeline data for the user.
 * All routes require authentication via the router-level middleware.
 */
const router = Router();

router.use(authenticate);
// Analytics reads are cached by clients but still rate-limited per user.
router.use(apiLimiter);

// -----------------------------------------------------------------------
// Core pipeline, timeline & activity metrics
// -----------------------------------------------------------------------
router.get("/pipeline", getPipelineAnalytics);
router.get("/timeline", getTimelineData);
router.get("/resume", getResumeAnalytics);
router.get("/weekly-summary", getWeeklyActivitySummary);
router.get("/custom-range", validate(customRangeQuerySchema), getCustomDateRangeStats);
router.post("/login-duration", validate(loginDurationSchema), trackLoginDuration);
router.get("/export", getExportAnalyticsReport);
router.get("/retention", getUserRetentionStats);
router.get("/productivity-score", getWeeklyProductivityScore);
router.get("/health-scorecard", getApplicationHealthScorecard);

// -----------------------------------------------------------------------
// Offers, interviews & negotiation
// -----------------------------------------------------------------------
router.get("/offers", getOfferAnalytics);
router.get("/offers/negotiation-insights", getOfferNegotiationInsights);
router.get("/offers/leverage", getOfferNegotiationLeverage);
router.get("/offers/predictor", getOfferPredictor);
router.get("/predict-offer", predictOfferProbability);
router.get("/time-to-hire", getTimeToHirePredictor);
router.get("/interviews", getInterviewAnalytics);
router.get("/interview-trends", getInterviewTrends);
router.get("/interview-success-rate", getInterviewSuccessRate);
router.get("/interview-success-trend", getInterviewSuccessRateTrend);

// -----------------------------------------------------------------------
// Skills & career growth
// -----------------------------------------------------------------------
router.get("/skills-match", getSkillMatchAnalytics);
router.get("/skills-gap", getSkillsGapAnalytics);
router.get("/skills-forecast", getSkillDemandForecast);
router.get("/career-growth", getCareerGrowthPotential);
router.get("/peer-comparison", getPeerComparisonAnalytics);
router.get("/keyword-match-trend", getKeywordMatchTrend);

// -----------------------------------------------------------------------
// Applications: velocity, funnel & trends
// -----------------------------------------------------------------------
router.get("/rejections", getRejectionAnalytics);
router.get("/conversion-funnel", getApplicationConversionFunnel);
router.get("/monthly-funnel-trend", validate(monthlyFunnelQuerySchema), getMonthlyFunnelTrend);
router.get("/pipeline-mix-shift", getPipelineMixShift);
router.get("/stage-velocity", getStageVelocityBreakdown);
router.get("/velocity-trend", getApplicationVelocityTrend);
router.get("/velocity-status", getApplicationVelocityStatus);
router.get("/trend-direction", getApplicationTrendDirection);
router.get("/application-timeline", getApplicationTimelineReport);
router.get("/streak-report", getApplicationStreakReport);
router.get("/response-time-benchmark", getResponseTimeBenchmark);
router.get("/strategy", getApplicationStrategy);
router.get(
  "/follow-up-due",
  validate(followUpDueQuerySchema),
  getFollowUpDueReport,
);

// -----------------------------------------------------------------------
// Channels, sources & effectiveness
// -----------------------------------------------------------------------
router.get("/job-sources", getJobSourceAnalytics);
router.get("/channel-effectiveness", getApplicationChannelEffectiveness);
router.get("/channel-roi", getApplicationChannelROI);
router.get("/effectiveness", getJobSearchEffectiveness);
router.get("/search-duration", getJobSearchDuration);
router.get("/time-of-day-stats", getApplicationTimeOfDayStats);
router.get("/day-of-week-heatmap", getApplicationDayOfWeekHeatmap);
router.get("/application-heatmap", getApplicationFrequencyHeatmap);

// -----------------------------------------------------------------------
// Profile visibility & prediction models
// -----------------------------------------------------------------------
router.get("/visibility-score", getProfileVisibilityScore);
router.get("/profile-views", getProfileViewsHistory);
router.get("/ghosting-predictor", getApplicationGhostingPredictor);
router.get("/networking-roi", getNetworkingROI);

export default router;
