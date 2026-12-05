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
import { aiLimiter } from "../middleware/rateLimiter";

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
router.post("/generate", aiLimiter, generateCoverLetter);
router.get("/list", getCoverLetters);
router.get("/statistics", getCoverLetterStatistics);

// -----------------------------------------------------------------------
// Single cover letter CRUD & per-letter analysis actions
// -----------------------------------------------------------------------
router.get("/:id", getCoverLetter);
router.patch("/:id", updateCoverLetter);
router.delete("/:id", deleteCoverLetter);
router.post("/:id/adjust-tone", aiLimiter, adjustTone);
router.get("/:id/specificity", scoreLetterSpecificity);
router.get("/:id/call-to-action", checkCallToAction);
router.get("/:id/length-constraints", checkLengthConstraints);
router.get("/:id/opening-hook", scoreOpeningHook);
router.get("/:id/readiness-score", getCoverLetterReadinessScore);

export default router;
