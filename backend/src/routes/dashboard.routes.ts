import { Router } from "express";
import { authenticate } from "../middleware/auth";
import { validate } from "../middleware/validate";
import {
  alertIdParamSchema,
  dashboardActivityQuerySchema,
  notificationPreferencesSchema,
  snoozeNotificationsSchema,
  widgetPreferencesSchema,
  weeklyGoalQuerySchema,
} from "../validators/dashboard.validator";
import {
  getStats,
  getRecentActivityLogs,
  getActionItems,
  getDashboardSummary,
  getDashboardAlerts,
  getUpcomingEvents,
  getDailyGoals,
  getRecommendedJobs,
  getWeeklySnapshot,
  getTopSkillsTrending,
  getGamificationScore,
  getSkillGapAnalysis,
  getBurnoutPredictor,
  getMorningBriefing,
  getConsistencyTracker,
  generateWeeklyReport,
  updateNotificationPreferences,
  snoozeNotifications,
  dismissAlert,
  pinAlert,
  dismissAllAlerts,
  clearAllActionItems,
  updateWidgetPreferences,
  getGoalStreaks,
  getCareerMilestones,
  getUpcomingDeadlines,
  getApplicationSuggestions,
  getApplicationFlowFunnel,
  getWeeklyPerformance,
  getInterviewPrepGuide,
  getDashboardMentalHealthCheck,
  getInterviewConfidenceScore,
  suggestNextAction,
  getJobSearchHealthScore,
  suggestNetworkingAction,
  suggestUpskillingResource,
  suggestResumeUpdate,
  suggestUrgentAction,
  suggestMotivation,
  suggestRest,
  suggestPortfolioUpdate,
  getDailyFocusSuggestion,
  trackWeeklyGoalProgress,
  getStreakGuardian,
  getApplicationCadenceProfile,
  getExecutiveBriefing,
  getSearchVelocityBenchmark,
} from "../controllers/dashboard.controller";

/**
 * Express router for dashboard endpoints.
 * Fetches user statistics and recent activity for the home view.
 *
 * Route ordering matters: static literal PATCH paths (/action-items/clear,
 * /alerts/dismiss-all) are registered before any dynamic /alerts/:alertId
 * routes that could otherwise capture them.
 */
const router = Router();

// Alert mutations share one `:alertId` parameter; validate it before any
// handler runs so blank or oversized ids produce a consistent 400.
router.param("alertId", validate(alertIdParamSchema));

// Every dashboard route requires an authenticated user.
router.use(authenticate);

// -----------------------------------------------------------------------
// Core dashboard data
// -----------------------------------------------------------------------
router.get("/stats", getStats);
router.get(
  "/activity",
  validate(dashboardActivityQuerySchema),
  getRecentActivityLogs
);
router.get("/action-items", getActionItems);
router.get("/summary", getDashboardSummary);
router.get("/alerts", getDashboardAlerts);
router.get("/upcoming-events", getUpcomingEvents);
router.get("/upcoming-deadlines", getUpcomingDeadlines);
router.get("/flow-funnel", getApplicationFlowFunnel);
router.get("/daily-goals", getDailyGoals);
router.get("/weekly-snapshot", getWeeklySnapshot);
router.get("/weekly-performance", getWeeklyPerformance);
router.get("/weekly-report", generateWeeklyReport);
router.get("/career-milestones", getCareerMilestones);

// -----------------------------------------------------------------------
// Alert & notification mutations
// -----------------------------------------------------------------------
router.patch("/action-items/clear", clearAllActionItems);
router.patch(
  "/notifications/preferences",
  validate(notificationPreferencesSchema),
  updateNotificationPreferences
);
router.post(
  "/notifications/snooze",
  validate(snoozeNotificationsSchema),
  snoozeNotifications
);
router.post("/alerts/:alertId/dismiss", dismissAlert);
router.patch("/alerts/dismiss-all", dismissAllAlerts);
router.patch("/alerts/:alertId/pin", pinAlert);
router.patch(
  "/widget/preferences",
  validate(widgetPreferencesSchema),
  updateWidgetPreferences
);

// -----------------------------------------------------------------------
// Job & skill insights
// -----------------------------------------------------------------------
router.get("/recommended-jobs", getRecommendedJobs);
router.get("/trending-skills", getTopSkillsTrending);
router.get("/gamification-score", getGamificationScore);
router.get("/skill-gaps", getSkillGapAnalysis);
router.get("/application-suggestions", getApplicationSuggestions);
router.get("/goal-streaks", getGoalStreaks);

// -----------------------------------------------------------------------
// Suggestions, briefings & wellbeing
// -----------------------------------------------------------------------
router.get("/burnout-predictor", getBurnoutPredictor);
router.get("/morning-briefing", getMorningBriefing);
router.get("/consistency-tracker", getConsistencyTracker);
router.get("/interview-prep-guide", getInterviewPrepGuide);
router.get("/mental-health", getDashboardMentalHealthCheck);
router.get("/interview-confidence", getInterviewConfidenceScore);
router.get("/suggest-next-action", suggestNextAction);
router.get("/health-score", getJobSearchHealthScore);
router.get("/suggest-networking", suggestNetworkingAction);
router.get("/suggest-upskilling", suggestUpskillingResource);
router.get("/suggest-resume-update", suggestResumeUpdate);
router.get("/suggest-urgent-action", suggestUrgentAction);
router.get("/suggest-motivation", suggestMotivation);
router.get("/suggest-rest", suggestRest);
router.get("/suggest-portfolio-update", suggestPortfolioUpdate);
router.get("/daily-focus", getDailyFocusSuggestion);
router.get(
  "/weekly-goal-progress",
  validate(weeklyGoalQuerySchema),
  trackWeeklyGoalProgress,
);
router.get("/streak-guardian", getStreakGuardian);
router.get("/cadence-profile", getApplicationCadenceProfile);
router.get("/executive-briefing", getExecutiveBriefing);
router.get("/velocity-benchmark", getSearchVelocityBenchmark);

export default router;
