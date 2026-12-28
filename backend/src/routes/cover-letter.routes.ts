import { Router } from "express";
import {
  generateCoverLetter,
  getCoverLetter,
  getCoverLetters,
  updateCoverLetter,
  deleteCoverLetter,
  adjustTone,
  scoreLetterSpecificity,
  checkCallToAction,
  checkLengthConstraints,
  scoreOpeningHook,
  getCoverLetterStatistics,
  getCoverLetterReadinessScore,
} from "../controllers/cover-letter.controller";
import { authenticate } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { aiLimiter } from "../middleware/rateLimiter";
import {
  adjustToneSchema,
  coverLetterIdParamSchema,
  coverLetterListQuerySchema,
  generateCoverLetterSchema,
  updateCoverLetterSchema,
} from "../validators/cover-letter.validator";

/**
 * Express router for cover letter endpoints.
 * Handles generation and retrieval of AI-crafted cover letters.
 *
 * Route ordering matters: static literal GET paths (/list, /statistics)
 * are registered before the dynamic /:id route so they can never be
 * shadowed by it.
 */
const router = Router();

router.use(authenticate);

// -----------------------------------------------------------------------
// Generation & collection-level endpoints (static paths)
// -----------------------------------------------------------------------
router.post(
  "/generate",
  aiLimiter,
  validate(generateCoverLetterSchema),
  generateCoverLetter
);
router.get("/list", validate(coverLetterListQuerySchema), getCoverLetters);
router.get("/statistics", getCoverLetterStatistics);

// -----------------------------------------------------------------------
// Single cover letter CRUD & per-letter analysis actions
// -----------------------------------------------------------------------
router.get("/:id", validate(coverLetterIdParamSchema), getCoverLetter);
router.patch(
  "/:id",
  validate(coverLetterIdParamSchema),
  validate(updateCoverLetterSchema),
  updateCoverLetter
);
router.delete("/:id", validate(coverLetterIdParamSchema), deleteCoverLetter);
router.post(
  "/:id/adjust-tone",
  aiLimiter,
  validate(coverLetterIdParamSchema),
  validate(adjustToneSchema),
  adjustTone
);
router.get(
  "/:id/specificity",
  validate(coverLetterIdParamSchema),
  scoreLetterSpecificity
);
router.get(
  "/:id/call-to-action",
  validate(coverLetterIdParamSchema),
  checkCallToAction
);
router.get(
  "/:id/length-constraints",
  validate(coverLetterIdParamSchema),
  checkLengthConstraints
);
router.get(
  "/:id/opening-hook",
  validate(coverLetterIdParamSchema),
  scoreOpeningHook
);
router.get(
  "/:id/readiness-score",
  validate(coverLetterIdParamSchema),
  getCoverLetterReadinessScore
);

export default router;
