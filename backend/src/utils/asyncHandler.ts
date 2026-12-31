import { Request, Response, NextFunction } from "express";
import { logger } from "./logger";
import { ApiError } from "./ApiError";

/** Handler duration (ms) above which a request is logged as slow. */
const SLOW_REQUEST_THRESHOLD_MS = 2000;

/**
 * Log-safe request path: strips the query string (which may carry tokens or
 * search terms), removes control characters, and bounds the length.
 */
const safeRequestPath = (req: Request): string => {
  const method = req.method || "?";
  const [path] = (req.originalUrl || req.url || "").split("?");
  return `${method} ${path}`
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .slice(0, 200);
};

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
          logger.warn(`[AsyncHandler] Slow request ${safeRequestPath(req)} took ${elapsedMs}ms`);
        }
      })
      .catch((err) => {
        const isClientError = err instanceof ApiError && err.isClientError;
        if (logErrors || !isClientError) {
          const elapsedMs = Date.now() - startedAt;
          logger.error(
            `[AsyncHandler] ${safeRequestPath(req)} failed after ${elapsedMs}ms`,
            err,
          );
        }
        next(err);
      });
  };
