import { ApiError } from "./ApiError";

/**
 * Ensures a request body value is an array of strings, throwing a 400 otherwise.
 * The result is trimmed, emptied-out entries removed, and duplicates collapsed
 * so downstream queries receive a clean, unique list.
 */
export const requireStringArray = (value: unknown, message: string): string[] => {
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    throw ApiError.badRequest(message);
  }
  return Array.from(
    new Set(
      (value as string[])
        .map((item) => item.trim())
        .filter((item) => item.length > 0)
    )
  );
};