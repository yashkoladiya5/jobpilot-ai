import { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { getUserId } from "../middleware/auth";
import { parsePositiveIntOrThrow } from "../utils/numbers";
import { ApiError } from "../utils/ApiError";
import { DashboardService } from "../services/dashboard.service";

/**
 * Controller for Dashboard operations.
 * Fetches user statistics and recent activity for the home view.
 */
const dashboardService = new DashboardService();

/** Uniform success envelope: 200 for successful operations. */
const ok = (res: Response, message: string, data: unknown): void => {
  res.status(200).json({ success: true, message, data });
};

/** Uniform success envelope: 201 for successful operations. */
const created = (res: Response, message: string, data: unknown): void => {
  res.status(201).json({ success: true, message, data });
};


/**
 * Retrieves dashboard statistics for the currently authenticated user.
 * Provides high-level aggregations of user activities.
 */
export const getStats = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);

  const data = await dashboardService.getStats(userId);
  
  res.status(200).json({ 
    success: true, 
    message: "Dashboard statistics successfully fetched and aggregated", 
    data: data,
    meta: {
      timestamp: new Date().toISOString(),
      source: "dashboard_service"
    }
  });
});

export const getRecentActivityLogs = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { limit } = req.query;

  const parsedLimit = parsePositiveIntOrThrow(
    limit,
    10,
    "limit must be a positive integer."
  );
  // Bound the page size even for callers bypassing the route schema.
  const safeLimit = Math.min(parsedLimit, 100);

  const activityLogs = await dashboardService.getRecentActivityLogs(userId, safeLimit);
  
  ok(res, "Recent activity logs fetched successfully", activityLogs);
});

export const getActionItems = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);

  const actionItems = await dashboardService.getActionItems(userId);
  
  ok(res, "Action items fetched successfully", actionItems);
});

export const getDashboardSummary = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);

  const summary = await dashboardService.getDashboardSummary(userId);
  
  ok(res, "Dashboard summary fetched successfully", summary);
});

export const getDashboardAlerts = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);

  const alerts = await dashboardService.getDashboardAlerts(userId);
  
  ok(res, "Dashboard alerts fetched successfully", alerts);
});

export const getUpcomingEvents = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);

  const events = await dashboardService.getUpcomingEvents(userId);
  
  ok(res, "Upcoming events fetched successfully", events);
});

export const getDailyGoals = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);

  const goals = await dashboardService.getDailyGoals(userId);
  
  ok(res, "Daily goals fetched successfully", goals);
});

export const getRecommendedJobs = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);

  const recommendations = await dashboardService.getRecommendedJobs(userId);
  
  ok(res, "Recommended jobs fetched successfully", recommendations);
});

export const getWeeklySnapshot = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);

  const snapshot = await dashboardService.getWeeklySnapshot(userId);
  
  ok(res, "Weekly snapshot fetched successfully", snapshot);
});

export const getTopSkillsTrending = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);

  const trendingSkills = await dashboardService.getTopSkillsTrending(userId);
  
  ok(res, "Trending skills fetched successfully", trendingSkills);
});

export const getGamificationScore = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);

  const score = await dashboardService.getGamificationScore(userId);
  
  ok(res, "Gamification score fetched successfully", score);
});

export const getBurnoutPredictor = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);

  const predictor = await dashboardService.getBurnoutPredictor(userId);
  
  ok(res, "Burnout predictor fetched successfully", predictor);
});

export const getMorningBriefing = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);

  const briefing = await dashboardService.getMorningBriefing(userId);
  
  ok(res, "Morning briefing fetched successfully", briefing);
});

export const getConsistencyTracker = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);

  const tracker = await dashboardService.getConsistencyTracker(userId);
  
  ok(res, "Consistency tracker fetched successfully", tracker);
});

export const generateWeeklyReport = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);

  const report = await dashboardService.generateWeeklyReport(userId);
  
  ok(res, "Weekly activity report generated successfully", report);
});

export const updateNotificationPreferences = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const preferences = req.body;

  const result = await dashboardService.updateNotificationPreferences(userId, preferences);
  
  ok(res, "Notification preferences updated", result);
});

export const snoozeNotifications = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { snoozeDays } = req.body;

  if (
    typeof snoozeDays !== "number" ||
    !Number.isInteger(snoozeDays) ||
    snoozeDays < 1 ||
    snoozeDays > 365
  ) {
    throw ApiError.badRequest("snoozeDays must be a whole number between 1 and 365");
  }

  const result = await dashboardService.snoozeNotifications(userId, snoozeDays);
  
  ok(res, "Notifications snoozed successfully", result);
});

export const dismissAlert = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { alertId } = req.params;
  
  const result = await dashboardService.dismissAlert(userId, alertId);
  
  ok(res, "Alert dismissed successfully", result);
});

export const pinAlert = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { alertId } = req.params;
  
  const result = await dashboardService.pinAlert(userId, alertId);
  
  ok(res, "Alert pinned successfully", result);
});

