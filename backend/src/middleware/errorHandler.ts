import { randomUUID } from "node:crypto";
import { Request, Response, NextFunction } from "express";
import { MulterError } from "multer";
import { Prisma } from "@prisma/client";
import { ZodError } from "zod";
import { ApiError } from "../utils/ApiError";
import { config } from "../config";
import { logger, sanitizeLogMeta } from "../utils/logger";
import { errorEnvelope } from "../utils/envelope";
import { networkFailureFor } from "../utils/errorMapping";
import { applyNoStore } from "../utils/cache";
import { formatZodIssues } from "./validate";

const REQUEST_ID_HEADER = "x-request-id";
const REQUEST_ID_PATTERN = /^[A-Za-z0-9._:-]{1,128}$/;

const PRISMA_ERRORS: Readonly<
  Record<string, { statusCode: number; message: string }>
> = {
  P2000: { statusCode: 400, message: "One of the submitted values is too long." },
  P2001: { statusCode: 404, message: "The requested record does not exist." },
  P2002: { statusCode: 409, message: "A record with these details already exists." },
  P2003: { statusCode: 400, message: "The operation violates a data relation constraint." },
  P2011: { statusCode: 400, message: "A required value was missing." },
  P2012: { statusCode: 400, message: "A required value was missing." },
  P2014: { statusCode: 400, message: "The change would violate a required relation." },
  P2023: { statusCode: 400, message: "The request contained an inconsistent value." },
  P2024: { statusCode: 503, message: "The service is temporarily unavailable. Please try again." },
  P2025: { statusCode: 404, message: "The requested resource does not exist." },
  P2034: { statusCode: 409, message: "The operation conflicted with another change. Please retry." },
};

const correlationIdFor = (req: Request): string => {
  const incoming = req.get(REQUEST_ID_HEADER);
  return incoming && REQUEST_ID_PATTERN.test(incoming) ? incoming : randomUUID();
};

/**
 * Log-safe request path: query strings are dropped and control bytes are
 * stripped so a crafted URL cannot forge log lines or bloat log entries.
 */
const safePath = (req: Request): string =>
  (req.originalUrl || req.url || "")
    .split("?")[0]
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .slice(0, 200);

/**
 * Global error handling middleware for the Express application.
 * Catches ApiError instances, Zod/Prisma failures, syntax errors, and Multer
 * upload errors, formatting them into the standard envelope with a correlation id.
 */
