import { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { logger } from "../utils/logger";
import { getUserId } from "../middleware/auth";
import { parseBoolean, parsePositiveIntOrThrow } from "../utils/numbers";
import { optionalTrimmedString, requireStringArray } from "../utils/request";
import { ApiError } from "../utils/ApiError";
import { JobService } from "../services/job.service";

const jobService = new JobService();

/** Uniform success envelope: 200 for successful operations. */
const ok = (res: Response, message: string, data: unknown): void => {
  res.status(200).json({ success: true, message, data });
};

/** Uniform success envelope: 201 for successful operations. */
const created = (res: Response, message: string, data: unknown): void => {
  res.status(201).json({ success: true, message, data });
};


export const getJobs = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { search, status, location, remoteOnly, dateFrom, dateTo, sortBy, sortOrder } = req.query;
  const jobs = await jobService.getJobs(userId, {
    search: optionalTrimmedString(search),
    status: optionalTrimmedString(status),
    location: optionalTrimmedString(location),
    remoteOnly: parseBoolean(remoteOnly, false),
    dateFrom: optionalTrimmedString(dateFrom),
    dateTo: optionalTrimmedString(dateTo),
    sortBy: optionalTrimmedString(sortBy),
    sortOrder: optionalTrimmedString(sortOrder),
  });
  ok(res, "Job applications fetched successfully", jobs);
});

export const getJobById = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const job = await jobService.getJobById(userId, id);

  ok(res, "Job application fetched successfully", job);
});

export const updateJobStatus = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { status } = req.body;
  
  if (!status) {
    throw ApiError.badRequest("Status is required.");
  }
  
  const job = await jobService.updateJobStatus(userId, id, status);

  ok(res, "Job status updated successfully", job);
});

export const updateJobNote = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { notes } = req.body;
  
  if (notes === undefined) {
    throw ApiError.badRequest("Notes content is required.");
  }
  
  const job = await jobService.updateJobNote(userId, id, notes);

  ok(res, "Job note updated successfully", job);
});

export const archiveJob = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  
  logger.info(`[Job Controller] Archiving job ${id} for user ${userId}`);
  const job = await jobService.archiveJob(userId, id);

  ok(res, "Job application archived successfully", job);
});

export const bulkUpdateStatus = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { jobIds, status } = req.body;

  if (!status) {
    throw ApiError.badRequest("Status is required for bulk update.");
  }

  const validatedJobIds = requireStringArray(jobIds, "A valid array of job IDs is required.");

  const result = await jobService.bulkUpdateJobStatus(userId, validatedJobIds, status);

  res.status(200).json({
    success: true,
    message: `${result.count} job(s) updated successfully to ${status}`,
    data: result,
  });
});

export const bulkDeleteJobs = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { jobIds } = req.body;

  const validatedJobIds = requireStringArray(jobIds, "A valid array of job IDs is required.");

  const result = await jobService.bulkDeleteJobs(userId, validatedJobIds);

  res.status(200).json({
    success: true,
    message: `${result.count} job(s) permanently deleted`,
    data: result,
  });
});

export const bulkArchiveJobs = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { jobIds } = req.body;

  const validatedJobIds = requireStringArray(jobIds, "A valid array of job IDs is required.");

  const result = await jobService.bulkArchiveJobs(userId, validatedJobIds);

  res.status(200).json({
    success: true,
    message: `${result.count} job(s) archived successfully`,
    data: result,
  });
});

export const createJob = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { companyName, role } = req.body;
  
  if (!companyName || companyName.trim() === "") {
    throw ApiError.badRequest("Company name is required.");
  }
  
  if (!role || role.trim() === "") {
    throw ApiError.badRequest("Role is required.");
  }

  const job = await jobService.createJob(userId, req.body);

  created(res, "Job application created successfully", job);
});

export const updateJob = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const job = await jobService.updateJob(userId, id, req.body);

  ok(res, "Job application updated successfully", job);
});

export const deleteJob = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  await jobService.deleteJob(userId, id);

  ok(res, "Job application deleted successfully", null);
});

export const getJobsAnalytics = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const analytics = await jobService.getJobsAnalytics(userId);

  ok(res, "Job analytics fetched successfully", analytics);
});

