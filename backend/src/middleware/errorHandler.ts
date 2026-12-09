import { Request, Response, NextFunction } from "express";
import { MulterError } from "multer";
import { Prisma } from "@prisma/client";
import { ApiError } from "../utils/ApiError";
import { config } from "../config";
import { logger } from "../utils/logger";

/**
 * Global error handling middleware for the Express application.
 * Catches ApiError instances, syntax errors, and Multer upload errors, formatting them consistently.
 */
export const errorHandler = (
  err: Error,
  _req: Request,
  res: Response,
  _next: NextFunction
): void => {
  // Once the response has started streaming nothing can be JSON-encoded on
  // top of it; delegate so Express can close the connection cleanly.
  if (res.headersSent) {
    _next(err);
    return;
  }

  const isApiError = err instanceof ApiError;
  // Log handled 5xx errors and all dev-mode errors here. Unhandled errors are
  // logged once at the end of the middleware; logging them here as well would
  // duplicate every unexpected failure.
  if (config.nodeEnv === "development" || (isApiError && err.statusCode >= 500)) {
    logger.error("Error:", err);
  }

  const sendError = (statusCode: number, message: string) => {
    res.status(statusCode).json({
      success: false,
      message,
      errors: null,
      data: null,
    });
  };

  // Intercept explicit API errors and format their payload
  if (err instanceof ApiError) {
    sendError(err.statusCode, err.message);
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
    if (err.code === "P2025") {
      sendError(404, "The requested resource does not exist.");
      return;
    }
    if (err.code === "P2002") {
      sendError(409, "A record with these details already exists.");
      return;
    }
    if (err.code === "P2003") {
      sendError(400, "The operation violates a data relation constraint.");
      return;
    }
    if (err.code === "P2000") {
      sendError(400, "One of the submitted values is too long.");
      return;
    }
    logger.warn(`[Prisma Error] code=${err.code}: ${err.message}`);
  }

  if (err.name === 'JsonWebTokenError') {
    sendError(401, "Invalid or malformed authentication token provided.");
    return;
  }

  if (err.name === 'TokenExpiredError') {
    sendError(401, "Authentication token has expired. Please log in again.");
    return;
  }

  if (err instanceof URIError) {
    sendError(400, "The request contained malformed characters.");
    return;
  }

  if (err.name === 'ValidationError') {
    sendError(400, "Validation Error: " + err.message);
    return;
  }

  if (err instanceof MulterError) {
    const message =
      err.code === "LIMIT_FILE_SIZE"
        ? `File too large. Maximum size is ${config.maxFileSizeMb}MB.`
        : err.code === "LIMIT_UNEXPECTED_FILE"
          ? `Unexpected upload field "${err.field ?? "unknown"}". Upload resumes via the "resume" field.`
          : err.code === "LIMIT_FILE_COUNT"
            ? "Too many files uploaded at once."
            : err.message;
    logger.warn(`[Upload Error] ${err.code}: ${err.message}`);
    sendError(400, message);
    return;
  }

  // Oversized bodies from express.json/express.urlencoded surface as body-parser
  // HttpError with type 'entity.too.large' (non-ApiError); return 413 not 500.
  if ((err as { type?: string }).type === 'entity.too.large') {
    sendError(413, "Request body is too large. Maximum allowed size is 10MB.");
    return;
  }

  // Enhanced unhandled error logging
  logger.error(`[Unhandled Error] ${err.name}: ${err.message}`, { stack: err.stack });

  sendError(500, "Internal Server Error");
};
