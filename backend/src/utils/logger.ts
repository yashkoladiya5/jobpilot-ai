import winston from "winston";
import { config } from "../config";

/**
 * Pre-configured Winston logger setup for standardizing application logs.
 * Supports different log formats based on the environment (dev vs prod).
 */
const levels = { error: 0, warn: 1, info: 2, http: 3, debug: 4 };
const level = config.nodeEnv === "development" ? "debug" : "warn";

/**
 * Keys whose values must never be written to logs in cleartext. Matching is
 * case-insensitive and substring-based so `accessToken`, `refresh_token`, and
 * `x-api-key` are all covered by their shorter stems.
 */
const SENSITIVE_KEY_PATTERNS = [
  "password",
  "passwd",
  "pwd",
  "token",
  "secret",
  "api_key",
  "apikey",
  "authorization",
  "cookie",
  "credential",
  "private_key",
  "privatekey",
  "passcode",
  "otp",
  "session",
  "jwt",
];

/** Longest string value kept verbatim in a log line before truncation. */
const MAX_LOG_STRING_LENGTH = 2000;

/**
 * Credential-shaped substrings that must be masked even inside free-form log
 * messages (error strings, URLs, headers) where there is no key to match on.
 */
const REDACTED_VALUE = "[redacted]";
const BEARER_PATTERN = /\b(Bearer)\s+[A-Za-z0-9._~+/=-]+/gi;
const JWT_PATTERN = /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*/g;
const SECRET_ASSIGNMENT_PATTERN =
  /\b(token|access_token|refresh_token|id_token|password|passwd|secret|api[_-]?key|apikey|authorization)\s*=\s*([^&\s,"']+)/gi;

/**
 * Masks token-like values embedded in a string so logs never persist a full
 * credential even when it arrived inside a URL or an error message.
 */
export const redactSensitiveText = (value: string): string =>
  value
    .replace(JWT_PATTERN, REDACTED_VALUE)
    .replace(BEARER_PATTERN, (_match, scheme: string) => `${scheme} ${REDACTED_VALUE}`)
    .replace(
      SECRET_ASSIGNMENT_PATTERN,
      (_match, key: string) => `${key}=${REDACTED_VALUE}`,
    );

const isSensitiveKey = (key: string): boolean => {
  const normalized = key.toLowerCase();
  return SENSITIVE_KEY_PATTERNS.some((pattern) => normalized.includes(pattern));
};

/** Truncates an oversized string so one payload cannot flood the log sink. */
const truncateLogString = (value: string): string =>
  value.length <= MAX_LOG_STRING_LENGTH
    ? value
    : `${value.slice(0, MAX_LOG_STRING_LENGTH)}…[truncated]`;

/** Recursively replaces credential-bearing values with a fixed redaction marker. */
const redactValue = (value: unknown, depth = 0): unknown => {
  if (depth > 6) return "[truncated]";
  if (typeof value === "string") {
    return truncateLogString(redactSensitiveText(value));
  }
  if (Array.isArray(value)) return value.map((item) => redactValue(item, depth + 1));
  if (value instanceof Date) return value.toISOString();
  if (value instanceof Error) {
    return {
      name: truncateLogString(value.name),
      message: truncateLogString(redactSensitiveText(value.message)),
    };
  }
  if (value && typeof value === "object") {
    const source = value as Record<string, unknown>;
    const result: Record<string, unknown> = {};
    for (const [key, nested] of Object.entries(source)) {
      result[key] = isSensitiveKey(key) ? "[redacted]" : redactValue(nested, depth + 1);
    }
    return result;
  }
  return value;
};

/**
 * Sanitizes a metadata object before it is serialized into a log line. Used by
 * global error handling, which may receive request bodies containing
 * credentials or auth headers.
 */
export const sanitizeLogMeta = (meta: Record<string, unknown>): Record<string, unknown> =>
  redactValue(meta) as Record<string, unknown>;

const format = winston.format.combine(
  winston.format.timestamp({ format: "YYYY-MM-DD HH:mm:ss.SSS" }), // Added milliseconds
  winston.format.errors({ stack: true }),
  winston.format.splat(), // Add support for string interpolation
  config.nodeEnv === "development"
    ? winston.format.combine(
        winston.format.colorize({ all: true }),
        winston.format.printf(({ timestamp, level, message, stack, ...meta }) => {
          const metaString = Object.keys(meta).length ? `\nMeta: ${JSON.stringify(meta)}` : '';
          return stack 
            ? `[${timestamp}] ${level}: ${message}${metaString}\n${stack}` 
            : `[${timestamp}] ${level}: ${message}${metaString}`;
        })
      )
    : winston.format.json(),
);

export const logger = winston.createLogger({
  level,
  levels,
  format,
  transports: [new winston.transports.Console()],
  // Tests should not print log noise; crashes must not take the process down.
  silent: config.nodeEnv === "test",
  exitOnError: false,
});

/** Logs a caught error with its stack when available, message otherwise. */
export const logCaughtError = (context: string, error: unknown, meta?: Record<string, unknown>): void => {
  const safeMeta = meta ? sanitizeLogMeta(meta) : undefined;
  if (error instanceof Error) {
    logger.error(`${context}: ${redactSensitiveText(error.message)}`, {
      ...(safeMeta ?? {}),
      stack: error.stack ? redactSensitiveText(error.stack) : error.stack,
    });
  } else {
    logger.error(`${context}: ${redactSensitiveText(String(error))}`, safeMeta);
  }
};
