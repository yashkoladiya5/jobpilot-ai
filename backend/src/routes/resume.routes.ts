import { Router } from "express";
import {
  uploadResume,
  getResumes,
  getResume,
  deleteResume,
  setPrimaryResume,
  renameResume,
  getPrimaryResume,
  duplicateResume,
  getResumeStats,
  getRecentResumeActivity,
  getResumeVersionHistory,
  getResumeQualityScore,
  getAtsOptimizedText,
  analyzeMissingKeywords,
  translateResume,
  trackResumeView,
  generateShareableLink,
  generateResumeSummary,
  exportResumeAsJson,
  cloneResume,
  generateJobTitleMatchReport,
  exportResumeAsPdf,
  generateResumeVariations,
  bulkDeleteResumes,
  generateResumeReadabilityScore,
  matchResumeKeywords,
  parseResumeSections,
  generateResumeATSFormattingTips,
  checkCoverLetterGrammar,
  analyzeTone,
  calculateKeywordDensity,
  calculateActionVerbDensity,
  calculateReadTime,
  estimateATSScore,
  suggestActionVerbs,
  suggestSummaryStatement,
  generateObjectiveStatement,
  calculateGrammarScore,
  extractKeyEntities,
  estimateReadTime,
  analyzeKeywordGap,
  scoreResumeCompleteness,
  analyzeBulletImpact,
  analyzeSectionBalance,
  getKeywordDensityHeatmap,
  runAtsFormatChecklist,
} from "../controllers/resume.controller";
import { authenticate } from "../middleware/auth";
import { upload } from "../middleware/upload";
import { uploadLimiter } from "../middleware/rateLimiter";
import { validate } from "../middleware/validate";
import {
  bulkDeleteResumesSchema,
  jobDescriptionBodySchema,
  renameResumeSchema,
  resumeIdParamSchema,
  resumeVariationSchema,
  shareResumeSchema,
  translateResumeSchema,
} from "../validators/resume.validator";

/**
 * Express router for resume file management.
 * Supports secure uploading, deletion, and primary selection operations.
 *
 * Route ordering matters: static literal paths (/primary, /stats,
 * /activity/recent, /bulk/delete) are registered before dynamic /:id
 * routes so they can never be shadowed.
 */
const router = Router();

// Every route below that uses `:id` shares the same bounds: reject blank or
// oversized ids before they can reach Prisma, regardless of HTTP method.
router.param("id", validate(resumeIdParamSchema));

// Upload endpoint: rate-limited, authenticated, and restricted to one file per
// request by the multer configuration.
router.post(
  "/upload",
  authenticate,
  uploadLimiter,
  upload.single("resume"),
  uploadResume,
);

// -----------------------------------------------------------------------
// Fetching operations (static paths first, then dynamic /:id routes)
// -----------------------------------------------------------------------
router.get("/", authenticate, getResumes);
router.get("/primary", authenticate, getPrimaryResume);
router.get("/stats", authenticate, getResumeStats);
router.get("/activity/recent", authenticate, getRecentResumeActivity);
router.get("/:id", authenticate, getResume);
router.get("/:id/versions", authenticate, getResumeVersionHistory);
router.get("/:id/quality-score", authenticate, getResumeQualityScore);
router.get("/:id/ats-text", authenticate, getAtsOptimizedText);
router.post(
  "/:id/missing-keywords",
  authenticate,
  validate(jobDescriptionBodySchema),
  analyzeMissingKeywords,
);
router.post(
  "/:id/translate",
  authenticate,
  validate(translateResumeSchema),
  translateResume,
);
router.post("/:id/track-view", authenticate, trackResumeView);
router.post(
  "/:id/share",
  authenticate,
  validate(shareResumeSchema),
  generateShareableLink,
);
router.get("/:id/summary", authenticate, generateResumeSummary);
router.get("/:id/export/json", authenticate, exportResumeAsJson);
router.get("/:id/export/pdf", authenticate, exportResumeAsPdf);
router.post("/:id/title-match-report", authenticate, generateJobTitleMatchReport);

// -----------------------------------------------------------------------
// Mutation operations & per-resume analysis actions
// -----------------------------------------------------------------------
router.post(
  "/bulk/delete",
  authenticate,
  validate(bulkDeleteResumesSchema),
  bulkDeleteResumes,
);
router.delete("/:id", authenticate, deleteResume);
router.patch("/:id/primary", authenticate, setPrimaryResume);
router.patch(
  "/:id/rename",
  authenticate,
  validate(renameResumeSchema),
  renameResume,
);
router.post("/:id/duplicate", authenticate, duplicateResume);
router.post("/:id/clone", authenticate, cloneResume);
router.post(
  "/:id/variations",
  authenticate,
  validate(resumeVariationSchema),
  generateResumeVariations,
);
router.get("/:id/readability", authenticate, generateResumeReadabilityScore);
router.post(
  "/:id/match-keywords",
  authenticate,
  validate(jobDescriptionBodySchema),
  matchResumeKeywords,
);
router.get("/:id/parse-sections", authenticate, parseResumeSections);
router.get("/:id/ats-formatting", authenticate, generateResumeATSFormattingTips);
router.post("/:id/grammar-check", authenticate, checkCoverLetterGrammar);
router.post("/:id/analyze-tone", authenticate, analyzeTone);
router.post("/:id/keyword-density", authenticate, calculateKeywordDensity);
router.post("/:id/action-verb-density", authenticate, calculateActionVerbDensity);
router.post("/:id/read-time", authenticate, calculateReadTime);
router.post("/:id/ats-score", authenticate, estimateATSScore);
router.post("/:id/suggest-verbs", authenticate, suggestActionVerbs);
router.post("/:id/suggest-summary", authenticate, suggestSummaryStatement);
router.post("/:id/generate-objective", authenticate, generateObjectiveStatement);
router.post("/:id/grammar-score", authenticate, calculateGrammarScore);
router.post("/:id/extract-entities", authenticate, extractKeyEntities);
router.post("/:id/estimate-read-time", authenticate, estimateReadTime);
router.post("/:id/keyword-gap", authenticate, analyzeKeywordGap);
router.post("/:id/completeness-score", authenticate, scoreResumeCompleteness);
router.post("/:id/bullet-impact", authenticate, analyzeBulletImpact);
router.post("/:id/section-balance", authenticate, analyzeSectionBalance);
router.post("/:id/keyword-heatmap", authenticate, getKeywordDensityHeatmap);
router.post("/:id/ats-checklist", authenticate, runAtsFormatChecklist);

export default router;
