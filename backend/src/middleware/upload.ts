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
    // Preserve only a sanitized extension: never trust the client filename.
    const ext = path.extname(file.originalname).toLowerCase().replace(/[^.a-z0-9]/g, "");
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
  limits: { fileSize: config.maxFileSize },
});
