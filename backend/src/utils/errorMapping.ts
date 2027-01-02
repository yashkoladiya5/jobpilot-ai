import { ApiError } from "./ApiError";

/**
 * Suggestions for a client that received an `ApiError`, derived from the
 * status code so every endpoint returns consistent `Retry-After` semantics.
 */
export interface ErrorRetryHints {
  retryable: boolean;
  retryAfterSeconds: number | null;
}

/**
 * Builds retry hints from an error. Honours an explicit `Retry-After` the
 * caller already computed (e.g. from a rate limiter header), otherwise falls
 * back to the ApiError's own back-off suggestion.
 */
export const retryHintsFor = (
  error: ApiError,
  retryAfterSeconds?: number
): ErrorRetryHints => {
  const backoff =
    typeof retryAfterSeconds === "number" &&
    Number.isFinite(retryAfterSeconds) &&
    retryAfterSeconds >= 0
      ? Math.floor(retryAfterSeconds)
      : error.retryAfterSeconds;
  return { retryable: error.isRetryable, retryAfterSeconds: backoff ?? null };
};

/**
 * Maps a thrown value to the HTTP status the error handler will send, without
 * mutating the error. Useful for metrics and logging before the response is
 * written. Framework errors (e.g. body-parser HttpError) expose a numeric
 * `status`/`statusCode` and are mapped when it is a valid HTTP error range.
 */
export const statusCodeFor = (error: unknown): number => {
  if (error instanceof ApiError) return error.statusCode;
  if (error && typeof error === "object") {
    const candidate = error as { status?: unknown; statusCode?: unknown };
    for (const value of [candidate.statusCode, candidate.status]) {
      if (
        typeof value === "number" &&
        Number.isInteger(value) &&
        value >= 400 &&
        value <= 599
      ) {
        return value;
      }
    }
    // Keep metrics/logging aligned with the error handler, which turns
    // recognized socket/DNS failures into retryable 503 responses.
    if (networkFailureFor(error)) return 503;
  }
  return 500;
};

/** True for statuses where retrying the same request could reasonably succeed. */
export const isRetryableStatus = (statusCode: number): boolean =>
  statusCode === 408 || statusCode === 429 || (statusCode >= 500 && statusCode < 600);

/**
 * Serializes retry hints as an HTTP `Retry-After` header value, or null when
 * the error is not retryable or has no back-off hint.
 */
export const retryAfterHeaderValue = (
  error: ApiError,
  retryAfterSeconds?: number,
): string | null => {
  const hints = retryHintsFor(error, retryAfterSeconds);
  if (!hints.retryable || hints.retryAfterSeconds === null) return null;
  return String(hints.retryAfterSeconds);
};

/** Node system error codes that mean a dependency could not be reached. */
const NETWORK_ERROR_CODES = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "ETIMEDOUT",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "EAI_AGAIN",
]);

/** Client-facing description of a failed dependency call. */
export interface NetworkFailure {
  code: string;
  message: string;
}

/**
 * Recognizes system-level network failures (database sockets, DNS, timeouts)
 * carried as Node `code` properties. These are transient infrastructure
 * problems, not application bugs, so they warrant a retryable 5xx rather than
 * the generic 500. Returns null for every other error.
 */
export const networkFailureFor = (error: unknown): NetworkFailure | null => {
  if (!error || typeof error !== "object") return null;
  const code = (error as { code?: unknown }).code;
  if (typeof code !== "string" || !NETWORK_ERROR_CODES.has(code)) return null;
  return {
    code,
    message: "A dependent service is unreachable. Please try again shortly.",
  };
};
