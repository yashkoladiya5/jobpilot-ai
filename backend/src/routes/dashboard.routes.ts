import { Router } from "express";
import { authenticate } from "../middleware/auth";
import { getStats, getRecentActivityLogs, getActionItems, getDashboardSummary, getDashboardAlerts, getUpcomingEvents, getDailyGoals, getRecommendedJobs, getWeeklySnapshot, getTopSkillsTrending, getGamificationScore, getSkillGapAnalysis, getBurnoutPredictor, getMorningBriefing, getConsistencyTracker, generateWeeklyReport, updateNotificationPreferences, snoozeNotifications, dismissAlert, pinAlert, dismissAllAlerts, clearAllActionItems, updateWidgetPreferences, getGoalStreaks, getCareerMilestones, getUpcomingDeadlines, getApplicationSuggestions, getWeeklyPerformance,  getInterviewPrepGuide,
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

// -----------------------------------------------------------------------
// Core dashboard data
// -----------------------------------------------------------------------
router.get("/stats", authenticate, getStats);
router.get("/activity", authenticate, getRecentActivityLogs);
router.get("/action-items", authenticate, getActionItems);
router.get("/summary", authenticate, getDashboardSummary);
router.get("/alerts", authenticate, getDashboardAlerts);
router.get("/upcoming-events", authenticate, getUpcomingEvents);
router.get("/upcoming-deadlines", authenticate, getUpcomingDeadlines);
router.get("/daily-goals", authenticate, getDailyGoals);
router.get("/weekly-snapshot", authenticate, getWeeklySnapshot);
router.get("/weekly-performance", authenticate, getWeeklyPerformance);
router.get("/weekly-report", authenticate, generateWeeklyReport);
router.get("/career-milestones", authenticate, getCareerMilestones);

// -----------------------------------------------------------------------
// Alert & notification mutations
// -----------------------------------------------------------------------
router.patch("/action-items/clear", authenticate, clearAllActionItems);
router.patch("/notifications/preferences", authenticate, updateNotificationPreferences);
router.post("/notifications/snooze", authenticate, snoozeNotifications);
router.post("/alerts/:alertId/dismiss", authenticate, dismissAlert);
router.patch("/alerts/dismiss-all", authenticate, dismissAllAlerts);
router.patch("/alerts/:alertId/pin", authenticate, pinAlert);
router.patch("/widget/preferences", authenticate, updateWidgetPreferences);

// -----------------------------------------------------------------------
// Job & skill insights
// -----------------------------------------------------------------------
router.get("/recommended-jobs", authenticate, getRecommendedJobs);
router.get("/trending-skills", authenticate, getTopSkillsTrending);
router.get("/gamification-score", authenticate, getGamificationScore);
router.get("/skill-gaps", authenticate, getSkillGapAnalysis);
router.get("/application-suggestions", authenticate, getApplicationSuggestions);
router.get("/goal-streaks", authenticate, getGoalStreaks);

// -----------------------------------------------------------------------
// Suggestions, briefings & wellbeing
// -----------------------------------------------------------------------
router.get("/burnout-predictor", authenticate, getBurnoutPredictor);
router.get("/morning-briefing", authenticate, getMorningBriefing);
router.get("/consistency-tracker", authenticate, getConsistencyTracker);
router.get("/interview-prep-guide", authenticate, getInterviewPrepGuide);
router.get("/mental-health", authenticate, getDashboardMentalHealthCheck);
router.get("/interview-confidence", authenticate, getInterviewConfidenceScore);
router.get("/suggest-next-action", authenticate, suggestNextAction);
router.get("/health-score", authenticate, getJobSearchHealthScore);
router.get("/suggest-networking", authenticate, suggestNetworkingAction);
router.get("/suggest-upskilling", authenticate, suggestUpskillingResource);
router.get("/suggest-resume-update", authenticate, suggestResumeUpdate);
router.get("/suggest-urgent-action", authenticate, suggestUrgentAction);
router.get("/suggest-motivation", authenticate, suggestMotivation);
router.get("/suggest-rest", authenticate, suggestRest);
router.get("/suggest-portfolio-update", authenticate, suggestPortfolioUpdate);
router.get("/daily-focus", authenticate, getDailyFocusSuggestion);
router.get("/weekly-goal-progress", authenticate, trackWeeklyGoalProgress);
router.get("/streak-guardian", authenticate, getStreakGuardian);
router.get("/cadence-profile", authenticate, getApplicationCadenceProfile);
router.get("/executive-briefing", authenticate, getExecutiveBriefing);
router.get("/velocity-benchmark", authenticate, getSearchVelocityBenchmark);

export default router;
