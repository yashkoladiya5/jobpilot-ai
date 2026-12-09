import { ApiError } from "./ApiError";

/**
 * Ensures a request body value is an array of strings, throwing a 400 otherwise.
 * The result is trimmed, emptied-out entries removed, duplicates collapsed, and
 * the list capped at `maxItems` so a single request cannot build an unbounded
 * `IN (...)` clause downstream.
 */
const normalizeMaxItems = (maxItems: number): number =>
  Number.isFinite(maxItems) ? Math.max(0, Math.floor(maxItems)) : 0;

export const requireStringArray = (
  value: unknown,
  message: string,
  maxItems = 200
): string[] => {
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    throw ApiError.badRequest(message);
  }
  const limit = normalizeMaxItems(maxItems);
  return Array.from(
    new Set(
      (value as string[])
        .map((item) => item.trim())
        .filter((item) => item.length > 0)
    )
  ).slice(0, limit);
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
 * array for non-arrays and cleaning blanks/duplicates when present. The
 * result is capped at `maxItems` to mirror [requireStringArray].
 */
export const optionalStringArray = (value: unknown, maxItems = 200): string[] => {
  if (!Array.isArray(value)) return [];
  const limit = normalizeMaxItems(maxItems);
  return Array.from(
    new Set(
      value
        .filter((item): item is string => typeof item === "string")
        .map((item) => item.trim())
        .filter((item) => item.length > 0)
    )
  ).slice(0, limit);
};

/**
 * Ensures a body value is a plain JSON-style object, throwing a 400 with
 * `message` otherwise so handlers never validate properties on primitives,
 * arrays, dates, or class instances.
 */
export const requireRecord = (value: unknown, message: string): Record<string, unknown> => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw ApiError.badRequest(message);
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) {
    throw ApiError.badRequest(message);
  }
  return value as Record<string, unknown>;
};
