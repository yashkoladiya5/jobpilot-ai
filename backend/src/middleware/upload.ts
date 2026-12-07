import multer from "multer";
import path from "path";
import fs from "fs";
import { v4 as uuidv4 } from "uuid";
import { config } from "../config";
import { ApiError } from "../utils/ApiError";
import { logger } from "../utils/logger";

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
    const rawExt = path.extname(file.originalname).toLowerCase();
    const ext = rawExt.replace(/[^.a-z0-9]/g, "").slice(0, 10);
    cb(null, `${uuidv4()}${ext}`);
  },
});

const allowedMimeTypes = [
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain", // Adding basic text format support
];

const allowedExtensions = [".pdf", ".doc", ".docx", ".txt"];

const fileFilter = (
  _req: Express.Request,
  file: Express.Multer.File,
  cb: multer.FileFilterCallback
) => {
  const ext = path.extname(file.originalname).toLowerCase();
  const mimeOk = allowedMimeTypes.includes(file.mimetype);
  const extOk = allowedExtensions.includes(ext);
  if (mimeOk && extOk) {
    cb(null, true);
  } else {
    logger.warn(
      `[Upload] Rejected file: ${file.originalname} (${file.mimetype}${ext ? `, ext ${ext}` : ""}) - Unauthorized format`
    );
    cb(ApiError.badRequest(`Unsupported file format '${file.mimetype}'. Only PDF, DOC, DOCX, and TXT files are allowed`));
  }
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
  },
});
