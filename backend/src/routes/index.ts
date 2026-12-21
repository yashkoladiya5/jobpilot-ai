import { Router } from "express";
import { errorEnvelope } from "../utils/envelope";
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

// Conservative headers for every API response. These are cheap, safe for JSON
// only endpoints, and mitigate MIME sniffing plus referrer leakage.
router.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  // A JSON API never needs to be framed, sniffed, or granted device access.
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("X-Permitted-Cross-Domain-Policies", "none");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  // API payloads are per-user and must never be stored by shared caches.
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Vary", "Authorization");
  next();
});

// Lightweight liveness probe for load balancers and the mobile app, kept
// unauthenticated and dependency-free so it never touches the database.
router.get("/health", (_req, res) => {
  // Health responses must never be cached by proxies or service workers.
  res.setHeader("Cache-Control", "no-store, max-age=0");
  res.status(200).json({
    success: true,
    message: "Service is healthy",
    data: {
      status: "ok",
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    },
  });
});

router.use("/auth", authRoutes);
router.use("/jobs", jobRoutes);
router.use("/resumes", resumeRoutes);
router.use("/dashboard", dashboardRoutes);
router.use("/ai/cover-letter", coverLetterRoutes);
router.use("/ai", aiRoutes);
router.use("/analytics", analyticsRoutes);

// Unknown API paths must return a JSON 404 (not an HTML express default) so
// mobile clients can parse the error envelope consistently.
router.use((_req, res) => {
  res.status(404).json(
    errorEnvelope("The requested API endpoint does not exist."),
  );
});

export { router as routes };
