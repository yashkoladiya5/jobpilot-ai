import { readFile } from "fs/promises";
import { ApiError } from "./ApiError";

/**
 * Shared file-read path used by both readers, so size and error semantics
 * stay identical between the safe and throwing variants.
 */
const readUtf8File = async (filePath: string, maxSizeBytes?: number): Promise<string> => {
  if (!filePath) {
    throw new Error("File path is required");
  }
  if (maxSizeBytes !== undefined) {
    const { stat } = await import("fs/promises");
    const fileStat = await stat(filePath);
    if (fileStat.size > maxSizeBytes) {
      throw new Error(`File exceeds maximum allowed size of ${maxSizeBytes} bytes`);
    }
  }
  return readFile(filePath, "utf-8");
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
    throw ApiError.badRequest(message);
  }
};
