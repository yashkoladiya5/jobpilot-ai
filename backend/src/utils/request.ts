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

/**
 * Returns a trimmed string body value, or `undefined` when the value is
 * absent/blank — the standard way to read optional free-text fields.
 */
export const optionalTrimmedString = (value: unknown): string | undefined => {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
};
/**
 * Reads an optional array of strings from a body value, returning an empty
 * array for non-arrays and cleaning blanks/duplicates when present.
 */
export const optionalStringArray = (value: unknown): string[] => {
  if (!Array.isArray(value)) return [];
  return Array.from(
    new Set(
      value
        .filter((item): item is string => typeof item === "string")
        .map((item) => item.trim())
        .filter((item) => item.length > 0)
    )
  );
};

/**
 * Ensures a body value is a plain object, throwing a 400 with `message`
 * otherwise so handlers never validate properties on primitives.
 */
export const requireRecord = (value: unknown, message: string): Record<string, unknown> => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw ApiError.badRequest(message);
  }
  return value as Record<string, unknown>;
};
