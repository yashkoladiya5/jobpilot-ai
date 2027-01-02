import multer from "multer";
import fs from "fs";
import { v4 as uuidv4 } from "uuid";
import { config } from "../config";
import { ApiError } from "../utils/ApiError";
import { logger } from "../utils/logger";
import { isAllowedResumeFile, resumeExtensionOf } from "../utils/mime";

// The upload destination must exist before multer writes the first file;
// a missing directory would otherwise surface as an unhandled runtime error.
fs.mkdirSync(config.uploadDir, { recursive: true });

/**
 * Builds the stored filename for an uploaded resume: a UUID plus a short,
 * sanitized extension. Exported for tests; never trust the client filename
 * (it may contain path separators, unicode tricks, or extra dots).
 */
export const buildStoredFilename = (originalname: string): string => {
  const ext = resumeExtensionOf(originalname)
    .replace(/[^.a-z0-9]/g, "")
    .slice(0, 10);
  return `${uuidv4()}${ext}`;
};

/**
 * Bounds and strips C0/C1 control characters from client-supplied metadata.
 * Truncation counts Unicode code points so a multi-byte character can never be
 * cut into a lone surrogate that corrupts logs.
 */
const sanitizeClientField = (value: unknown, maxLength: number): string =>
  Array.from(
    String(value ?? "").replace(/[\u0000-\u001f\u007f-\u009f]/g, "")
  )
    .slice(0, maxLength)
    .join("");

/**
 * Multer file filter: accepts only the resume allowlist and rejects everything
 * else with a 400. Exported for tests.
 */
export const resumeFileFilter = (
  _req: Express.Request,
  file: Express.Multer.File,
  cb: multer.FileFilterCallback
) => {
  if (isAllowedResumeFile(file.mimetype, file.originalname)) {
    cb(null, true);
    return;
  }
  // Log only a bounded, printable form of every client-supplied field so a
  // hostile upload cannot forge log lines through the name, mime type, or
  // extension, or bloat the log file.
  const safeName = sanitizeClientField(file.originalname, 120);
  const safeMime = sanitizeClientField(file.mimetype, 120) || "unknown";
  const ext = sanitizeClientField(resumeExtensionOf(file.originalname), 20);
  logger.warn(
    `[Upload] Rejected file: ${safeName} (${safeMime}${ext ? `, ext ${ext}` : ""}) - Unauthorized format`
  );
  cb(ApiError.badRequest(
    `Unsupported file format '${safeMime}'. Files must be PDF (.pdf), Word (.doc/.docx), or plain text (.txt) and the extension must match the content type`
  ));
};

/**
 * Disk storage configuration for uploaded files.
 * Uses UUIDs for filenames to prevent collisions.
 */
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, config.uploadDir);
  },
  filename: (_req, file, cb) => {
    cb(null, buildStoredFilename(file.originalname));
  },
});

/**
 * Multer configuration for handling file uploads safely.
 * Restricts files to document formats (PDF, DOC, DOCX) and enforces size limits.
 */
export const upload = multer({
  storage,
  fileFilter: resumeFileFilter,
  // Bound every part of the multipart request, not just the file size: one
  // file and a handful of fields are all the resume endpoint accepts.
  limits: {
    fileSize: config.maxFileSize,
    files: 1,
    fields: 10,
    parts: 20,
    // The multipart preamble is bounded too: a hostile client can otherwise
    // ship thousands of tiny header pairs or oversized field values that
    // never count toward `fields` or `parts`.
    headerPairs: 2000,
    fieldSize: 64 * 1024,
    fieldNameSize: 100,
  },
});