export const dismissAllAlerts = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const result = await dashboardService.dismissAllAlerts(userId);

  ok(res, "All alerts dismissed successfully", result);
});

export const clearAllActionItems = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const result = await dashboardService.clearAllActionItems(userId);

  ok(res, "Action items cleared successfully", result);
});

export const updateWidgetPreferences = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const preferences = req.body;

  const result = await dashboardService.updateWidgetPreferences(userId, preferences);
  
  ok(res, "Widget preferences updated", result);
});

export const getGoalStreaks = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const streaks = await dashboardService.getGoalStreaks(userId);
  
  ok(res, "Goal streaks fetched successfully", streaks);
});

export const getCareerMilestones = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const milestones = await dashboardService.getCareerMilestones(userId);
  
  ok(res, "Career milestones fetched successfully", milestones);
});

export const getApplicationFlowFunnel = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await dashboardService.getApplicationFlowFunnel(userId);
  ok(res, "Application flow funnel generated", result);
});

export const getUpcomingDeadlines = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await dashboardService.getUpcomingDeadlines(userId);
  ok(res, "Upcoming deadlines fetched", result);
});

export const getApplicationSuggestions = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const suggestions = await dashboardService.getApplicationSuggestions(userId);
  
  ok(res, "Application suggestions fetched successfully", suggestions);
});

export const getWeeklyPerformance = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const result = await dashboardService.getWeeklyPerformance(userId);
  ok(res, "Weekly performance fetched successfully", result);
});

export const getInterviewPrepGuide = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const result = await dashboardService.getInterviewPrepGuide(userId);
  
  ok(res, "Interview prep guide generated successfully", result);
});

export const getSkillGapAnalysis = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const result = await dashboardService.getSkillGapAnalysis(userId);
  
  ok(res, "Skill gap analysis generated successfully", result);
});

export const getDashboardMentalHealthCheck = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const result = await dashboardService.getDashboardMentalHealthCheck(userId);
  
  ok(res, "Mental health check generated successfully", result);
});

export const getInterviewConfidenceScore = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const result = await dashboardService.getInterviewConfidenceScore(userId);
  
  ok(res, "Interview confidence score generated successfully", result);
});

export const suggestNextAction = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const result = await dashboardService.suggestNextAction(userId);
  
  ok(res, "Next action suggested successfully", result);
});

export const getJobSearchHealthScore = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const result = await dashboardService.getJobSearchHealthScore(userId);
  
  ok(res, "Job search health score generated successfully", result);
});

export const suggestNetworkingAction = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const result = await dashboardService.suggestNetworkingAction(userId);
  
  ok(res, "Networking action suggested successfully", result);
});

export const suggestUpskillingResource = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const result = await dashboardService.suggestUpskillingResource(userId);
  
  ok(res, "Upskilling resource suggested successfully", result);
});

export const suggestResumeUpdate = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const result = await dashboardService.suggestResumeUpdate(userId);
  
  ok(res, "Resume update suggestion generated successfully", result);
});

export const suggestUrgentAction = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const result = await dashboardService.suggestUrgentAction(userId);
  
  ok(res, "Urgent action suggestion generated successfully", result);
});

export const suggestMotivation = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const result = await dashboardService.suggestMotivation(userId);
  
  ok(res, "Motivation suggestion generated successfully", result);
});

export const suggestRest = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const result = await dashboardService.suggestRest(userId);
  
  ok(res, "Rest suggestion generated successfully", result);
});

export const suggestPortfolioUpdate = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const result = await dashboardService.suggestPortfolioUpdate(userId);
  
  ok(res, "Portfolio update suggestion generated successfully", result);
});

export const getDailyFocusSuggestion = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);

  const result = await dashboardService.getDailyFocusSuggestion(userId);

  ok(res, "Daily focus suggestion generated successfully", result);
});

export const trackWeeklyGoalProgress = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const target = parsePositiveIntOrThrow(
    req.query.target ?? 10,
    10,
    "target must be a positive integer."
  );

  const result = await dashboardService.trackWeeklyGoalProgress(userId, target);

  ok(res, "Weekly goal progress tracked successfully", result);
});

export const getStreakGuardian = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);

  const result = await dashboardService.getStreakGuardian(userId);

  ok(res, "Streak guardian report generated successfully", result);
});

export const getApplicationCadenceProfile = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);

  const result = await dashboardService.getApplicationCadenceProfile(userId);

  ok(res, "Application cadence profile generated successfully", result);
});

export const getExecutiveBriefing = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);

  const result = await dashboardService.getExecutiveBriefing(userId);

  ok(res, "Executive briefing generated successfully", result);
});

export const getSearchVelocityBenchmark = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);

  const result = await dashboardService.getSearchVelocityBenchmark(userId);

  ok(res, "Search velocity benchmark evaluated successfully", result);
});
