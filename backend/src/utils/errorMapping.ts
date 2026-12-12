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
 * written.
 */
export const statusCodeFor = (error: unknown): number => {
  if (error instanceof ApiError) return error.statusCode;
  return 500;
};
