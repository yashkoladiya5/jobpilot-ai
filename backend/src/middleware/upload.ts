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
 * Disk storage configuration for uploaded files.
 * Uses UUIDs for filenames to prevent collisions.
 */
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, config.uploadDir);
  },
  filename: (_req, file, cb) => {
    // Preserve only a short, sanitized extension: never trust the client
    // filename (it may contain path separators, unicode tricks, or extra dots).
    const ext = resumeExtensionOf(file.originalname)
      .replace(/[^.a-z0-9]/g, "")
      .slice(0, 10);
    cb(null, `${uuidv4()}${ext}`);
  },
});

const fileFilter = (
  _req: Express.Request,
  file: Express.Multer.File,
  cb: multer.FileFilterCallback
) => {
  if (isAllowedResumeFile(file.mimetype, file.originalname)) {
    cb(null, true);
    return;
  }
  // Log only a bounded, printable form of the client-supplied name so a
  // hostile upload cannot forge log lines or bloat the log file.
  const safeName = String(file.originalname ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .slice(0, 120);
  const ext = resumeExtensionOf(file.originalname);
  logger.warn(
    `[Upload] Rejected file: ${safeName} (${file.mimetype}${ext ? `, ext ${ext}` : ""}) - Unauthorized format`
  );
  cb(ApiError.badRequest(
    `Unsupported file format '${file.mimetype}'. Files must be PDF (.pdf), Word (.doc/.docx), or plain text (.txt) and the extension must match the content type`
  ));
};

/**
 * Multer configuration for handling file uploads safely.
 * Restricts files to document formats (PDF, DOC, DOCX) and enforces size limits.
 */
export const upload = multer({
  storage,
  fileFilter,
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
