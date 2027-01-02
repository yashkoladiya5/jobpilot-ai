import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import { Request } from "express";
import { applyNoStore } from "../utils/cache";

interface RateLimitConfig {
  windowMs: number;
  max: number;
  message: string;
  /** Do not count successful (2xx) requests against the limit. */
  skipSuccessfulRequests?: boolean;
}

/**
 * Prefer per-user quotas once authenticated, falling back to normalized IPs.
 * Keys are namespaced so a user id can never collide with an IP bucket, and
 * blank ids fall back to the IP instead of sharing a single empty-user quota.
 */
const MAX_QUOTA_KEY_LENGTH = 128;

const quotaKey = (req: Request): string => {
  const rawUserId = (req as Request & { user?: { id?: unknown } }).user?.id;
  const userId =
    typeof rawUserId === "string"
      ? rawUserId.trim().slice(0, MAX_QUOTA_KEY_LENGTH)
      : "";
  if (userId) return `user:${userId}`;
  const rawIp = req.ip;
  const ip = typeof rawIp === "string" && rawIp.trim() ? rawIp.trim() : "unknown";
  return `ip:${ipKeyGenerator(ip)}`;
};

const createLimiter = ({
  windowMs,
  max,
  message,
  skipSuccessfulRequests = false,
}: RateLimitConfig) =>
  rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests,
    keyGenerator: quotaKey,
    // CORS preflight requests are browser-generated and health/readiness probes
    // come from load balancers/monitors — neither is user traffic, so neither
    // may consume a quota or trigger a 429 that real requests then inherit.
    skip: (req) =>
      req.method === "OPTIONS" ||
      req.path === "/health" ||
      req.path === "/ready",
    message: { success: false, message, errors: null, meta: null, data: null },
    // Keep a rejection response consistent with the rest of the error
    // envelope, including no-store and a Retry-After hint so clients know
    // exactly how long to wait instead of retrying immediately.
    handler: (_req, res, _next, options) => {
      applyNoStore(res);
      const windowMs = (options as { windowMs?: unknown }).windowMs;
      const retryAfterSeconds =
        typeof windowMs === "number"
          ? retryAfterSecondsForWindow(windowMs)
          : 60;
      res.setHeader("Retry-After", String(retryAfterSeconds));
      res.status(options.statusCode).json(options.message);
    },
  });

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

/**
 * Central table of every quota the API enforces. Keeping the numbers here
 * makes limits auditable at a glance and lets the same values drive user-facing
 * copy ("try again after an hour") without drift.
 */
/** Whole-second Retry-After hint for a rate-limit window (defaults to 60s). */
export const retryAfterSecondsForWindow = (windowMs: number): number =>
  Number.isFinite(windowMs) && windowMs > 0
    ? Math.max(1, Math.ceil(windowMs / 1000))
    : 60;

export const RATE_LIMITS = {
  auth: {
    windowMs: 15 * MINUTE,
    max: 10,
    message: "Too many attempts. Please try again after 15 minutes.",
    skipSuccessfulRequests: true,
  },
  api: {
    windowMs: 15 * MINUTE,
    max: 100,
    message: "Too many requests. Please try again later.",
  },
  upload: {
    windowMs: HOUR,
    max: 20,
    message: "Upload limit exceeded. Please try again after an hour.",
  },
  ai: {
    windowMs: HOUR,
    max: 50,
    message: "AI processing limit exceeded. Please wait before analyzing again.",
  },
} satisfies Record<string, RateLimitConfig>;

/**
 * Limits the number of authentication attempts to prevent brute-force attacks.
 * Successful logins/registrations are not counted, so legitimate users are
 * never locked out while repeated failures escalate quickly.
 */
export const authLimiter = createLimiter(RATE_LIMITS.auth);

export const apiLimiter = createLimiter(RATE_LIMITS.api);

export const uploadLimiter = createLimiter(RATE_LIMITS.upload);

export const aiLimiter = createLimiter(RATE_LIMITS.ai);
