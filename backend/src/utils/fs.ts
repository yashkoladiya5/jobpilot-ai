import { readFile, stat, unlink } from "fs/promises";
import { ApiError } from "./ApiError";

/**
 * Shared file-read path used by both readers, so size and error semantics
 * stay identical between the safe and throwing variants.
 */
const readUtf8File = async (filePath: string, maxSizeBytes?: number): Promise<string> => {
  if (!filePath) {
    throw new Error("File path is required");
  }
  // A non-finite or negative limit is a programming error; reject it instead
  // of silently disabling the cap or blocking every file.
  if (
    maxSizeBytes !== undefined &&
    (!Number.isFinite(maxSizeBytes) || maxSizeBytes < 0)
  ) {
    throw new Error("Maximum file size must be a non-negative finite number");
  }
  const fileStat = await stat(filePath);
  if (!fileStat.isFile()) {
    throw new Error("Path is not a regular file");
  }
  if (maxSizeBytes !== undefined && fileStat.size > maxSizeBytes) {
    throw new Error(`File exceeds maximum allowed size of ${maxSizeBytes} bytes`);
  }
  const content = await readFile(filePath, "utf-8");
  // Strip a UTF-8 BOM so downstream prompt building and JSON parsing do not
  // see an invisible leading character.
  return content.charCodeAt(0) === 0xfeff ? content.slice(1) : content;
};

/**
 * Reads a text file, returning `fallbackText` when the file cannot be read
 * (e.g. binary uploads or missing files).
 *
 * The optional `maxSizeBytes` (off by default) refuses files larger than the
 * limit instead of loading them into memory; refusal also yields the fallback.
 */
export const readTextFileSafely = async <T>(
  filePath: string,
  fallbackText: T,
  maxSizeBytes?: number,
): Promise<string | T> => {
  try {
    return await readUtf8File(filePath, maxSizeBytes);
  } catch {
    return fallbackText;
  }
};

/**
 * Reads a text file, throwing a 400 API error with the given message
 * when the file cannot be read.
 *
 * The optional `maxSizeBytes` (off by default) applies the same size limit,
 * surfaced as the same 400 error.
 */
export const readTextFileOrThrow = async (
  filePath: string,
  message: string,
  maxSizeBytes?: number,
): Promise<string> => {
  try {
    return await readUtf8File(filePath, maxSizeBytes);
  } catch {
    // Preserve the caller-provided copy exactly: it is already user-facing
    // and must not leak filesystem paths or reason codes.
    throw ApiError.badRequest(message);
  }
};

/** True when the path resolves to a readable file, false otherwise. */
export const fileExists = async (filePath: string): Promise<boolean> => {
  if (!filePath) return false;
  try {
    const info = await stat(filePath);
    return info.isFile();
  } catch {
    return false;
  }
};

/**
 * Deletes a file, swallowing ENOENT-style failures so cleanup code can run
 * without masking the original error. Returns true when the unlink succeeded.
 */
export const deleteFileSafely = async (filePath: string): Promise<boolean> => {
  if (!filePath) return false;
  try {
    await unlink(filePath);
    return true;
  } catch {
    return false;
  }
};
