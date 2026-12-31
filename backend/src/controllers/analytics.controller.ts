import { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { getUserId } from "../middleware/auth";
import { ApiError } from "../utils/ApiError";
import { parsePositiveInt, parsePositiveIntOrThrow } from "../utils/numbers";
import { parseIsoDate } from "../utils/dates";
import { ok } from "../utils/response";
import { AnalyticsService } from "../services/analytics.service";

/**
 * Controller for Analytics Operations.
 * Exposes methods to retrieve pipeline metrics and historical timelines.
 * Every handler resolves with a 200 success envelope; failures are thrown
 * as ApiError and formatted by the global error handler.
 */
const analyticsService = new AnalyticsService();

export const getPipelineAnalytics = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await analyticsService.getPipelineAnalytics(userId);
  ok(res, "Pipeline analytics fetched successfully", result);
});

export const getTimelineData = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await analyticsService.getTimelineData(userId);
  ok(res, "Timeline data fetched successfully", result);
});

export const getSkillMatchAnalytics = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await analyticsService.getSkillMatchAnalytics(userId);
  ok(res, "Skill match analytics fetched successfully", result);
});

export const getRejectionAnalytics = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await analyticsService.getRejectionAnalytics(userId);
  ok(res, "Rejection analytics fetched successfully", result);
});

export const getOfferAnalytics = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await analyticsService.getOfferAnalytics(userId);
  ok(res, "Offer analytics fetched successfully", result);
});

export const getInterviewAnalytics = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await analyticsService.getInterviewAnalytics(userId);
  ok(res, "Interview analytics fetched successfully", result);
});

export const getWeeklyActivitySummary = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await analyticsService.getWeeklyActivitySummary(userId);
  ok(res, "Weekly activity summary fetched successfully", result);
});

export const getResumeAnalytics = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await analyticsService.getResumeAnalytics(userId);
  ok(res, "Resume analytics aggregated successfully", result);
});

export const getInterviewTrends = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await analyticsService.getInterviewTrends(userId);
  ok(res, "Interview trends aggregated successfully", result);
});

export const getJobSourceAnalytics = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await analyticsService.getJobSourceAnalytics(userId);
  ok(res, "Job source analytics aggregated successfully", result);
});

export const getSkillsGapAnalytics = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await analyticsService.getSkillsGapAnalytics(userId);
  ok(res, "Skills gap analytics generated successfully", result);
});

export const getOfferNegotiationInsights = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await analyticsService.getOfferNegotiationInsights(userId);
  ok(res, "Offer negotiation insights generated successfully", result);
});

export const getCareerGrowthPotential = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await analyticsService.getCareerGrowthPotential(userId);
  ok(res, "Career growth potential calculated successfully", result);
});

export const getPeerComparisonAnalytics = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await analyticsService.getPeerComparisonAnalytics(userId);
  ok(res, "Peer comparison analytics generated successfully", result);
});

export const getOfferPredictor = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await analyticsService.getOfferPredictor(userId);
  ok(res, "Offer predictor generated successfully", result);
});

export const getNetworkingROI = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await analyticsService.getNetworkingROI(userId);
  ok(res, "Networking ROI calculated successfully", result);
});

export const getJobSearchEffectiveness = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await analyticsService.getJobSearchEffectiveness(userId);
  ok(res, "Job search effectiveness calculated successfully", result);
});

export const getApplicationGhostingPredictor = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await analyticsService.getApplicationGhostingPredictor(userId);
  ok(res, "Application ghosting prediction calculated successfully", result);
});

export const trackLoginDuration = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { durationSeconds } = req.body;

  if (typeof durationSeconds !== "number" || !Number.isFinite(durationSeconds) || durationSeconds < 0) {
    throw ApiError.badRequest("durationSeconds must be provided as a non-negative number.");
  }

  const result = await analyticsService.trackLoginDuration(userId, durationSeconds);
  ok(res, "Login duration tracked successfully", result);
});

export const getCustomDateRangeStats = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { startDate, endDate } = req.query;

  if (!startDate || !endDate) {
    throw ApiError.badRequest("startDate and endDate queries are required.");
  }

  // Use the same UTC-normalizing parser as the route validator: offset-less
  // timestamps must not be reinterpreted in the server's local timezone.
  const start = parseIsoDate(startDate);
  const end = parseIsoDate(endDate);

  if (!start || !end) {
    throw ApiError.badRequest("startDate and endDate must be valid dates.");
  }

  if (start > end) {
    throw ApiError.badRequest("startDate must be earlier than or equal to endDate.");
  }

  const result = await analyticsService.getCustomDateRangeStats(userId, start, end);
  ok(res, "Custom date range stats fetched successfully", result);
});

export const exportAnalyticsReport = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const report = await analyticsService.exportAnalyticsReport(userId);
  ok(res, "Analytics report exported successfully", report);
});

export const getSkillDemandForecast = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const forecast = await analyticsService.getSkillDemandForecast(userId);
  ok(res, "Skill demand forecast generated successfully", forecast);
});

export const getApplicationConversionFunnel = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const funnelData = await analyticsService.getApplicationConversionFunnel(userId);
  ok(res, "Application conversion funnel generated successfully", funnelData);
});