export const getJobsNeedingFollowUp = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const jobs = await jobService.getJobsNeedingFollowUp(userId);

  ok(res, "Stale jobs needing follow-up fetched successfully", jobs);
});

export const getJobNotesSummary = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const summary = await jobService.getJobNotesSummary(userId);

  ok(res, "Job notes summary fetched successfully", summary);
});

export const getJobActionItems = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const actionItems = await jobService.getJobActionItems(userId);

  ok(res, "Job action items generated successfully", actionItems);
});

export const getJobApplicationVelocity = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const velocity = await jobService.getJobApplicationVelocity(userId);

  ok(res, "Job application velocity calculated successfully", velocity);
});

export const getDeadlineReminders = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const reminders = await jobService.getDeadlineReminders(userId);
  
  ok(res, "Deadline reminders fetched successfully", reminders);
});

export const getSalaryNegotiationPrep = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  
  const strategy = await jobService.getSalaryNegotiationPrep(userId, id);
  
  ok(res, "Salary negotiation prep generated successfully", strategy);
});

export const getInterviewPrepChecklist = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  
  const checklist = await jobService.getInterviewPrepChecklist(userId, id);
  
  ok(res, "Interview prep checklist generated successfully", checklist);
});

export const estimateCommuteTime = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  
  const estimate = await jobService.estimateCommuteTime(userId, id);
  
  ok(res, "Commute time estimated successfully", estimate);
});

export const runAutoArchiving = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const result = await jobService.runAutoArchiving(userId);
  
  ok(res, "Auto-archiving job completed successfully", result);
});

export const scheduleInterview = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  
  const result = await jobService.scheduleInterview(userId, id, req.body);
  
  ok(res, "Interview scheduled successfully and status updated", result);
});

export const submitInterviewFeedback = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  
  const result = await jobService.submitInterviewFeedback(userId, id, req.body);
  
  ok(res, "Interview feedback submitted successfully", result);
});

export const addJobContact = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  
  const result = await jobService.addJobContact(userId, id, req.body);
  
  ok(res, "Contact added to job application successfully", result);
});

export const duplicateJob = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  
  const duplicatedJob = await jobService.duplicateJobApplication(userId, id);
  
  created(res, "Job application duplicated successfully", duplicatedJob);
});

export const restoreJob = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  
  const restoredJob = await jobService.restoreJobApplication(userId, id);
  
  ok(res, "Job application restored successfully", restoredJob);
});

export const archiveOldApplications = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { olderThanDays } = req.body;
  
  // Ten years is far beyond any realistic pipeline; cap the window so a
  // stray huge value cannot produce a pathological archive query.
  const parsedDays = Math.min(
    parsePositiveIntOrThrow(
      olderThanDays,
      30,
      "olderThanDays must be a positive integer."
    ),
    3650
  );

  const result = await jobService.archiveOldApplications(userId, parsedDays);

  res.status(200).json({
    success: true,
    message: result.message,
    data: result,
  });
});

export const calculateJobMatchScore = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  
  const scoreData = await jobService.calculateJobMatchScore(userId, id);
  
  ok(res, "Job match score calculated successfully", scoreData);
});

export const generateCoverLetterDraft = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  
  const draftData = await jobService.generateCoverLetterDraft(userId, id);
  
  ok(res, "Cover letter draft generated successfully", draftData);
});

export const compareJobOfferWithMarket = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  
  const comparisonData = await jobService.compareJobOfferWithMarket(userId, id);
  
  ok(res, "Market comparison calculated successfully", comparisonData);
});

export const getMatchScoreExplainability = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  
  const explanation = await jobService.getMatchScoreExplainability(userId, id);
  
  ok(res, "Match score explainability generated successfully", explanation);
});

export const getJobSalaryInsights = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  
  const insights = await jobService.getJobSalaryInsights(userId, id);
  
  ok(res, "Salary insights generated successfully", insights);
});

export const getJobMarketTrends = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  
  const trends = await jobService.getJobMarketTrends(userId, id);
  
  ok(res, "Job market trends fetched successfully", trends);
});

