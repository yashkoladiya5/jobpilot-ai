import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import { Request } from "express";

interface RateLimitConfig {
  windowMs: number;
  max: number;
  message: string;
  /** Do not count successful (2xx) requests against the limit. */
  skipSuccessfulRequests?: boolean;
}

/** Prefer per-user quotas once authenticated, falling back to normalized IPs. */
const quotaKey = (req: Request): string => {
  const userId = (req as Request & { user?: { id?: string } }).user?.id;
  return userId ?? ipKeyGenerator(req.ip ?? "unknown");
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
    // CORS preflight requests are browser-generated and must never consume a
    // user's quota or trigger a 429 that the real request then inherits.
    skip: (req) => req.method === "OPTIONS",
    message: { success: false, message, errors: null, data: null },
  });

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

/**
 * Central table of every quota the API enforces. Keeping the numbers here
 * makes limits auditable at a glance and lets the same values drive user-facing
 * copy ("try again after an hour") without drift.
 */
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