export const errorHandler = (
  err: Error,
  req: Request,
  res: Response,
  next: NextFunction,
): void => {
  // Once the response has started streaming nothing can be JSON-encoded on
  // top of it; delegate so Express can close the connection cleanly.
  if (res.headersSent) {
    next(err);
    return;
  }

  const requestId = correlationIdFor(req);
  if (!res.getHeader(REQUEST_ID_HEADER)) {
    res.setHeader(REQUEST_ID_HEADER, requestId);
  }
  // Error envelopes can carry user-specific detail and vary by Authorization,
  // so they must never be cached by a shared proxy. This matches the no-store
  // headers the validation and rate-limit rejections already send.
  applyNoStore(res);

  const isProduction = config.nodeEnv === "production";
  const context = sanitizeLogMeta({
    requestId,
    method: req.method,
    path: safePath(req),
  });

  const sendError = (
    statusCode: number,
    message: string,
    errors: unknown = null,
    meta: unknown = null,
  ): void => {
    const safeMessage =
      isProduction && statusCode >= 500 ? "Internal Server Error" : message;
    res.status(statusCode).json(
      errorEnvelope(safeMessage, errors, meta, requestId),
    );
  };

  const isApiError = err instanceof ApiError;
  // Log handled 5xx errors and all dev-mode errors here. Unhandled errors are
  // logged once at the end of the middleware; logging them here as well would
  // duplicate every unexpected failure.
  if (config.nodeEnv === "development" || (isApiError && err.statusCode >= 500)) {
    logger.error(`[${requestId}] ${err.name}: ${err.message}`, {
      ...context,
      stack: err.stack,
    });
  }

  if (isApiError) {
    if (err.retryAfterSeconds !== null) {
      res.setHeader("Retry-After", String(err.retryAfterSeconds));
    }
    sendError(err.statusCode, err.message);
    return;
  }

  if (err instanceof ZodError) {
    const { errors, totalIssues } = formatZodIssues(err);
    logger.warn(`[${requestId}] Validation error`, { ...context, totalIssues });
    sendError(
      400,
      "Validation failed",
      errors,
      totalIssues > errors.length ? { truncated: true, totalIssues } : null,
    );
    return;
  }

  // Body-parser tags malformed-JSON bodies with type 'entity.parse.failed'.
  // Other SyntaxErrors (e.g. from application code) indicate a server bug and
  // must not be misreported as a client-side 400 — let them fall through to the
  // 500 handler so they reach the error logger.
  if (
    err instanceof SyntaxError &&
    (err as { type?: string }).type === "entity.parse.failed"
  ) {
    sendError(400, "Invalid JSON format in the request body. Please verify the syntax.");
    return;
  }

  // Map common Prisma known-request errors to proper client-facing statuses
  // instead of leaking a generic 500 for missing rows or constraint clashes.
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    const mapped = PRISMA_ERRORS[err.code];
    logger.warn(`[${requestId}] Prisma error ${err.code}`, {
      ...context,
      code: err.code,
      prismaMeta: sanitizeLogMeta({ meta: err.meta ?? null }).meta,
    });
    if (mapped) {
      // Temporary database unavailability gets the same Retry-After hint as
      // other retryable 5xx responses so clients back off consistently.
      if (mapped.statusCode === 503) {
        res.setHeader("Retry-After", "10");
      }
      sendError(mapped.statusCode, mapped.message);
      return;
    }
  }

  if (err instanceof Prisma.PrismaClientValidationError) {
    logger.warn(`[${requestId}] Prisma validation error`, context);
    sendError(400, "Invalid request data.");
    return;
  }

  if (err instanceof Prisma.PrismaClientInitializationError) {
    logger.error(`[${requestId}] Database initialization error`, {
      ...context,
      stack: err.stack,
    });
    sendError(503, "The service is temporarily unavailable. Please try again later.");
    return;
  }

  if (err.name === "JsonWebTokenError" || err.name === "NotBeforeError") {
    sendError(401, "Invalid or malformed authentication token provided.");
    return;
  }

  if (err.name === "TokenExpiredError") {
    sendError(401, "Authentication token has expired. Please log in again.");
    return;
  }

  if (err instanceof URIError) {
    sendError(400, "The request contained malformed characters.");
    return;
  }

  if (err.name === "ValidationError") {
    sendError(400, "Validation failed.");
    return;
  }

  if (err instanceof MulterError) {
    const isTooLarge =
      err.code === "LIMIT_FILE_SIZE" || err.code === "LIMIT_FIELD_VALUE";
    const message =
      err.code === "LIMIT_FILE_SIZE"
        ? `File too large. Maximum size is ${config.maxFileSizeMb}MB.`
        : err.code === "LIMIT_UNEXPECTED_FILE"
          ? `Unexpected upload field "${err.field ?? "unknown"}". Upload resumes via the "resume" field.`
          : err.code === "LIMIT_FILE_COUNT"
            ? "Too many files uploaded at once."
            : err.message;
    logger.warn(`[${requestId}] Upload error ${err.code}`, context);
    sendError(isTooLarge ? 413 : 400, message);
    return;
  }

  // Oversized bodies from express.json/express.urlencoded surface as body-parser
  // HttpError with type 'entity.too.large' (non-ApiError); return 413 not 500.
  if ((err as { type?: string }).type === "entity.too.large") {
    sendError(413, `Request body is too large. Maximum allowed size is ${config.jsonBodyLimitMb}MB.`);
    return;
  }

  // Socket/DNS failures against a dependency arrive as system errors with a
  // Node `code`. Report them as retryable 503s instead of a generic 500 so
  // clients back off correctly and on-call does not chase a phantom bug.
  const networkFailure = networkFailureFor(err);
  if (networkFailure) {
    logger.error(`[${requestId}] Network failure ${networkFailure.code}`, {
      ...context,
      stack: err.stack,
    });
    // The message tells the client to retry "shortly"; Retry-After gives it an
    // actual delay instead of guessing (10s matches the other 5xx hints).
    res.setHeader("Retry-After", "10");
    sendError(503, networkFailure.message);
    return;
  }

  logger.error(`[${requestId}] Unhandled error: ${err.name}: ${err.message}`, {
    ...context,
    stack: err.stack,
  });

  sendError(500, "Internal Server Error");
};
