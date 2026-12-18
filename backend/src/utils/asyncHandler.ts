import { Request, Response, NextFunction } from "express";
import { logger } from "./logger";
import { ApiError } from "./ApiError";

/** Handler duration (ms) above which a request is logged as slow. */
const SLOW_REQUEST_THRESHOLD_MS = 2000;

/**
 * Wraps asynchronous Express middleware and route handlers to catch promise
 * rejections and forward them to the global error handler via next().
 *
 * Client errors (4xx ApiError) are silent by default; unexpected failures
 * are logged with the request path regardless of the logErrors flag so
 * 5xx incidents are never invisible.
 */
export const asyncHandler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<void>, logErrors: boolean = false) =>
  (req: Request, res: Response, next: NextFunction): void => {
    const startedAt = Date.now();
    // Invoke the handler inside the promise chain so a synchronous throw is
    // captured by `.catch` and forwarded to the error middleware instead of
    // escaping the wrapper (async functions already turn throws into
    // rejections, but plain functions passed to asyncHandler do not).
    Promise.resolve()
      .then(() => fn(req, res, next))
      .then(() => {
        // Surface slow handlers so latency regressions are visible in logs.
        const elapsedMs = Date.now() - startedAt;
        if (elapsedMs > SLOW_REQUEST_THRESHOLD_MS) {
          logger.warn(`[AsyncHandler] Slow request ${req.method} ${req.originalUrl} took ${elapsedMs}ms`);
        }
      })
      .catch((err) => {
        const isClientError = err instanceof ApiError && err.isClientError;
        if (logErrors || !isClientError) {
          const elapsedMs = Date.now() - startedAt;
          logger.error(
            `[AsyncHandler] ${req.method} ${req.originalUrl} failed after ${elapsedMs}ms`,
            err,
          );
        }
        next(err);
      });
  };