export const getJobSalaryEstimates = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const role = typeof req.query.role === "string" && req.query.role.trim().length > 0
    ? req.query.role.trim()
    : undefined;

  if (!role) {
    throw ApiError.badRequest("A role query parameter is required.");
  }

  const estimates = await jobService.getJobSalaryEstimates(userId, role);

  ok(res, "Salary estimates fetched successfully", estimates);
});

export const getJobApplicationInsights = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  
  const insights = await jobService.getJobApplicationInsights(userId, id);
  
  ok(res, "Application insights generated successfully", insights);
});

export const generateInterviewQuestions = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  
  const questions = await jobService.generateInterviewQuestions(userId, id);
  
  res.status(200).json({
    success: true,
    message: questions.message,
    data: questions,
  });
});

export const detectJobRedFlags = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { jobDescriptionText } = req.body;
  
  const analysis = await jobService.detectJobRedFlags(userId, id, jobDescriptionText);
  
  ok(res, "Red flag analysis completed successfully", analysis);
});

export const evaluateApplicationQuality = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  
  const result = await jobService.evaluateApplicationQuality(userId, id);
  
  res.status(200).json({
    success: true,
    message: result.message,
    data: result,
  });
});

export const checkApplicationUrgency = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  
  const result = await jobService.checkApplicationUrgency(userId, id);
  
  ok(res, "Application urgency checked successfully", result);
});

export const generateFollowUpEmailDraft = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  
  const result = await jobService.generateFollowUpEmailDraft(userId, id);
  
  ok(res, "Follow-up email draft generated successfully", result);
});

export const checkApplicationCompleteness = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  
  const result = await jobService.checkApplicationCompleteness(userId, id);
  
  ok(res, "Application completeness checked successfully", result);
});

export const generateInterviewFeedbackDraft = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  
  const result = await jobService.generateInterviewFeedbackDraft(userId, id);
  
  ok(res, "Feedback request draft generated successfully", result);
});

export const checkApplicationDuplication = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { companyName, role } = req.body;
  
  const result = await jobService.checkApplicationDuplication(userId, companyName, role);
  
  ok(res, "Application duplication check completed", result);
});

export const checkApplicationActivity = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  
  const result = await jobService.checkApplicationActivity(userId);
  
  ok(res, "Application activity check completed", result);
});

export const checkApplicationCompletionStatus = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  
  const result = await jobService.checkApplicationCompletionStatus(userId, id);
  
  ok(res, "Application completion status check completed", result);
});

export const suggestResumeCustomization = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  
  const result = await jobService.suggestResumeCustomization(userId, id);
  
  ok(res, "Resume customization suggestions generated", result);
});

export const evaluateJobFit = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  
  const result = await jobService.evaluateJobFit(userId, id);
  
  ok(res, "Job fit evaluated successfully", result);
});

export const checkSalaryCompetitiveness = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;
  const { offeredSalary } = req.body;

  const result = await jobService.checkSalaryCompetitiveness(userId, id, offeredSalary);

  ok(res, "Salary competitiveness checked successfully", result);
});

export const estimateListingExpiry = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const { id } = req.params;

  const result = await jobService.estimateListingExpiry(userId, id);

  ok(res, "Listing expiry estimated successfully", result);
});

export const getDemandedSkillsReport = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const limit = parsePositiveIntOrThrow(req.query.limit, 15, "limit must be a positive integer");

  const result = await jobService.getDemandedSkillsReport(userId, limit);

  ok(res, "Demanded skills report generated successfully", result);
});

export const getFollowUpDigest = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);
  const quietDays = parsePositiveIntOrThrow(req.query.quietDays, 7, "quietDays must be a positive integer");

  const result = await jobService.getFollowUpDigest(userId, quietDays);

  ok(res, "Follow-up digest generated successfully", result);
});

export const detectDuplicateApplications = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);

  const result = await jobService.detectDuplicateApplications(userId);

  ok(res, "Duplicate applications detected successfully", result);
});

export const getRecentSalaryInsights = asyncHandler(async (req: Request, res: Response) => {
  const userId = getUserId(req);

  const result = await jobService.getRecentSalaryInsights(userId);

  ok(res, "Pipeline salary insights aggregated successfully", result);
});
