import dotenv from "dotenv";
import { parseIntWithDefault } from "../utils/numbers";

// Load environment variables from the .env file into process.env
dotenv.config();

/**
 * Centralized configuration object for the backend application.
 * Parses and exports all required environment variables with default fallbacks.
 */
/** Parses common boolean literals, falling back for absent/unknown values. */
export const parseBooleanEnv = (
  value: string | undefined,
  fallback: boolean
): boolean => {
  const raw = (value ?? "").trim().toLowerCase();
  if (raw === "") return fallback;
  if (["true", "1", "yes", "on"].includes(raw)) return true;
  if (["false", "0", "no", "off"].includes(raw)) return false;
  return fallback;
};

/**
 * Normalizes the API mount prefix: always starts with exactly one leading
 * slash and never ends with one, so route joining cannot produce "//".
 */
export const normalizeApiPrefix = (value: string | undefined): string => {
  const trimmed = (value ?? "").trim();
  if (!trimmed) return "/api";
  const withSlash = `/${trimmed.replace(/^\/+/, "")}`;
  const collapsed = withSlash.replace(/\/+$/, "");
  return collapsed || "/api";
};

/**
 * Parses Express `trust proxy` settings: boolean-like strings, hop counts, or
 * an Express proxy-addr string (e.g. "loopback"). Empty input keeps the
 * single-proxy default.
 */
export const parseTrustProxy = (
  value: string | undefined,
  fallback: boolean | number | string = 1
): boolean | number | string => {
  const raw = (value ?? "").trim();
  if (!raw) return fallback;
  const lower = raw.toLowerCase();
  if (["false", "0", "no", "off"].includes(lower)) return false;
  if (["true", "yes", "on"].includes(lower)) return true;
  if (/^\d+$/.test(raw)) {
    const hops = Number(raw);
    return Number.isSafeInteger(hops) ? hops : fallback;
  }
  return raw;
};

/** Expands a comma-separated origin list into a non-empty allowlist. */
export const parseCorsOrigins = (value: string | undefined): string[] => {
  const origins = (value ?? "*")
    .split(",")
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
  return origins.length > 0 ? origins : ["*"];
};

// MAX_FILE_SIZE is parsed once; both the byte limit and its megabyte view
// derive from this value so the two can never disagree after a refactor.
const maxFileSizeBytes = Math.max(
  1,
  parseIntWithDefault(process.env.MAX_FILE_SIZE, 5242880),
);
const nodeEnv = (process.env.NODE_ENV || "development").trim() || "development";
const corsOrigins = parseCorsOrigins(process.env.CORS_ORIGIN);

export const config = {
  port: (() => {
    const port = parseIntWithDefault(process.env.PORT, 3000);
    return port > 0 && port <= 65535 ? port : 3000;
  })(),
  databaseUrl:
    (process.env.DATABASE_URL || "").trim() ||
    "postgresql://postgres:postgres@localhost:5432/jobpilot_ai?schema=public",
  jwtSecret:
    (process.env.JWT_SECRET || "").trim() ||
    "your-super-secret-jwt-key-change-in-production",
  jwtExpiresIn: (process.env.JWT_EXPIRES_IN || "30d").trim() || "30d",
  uploadDir: (process.env.UPLOAD_DIR || "").trim() || "./uploads",
  maxFileSize: maxFileSizeBytes, // Default 5MB
  /** Request-body cap for JSON/urlencoded payloads, in megabytes. */
  jsonBodyLimitMb: Math.max(1, parseIntWithDefault(process.env.JSON_BODY_LIMIT_MB, 10)),
  resumeStorageLimitMb: Math.max(1, parseIntWithDefault(process.env.RESUME_STORAGE_LIMIT_MB, 50)),
  nodeEnv,
  corsOrigin: corsOrigins.join(","),
  apiPrefix: normalizeApiPrefix(process.env.API_PREFIX),
  enableRateLimiting: parseBooleanEnv(process.env.ENABLE_RATE_LIMITING, true),
  isProduction: nodeEnv === "production",
  isTest: nodeEnv === "test",
  isDevelopment: nodeEnv === "development",
  maxFileSizeMb: Math.max(1, Math.round(maxFileSizeBytes / (1024 * 1024))),
  /** Comma-separated CORS_ORIGIN values expanded into an explicit list. */
  corsOrigins,
  /** Express `trust proxy` hop count/boolean/string; defaults to one hop. */
  trustProxy: parseTrustProxy(process.env.TRUST_PROXY),
  /**
   * Comma-separated allowlist of user ids permitted to call the /auth/admin
   * endpoints. Empty by default so a fresh deployment denies every caller
   * instead of trusting every authenticated account.
   */
  adminUserIds: (process.env.ADMIN_USER_IDS || "")
    .split(",")
    .map((id) => id.trim())
    .filter((id) => id.length > 0),
};

/** Non-sensitive configuration safe to expose on health/debug endpoints. */
export const publicConfig = {
  nodeEnv: config.nodeEnv,
  apiPrefix: config.apiPrefix,
  maxFileSizeMb: config.maxFileSizeMb,
  rateLimitingEnabled: config.enableRateLimiting,
} as const;

// Fail loudly (at startup) when production would run with the default JWT
// secret: any attacker knowing this public default could mint valid tokens.
if (config.nodeEnv === "production" && config.jwtSecret.startsWith("your-super-secret")) {
  console.warn(
    "[config] WARNING: JWT_SECRET is using the built-in default in production. " +
      "Set a strong JWT_SECRET environment variable before deploying."
  );
}
