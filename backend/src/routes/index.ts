import { Router } from "express";
import authRoutes from "./auth.routes";
import jobRoutes from "./job.routes";
import resumeRoutes from "./resume.routes";
import dashboardRoutes from "./dashboard.routes";
import aiRoutes from "./ai.routes";
import coverLetterRoutes from "./cover-letter.routes";
import analyticsRoutes from "./analytics.routes";

// Main router instance that aggregates all feature-specific routes.
// More specific prefixes are mounted before their broader counterparts so
// they can never be shadowed: /ai/cover-letter is registered before /ai.
const router = Router();

router.use("/auth", authRoutes);
router.use("/jobs", jobRoutes);
router.use("/resumes", resumeRoutes);
router.use("/dashboard", dashboardRoutes);
router.use("/ai/cover-letter", coverLetterRoutes);
router.use("/ai", aiRoutes);
router.use("/analytics", analyticsRoutes);

export { router as routes };
