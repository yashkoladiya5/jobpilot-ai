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
import {
  addJobContactSchema,
  archiveOldApplicationsSchema,
  bulkJobIdsSchema,
  bulkUpdateJobStatusSchema,
  checkDuplicationSchema,
  createJobSchema,
  demandedSkillsQuerySchema,
  detectRedFlagsSchema,
  followUpDigestQuerySchema,
  interviewFeedbackSchema,
  salaryCompetitivenessSchema,
  salaryEstimatesQuerySchema,
  scheduleInterviewSchema,
  updateJobSchema,
  updateJobStatusSchema,
  updateJobNoteSchema,
  jobIdParamSchema,
  jobListQuerySchema,
} from "../validators/job.validator";

/**
 * Express router for managing job application tracking.
 * Provides CRUD operations for user job records securely.
 *
 * Route ordering matters: static literal paths (e.g. /salary-estimates,
 * /duplicates) must be registered before any dynamic /:id routes they
 * could be shadowed by.
 */
const router = Router();

// Every job subresource route uses the same `:id` parameter. Validating it
// once here keeps malformed ids from reaching Prisma on any of the ~30
// per-job workflow endpoints, not just the CRUD routes.
router.param("id", validate(jobIdParamSchema));

// Every job endpoint requires an authenticated user.
router.use(authenticate);

// -----------------------------------------------------------------------
// Analytics & digests (static paths, registered before /:id routes)
// -----------------------------------------------------------------------
router.get("/analytics/summary", getJobsAnalytics);
router.get("/analytics/velocity", getJobApplicationVelocity);
router.get("/reminders/deadlines", getDeadlineReminders);
router.get("/needs-follow-up", getJobsNeedingFollowUp);
router.get("/notes/summary", getJobNotesSummary);
router.get("/action-items", getJobActionItems);
router.get(
  "/salary-estimates",
  validate(salaryEstimatesQuerySchema),
  getJobSalaryEstimates,
);
router.get(
  "/skills/demand-report",
  validate(demandedSkillsQuerySchema),
  getDemandedSkillsReport,
);
router.get(
  "/follow-up-digest",
  validate(followUpDigestQuerySchema),
  getFollowUpDigest,
);
router.get("/duplicates", detectDuplicateApplications);
router.get("/salary-tracking-insights", getRecentSalaryInsights);
router.get("/activity", checkApplicationActivity);

// -----------------------------------------------------------------------
// Bulk operations
// -----------------------------------------------------------------------
router.patch(
  "/bulk/status",
  validate(bulkUpdateJobStatusSchema),
  bulkUpdateStatus
);
router.patch("/bulk/archive", validate(bulkJobIdsSchema), bulkArchiveJobs);
router.patch(
  "/archive/old",
  validate(archiveOldApplicationsSchema),
  archiveOldApplications
);
router.post("/bulk/delete", validate(bulkJobIdsSchema), bulkDeleteJobs);
router.post("/auto-archive", runAutoArchiving);
router.post(
  "/check-duplication",
  validate(checkDuplicationSchema),
  checkApplicationDuplication,
);

// -----------------------------------------------------------------------
// Per-job workflows, AI assistance & insights
// -----------------------------------------------------------------------
router.get("/:id/negotiation-prep", getSalaryNegotiationPrep);
router.get("/:id/interview-checklist", getInterviewPrepChecklist);
router.get("/:id/commute-estimate", estimateCommuteTime);
router.get("/:id/match-score", calculateJobMatchScore);
router.post(
  "/:id/schedule-interview",
  validate(scheduleInterviewSchema),
  scheduleInterview,
);
router.post(
  "/:id/interview-feedback",
  validate(interviewFeedbackSchema),
  submitInterviewFeedback,
);
router.post("/:id/contact", validate(addJobContactSchema), addJobContact);
router.post("/:id/duplicate", duplicateJob);
router.post("/:id/cover-letter", generateCoverLetterDraft);
router.get("/:id/compare-market", compareJobOfferWithMarket);
router.get("/:id/match-score-explainability", getMatchScoreExplainability);
router.get("/:id/salary-insights", getJobSalaryInsights);
router.get("/:id/market-trends", getJobMarketTrends);
router.get("/:id/insights", getJobApplicationInsights);
router.get("/:id/interview-questions", generateInterviewQuestions);
router.post(
  "/:id/detect-red-flags",
  validate(detectRedFlagsSchema),
  detectJobRedFlags,
);
router.get("/:id/evaluate-quality", evaluateApplicationQuality);
router.get("/:id/urgency", checkApplicationUrgency);
router.get("/:id/follow-up-draft", generateFollowUpEmailDraft);
router.get("/:id/completeness", checkApplicationCompleteness);
router.get("/:id/feedback-draft", generateInterviewFeedbackDraft);
router.get("/:id/completion-status", checkApplicationCompletionStatus);
router.get("/:id/resume-customization", suggestResumeCustomization);
router.get("/:id/evaluate-job-fit", evaluateJobFit);
router.post(
  "/:id/salary-competitiveness",
  validate(salaryCompetitivenessSchema),
  checkSalaryCompetitiveness,
);
router.get("/:id/listing-expiry", estimateListingExpiry);

// -----------------------------------------------------------------------
// CRUD operations for jobs, all requiring user authentication
// -----------------------------------------------------------------------
router.get("/", validate(jobListQuerySchema), getJobs);
router.post("/", validate(createJobSchema), createJob);
router.get("/:id", validate(jobIdParamSchema), getJobById);
router.put("/:id", validate(jobIdParamSchema), validate(updateJobSchema), updateJob);
router.delete("/:id", validate(jobIdParamSchema), deleteJob);
router.patch("/:id/status", validate(jobIdParamSchema), validate(updateJobStatusSchema), updateJobStatus);
router.patch("/:id/note", validate(jobIdParamSchema), validate(updateJobNoteSchema), updateJobNote);
router.patch("/:id/archive", validate(jobIdParamSchema), archiveJob);
router.patch("/:id/restore", validate(jobIdParamSchema), restoreJob);

export default router;