export const getInterviewSuccessRate = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await analyticsService.getInterviewSuccessRate(userId);
  ok(res, "Interview success rate calculated", result);
});

export const getJobSearchDuration = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await analyticsService.getJobSearchDuration(userId);
  ok(res, "Job search duration calculated", result);
});

export const getOfferNegotiationLeverage = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await analyticsService.getOfferNegotiationLeverage(userId);
  ok(res, "Negotiation leverage calculated", result);
});

export const getApplicationChannelEffectiveness = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await analyticsService.getApplicationChannelEffectiveness(userId);
  ok(res, "Application channel effectiveness calculated", result);
});

export const getProfileVisibilityScore = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await analyticsService.getProfileVisibilityScore(userId);
  ok(res, "Profile visibility score calculated", result);
});

export const getProfileViewsHistory = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await analyticsService.getProfileViewsHistory(userId);
  ok(res, "Profile views history fetched successfully", result);
});

export const getUserRetentionStats = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await analyticsService.getUserRetentionStats(userId);
  ok(res, "User retention stats fetched successfully", result);
});

export const getTimeToHirePredictor = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await analyticsService.getTimeToHirePredictor(userId);
  ok(res, "Time to hire predictor calculated successfully", result);
});

export const predictOfferProbability = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await analyticsService.predictOfferProbability(userId);
  ok(res, "Offer probability calculated successfully", result);
});

export const getApplicationFrequencyHeatmap = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await analyticsService.getApplicationFrequencyHeatmap(userId);
  ok(res, "Application frequency heatmap data generated successfully", result);
});

export const getApplicationTimelineReport = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await analyticsService.getApplicationTimelineReport(userId);
  ok(res, "Application timeline report generated successfully", result);
});

export const getWeeklyProductivityScore = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await analyticsService.getWeeklyProductivityScore(userId);
  ok(res, "Weekly productivity score generated successfully", result);
});

export const getApplicationVelocityTrend = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await analyticsService.getApplicationVelocityTrend(userId);
  ok(res, "Application velocity trend generated successfully", result);
});

export const getInterviewSuccessRateTrend = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await analyticsService.getInterviewSuccessRateTrend(userId);
  ok(res, "Interview success rate trend generated successfully", result);
});

export const getKeywordMatchTrend = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await analyticsService.getKeywordMatchTrend(userId);
  ok(res, "Keyword match trend generated successfully", result);
});

export const getApplicationChannelROI = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await analyticsService.getApplicationChannelROI(userId);
  ok(res, "Application channel ROI generated successfully", result);
});

export const getApplicationStrategy = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await analyticsService.getApplicationStrategy(userId);
  ok(res, "Application strategy generated successfully", result);
});

export const getApplicationTrendDirection = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await analyticsService.getApplicationTrendDirection(userId);
  ok(res, "Application trend direction generated successfully", result);
});

export const getApplicationVelocityStatus = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await analyticsService.getApplicationVelocityStatus(userId);
  ok(res, "Application velocity status generated successfully", result);
});

export const getApplicationTimeOfDayStats = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await analyticsService.getApplicationTimeOfDayStats(userId);
  ok(res, "Time of day stats generated successfully", result);
});

export const getApplicationStreakReport = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await analyticsService.getApplicationStreakReport(userId);
  ok(res, "Application streak report generated successfully", result);
});

export const getStageVelocityBreakdown = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await analyticsService.getStageVelocityBreakdown(userId);
  ok(res, "Stage velocity breakdown generated successfully", result);
});

export const getResponseTimeBenchmark = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await analyticsService.getResponseTimeBenchmark(userId);
  ok(res, "Response time benchmark generated successfully", result);
});

export const getMonthlyFunnelTrend = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  // Keep direct controller calls bounded even when the route schema is
  // bypassed (defense in depth).
  const months = Math.min(
    parsePositiveIntOrThrow(req.query.months, 3, "months must be a positive integer"),
    24
  );

  const result = await analyticsService.getMonthlyFunnelTrend(userId, months);
  ok(res, "Monthly funnel trend generated successfully", result);
});

export const getPipelineMixShift = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await analyticsService.getPipelineMixShift(userId);
  ok(res, "Pipeline mix shift computed successfully", result);
});

export const getApplicationHealthScorecard = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await analyticsService.getApplicationHealthScorecard(userId);
  ok(res, "Application health scorecard evaluated successfully", result);
});

export const getApplicationDayOfWeekHeatmap = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await analyticsService.getApplicationActivityHeatmap(userId);
  ok(res, "Application day-of-week heatmap computed successfully", result);
});

export const getFollowUpDueReport = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  // Coerce query-string values too so direct controller calls (without the
  // route validator) keep the caller's requested window instead of silently
  // falling back to the default.
  const parsedDays = parsePositiveInt(req.query.days, undefined);
  const staleAfterDays =
    typeof parsedDays === "number" && Number.isFinite(parsedDays) && parsedDays >= 1
      ? parsedDays
      : undefined;
  const result = await analyticsService.getFollowUpDueReport(userId, staleAfterDays);
  ok(res, "Follow-up due report generated successfully", result);
});
