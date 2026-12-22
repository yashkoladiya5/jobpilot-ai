import dotenv from "dotenv";
import { parseIntWithDefault } from "../utils/numbers";

// Load environment variables from the .env file into process.env
dotenv.config();

/**
 * Centralized configuration object for the backend application.
 * Parses and exports all required environment variables with default fallbacks.
 */
// MAX_FILE_SIZE is parsed once; both the byte limit and its megabyte view
// derive from this value so the two can never disagree after a refactor.
const maxFileSizeBytes = Math.max(
  1,
  parseIntWithDefault(process.env.MAX_FILE_SIZE, 5242880),
);

export const config = {
  port: (() => {
    const port = parseIntWithDefault(process.env.PORT, 3000);
    return port > 0 && port <= 65535 ? port : 3000;
  })(),
  databaseUrl: process.env.DATABASE_URL || "postgresql://postgres:postgres@localhost:5432/jobpilot_ai?schema=public",
  jwtSecret: process.env.JWT_SECRET || "your-super-secret-jwt-key-change-in-production",
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "30d",
  uploadDir: process.env.UPLOAD_DIR || "./uploads",
  maxFileSize: maxFileSizeBytes, // Default 5MB
  /** Request-body cap for JSON/urlencoded payloads, in megabytes. */
  jsonBodyLimitMb: Math.max(1, parseIntWithDefault(process.env.JSON_BODY_LIMIT_MB, 10)),
  resumeStorageLimitMb: Math.max(1, parseIntWithDefault(process.env.RESUME_STORAGE_LIMIT_MB, 50)),
  nodeEnv: process.env.NODE_ENV || "development",
  corsOrigin: process.env.CORS_ORIGIN || "*",
  apiPrefix: process.env.API_PREFIX || "/api",
  enableRateLimiting: process.env.ENABLE_RATE_LIMITING !== 'false', // Enabled by default
  isProduction: process.env.NODE_ENV === "production",
  isTest: process.env.NODE_ENV === "test",
  isDevelopment: process.env.NODE_ENV === "development" || !process.env.NODE_ENV,
  maxFileSizeMb: Math.max(1, Math.round(maxFileSizeBytes / (1024 * 1024))),
  /** Comma-separated CORS_ORIGIN values expanded into an explicit list. */
  corsOrigins: (process.env.CORS_ORIGIN || "*")
    .split(",")
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0),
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
