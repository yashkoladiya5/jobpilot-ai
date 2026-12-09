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

/**
 * Limits the number of authentication attempts to prevent brute-force attacks.
 * Successful logins/registrations are not counted, so legitimate users are
 * never locked out while repeated failures escalate quickly.
 */
export const authLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: "Too many attempts. Please try again after 15 minutes.",
  skipSuccessfulRequests: true,
});

export const apiLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 100,
  message: "Too many requests. Please try again later.",
});

export const uploadLimiter = createLimiter({
  windowMs: 60 * 60 * 1000, // 1 hour window
  max: 20, // limit each IP to 20 uploads per hour
  message: "Upload limit exceeded. Please try again after an hour.",
});

export const aiLimiter = createLimiter({
  windowMs: 60 * 60 * 1000, // 1 hour window
  max: 50, // limit each IP to 50 AI requests per hour
  message: "AI processing limit exceeded. Please wait before analyzing again.",
});
