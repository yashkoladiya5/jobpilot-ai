import { Router } from "express";
import {
  getJobs,
  createJob,
  getJobById,
  updateJob,
  deleteJob,
  getJobsAnalytics,
  updateJobStatus,
  bulkUpdateStatus,
  bulkDeleteJobs,
  updateJobNote,
  archiveJob,
  getJobsNeedingFollowUp,
  getJobNotesSummary,
  getJobActionItems,
  getJobApplicationVelocity,
  getDeadlineReminders,
  getSalaryNegotiationPrep,
  getInterviewPrepChecklist,
  estimateCommuteTime,
  runAutoArchiving,
  scheduleInterview,
  submitInterviewFeedback,
  addJobContact,
  duplicateJob,
  restoreJob,
  bulkArchiveJobs,
  archiveOldApplications,
  calculateJobMatchScore,
  generateCoverLetterDraft,
  compareJobOfferWithMarket,
  getMatchScoreExplainability,
  getJobSalaryInsights,
  getJobMarketTrends,
  getJobSalaryEstimates,
  getJobApplicationInsights,
  generateInterviewQuestions,
  detectJobRedFlags,
  evaluateApplicationQuality,
  checkApplicationUrgency,
  generateFollowUpEmailDraft,
  checkApplicationCompleteness,
  generateInterviewFeedbackDraft,
  checkApplicationDuplication,
  checkApplicationActivity,
  checkApplicationCompletionStatus,
  suggestResumeCustomization,
  evaluateJobFit,
  checkSalaryCompetitiveness,
  estimateListingExpiry,
  getDemandedSkillsReport,
  getFollowUpDigest,
  detectDuplicateApplications,
  getRecentSalaryInsights,
} from "../controllers/job.controller";
import { authenticate } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { createJobSchema, updateJobSchema, updateJobStatusSchema, updateJobNoteSchema } from "../validators/job.validator";

/**
 * Express router for managing job application tracking.
 * Provides CRUD operations for user job records securely.
 *
 * Route ordering matters: static literal paths (e.g. /salary-estimates,
 * /duplicates) must be registered before any dynamic /:id routes they
 * could be shadowed by.
 */
const router = Router();

// -----------------------------------------------------------------------
// Analytics & digests (static paths, registered before /:id routes)
// -----------------------------------------------------------------------
router.get("/analytics/summary", authenticate, getJobsAnalytics);
router.get("/analytics/velocity", authenticate, getJobApplicationVelocity);
router.get("/reminders/deadlines", authenticate, getDeadlineReminders);
router.get("/needs-follow-up", authenticate, getJobsNeedingFollowUp);
router.get("/notes/summary", authenticate, getJobNotesSummary);
router.get("/action-items", authenticate, getJobActionItems);
router.get("/salary-estimates", authenticate, getJobSalaryEstimates);
router.get("/skills/demand-report", authenticate, getDemandedSkillsReport);
router.get("/follow-up-digest", authenticate, getFollowUpDigest);
router.get("/duplicates", authenticate, detectDuplicateApplications);
router.get("/salary-tracking-insights", authenticate, getRecentSalaryInsights);
router.get("/activity", authenticate, checkApplicationActivity);

// -----------------------------------------------------------------------
// Bulk operations
// -----------------------------------------------------------------------
router.patch("/bulk/status", authenticate, bulkUpdateStatus);
router.patch("/bulk/archive", authenticate, bulkArchiveJobs);
router.patch("/archive/old", authenticate, archiveOldApplications);
router.post("/bulk/delete", authenticate, bulkDeleteJobs);
router.post("/auto-archive", authenticate, runAutoArchiving);
router.post("/check-duplication", authenticate, checkApplicationDuplication);

// -----------------------------------------------------------------------
// Per-job workflows, AI assistance & insights
// -----------------------------------------------------------------------
router.patch("/:id/status", authenticate, validate(updateJobStatusSchema), updateJobStatus);
router.patch("/:id/note", authenticate, validate(updateJobNoteSchema), updateJobNote);
router.patch("/:id/archive", authenticate, archiveJob);
router.patch("/:id/restore", authenticate, restoreJob);
router.get("/:id/negotiation-prep", authenticate, getSalaryNegotiationPrep);
router.get("/:id/interview-checklist", authenticate, getInterviewPrepChecklist);
router.get("/:id/commute-estimate", authenticate, estimateCommuteTime);
router.get("/:id/match-score", authenticate, calculateJobMatchScore);
router.post("/:id/schedule-interview", authenticate, scheduleInterview);
router.post("/:id/interview-feedback", authenticate, submitInterviewFeedback);
router.post("/:id/contact", authenticate, addJobContact);
router.post("/:id/duplicate", authenticate, duplicateJob);
router.post("/:id/cover-letter", authenticate, generateCoverLetterDraft);
router.get("/:id/compare-market", authenticate, compareJobOfferWithMarket);
router.get("/:id/match-score-explainability", authenticate, getMatchScoreExplainability);
router.get("/:id/salary-insights", authenticate, getJobSalaryInsights);
router.get("/:id/market-trends", authenticate, getJobMarketTrends);
router.get("/:id/insights", authenticate, getJobApplicationInsights);
router.get("/:id/interview-questions", authenticate, generateInterviewQuestions);
router.post("/:id/detect-red-flags", authenticate, detectJobRedFlags);
router.get("/:id/evaluate-quality", authenticate, evaluateApplicationQuality);
router.get("/:id/urgency", authenticate, checkApplicationUrgency);
router.get("/:id/follow-up-draft", authenticate, generateFollowUpEmailDraft);
router.get("/:id/completeness", authenticate, checkApplicationCompleteness);
router.get("/:id/feedback-draft", authenticate, generateInterviewFeedbackDraft);
router.get("/:id/completion-status", authenticate, checkApplicationCompletionStatus);
router.get("/:id/resume-customization", authenticate, suggestResumeCustomization);
router.get("/:id/evaluate-job-fit", authenticate, evaluateJobFit);
router.post("/:id/salary-competitiveness", authenticate, checkSalaryCompetitiveness);
router.get("/:id/listing-expiry", authenticate, estimateListingExpiry);

// -----------------------------------------------------------------------
// CRUD operations for jobs, all requiring user authentication
// -----------------------------------------------------------------------
router.get("/", authenticate, getJobs);
router.post("/", authenticate, validate(createJobSchema), createJob);
router.get("/:id", authenticate, getJobById);
router.put("/:id", authenticate, validate(updateJobSchema), updateJob);
router.delete("/:id", authenticate, deleteJob);

export default router;
