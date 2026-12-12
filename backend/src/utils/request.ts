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
 * Reads a pagination pair from a query object, normalizing both fields so a
 * caller can never request page 0 or an unbounded page size. Returns a
 * 1-based `page` and a `limit` clamped into [1, maxLimit].
 */
export const parsePagination = (
  query: { page?: unknown; limit?: unknown },
  { defaultLimit = 20, maxLimit = 100 }: { defaultLimit?: number; maxLimit?: number } = {}
): { page: number; limit: number; offset: number } => {
  const safeMax = Number.isFinite(maxLimit) ? Math.max(1, Math.floor(maxLimit)) : 100;
  const safeDefault = Math.min(safeMax, Number.isFinite(defaultLimit) ? Math.max(1, Math.floor(defaultLimit)) : 20);
  const parsePositive = (value: unknown, fallback: number): number => {
    const raw = String(value ?? "").trim();
    if (!/^\d+$/.test(raw)) return fallback;
    const parsed = Number(raw);
    return Number.isSafeInteger(parsed) && parsed >= 1 ? parsed : fallback;
  };
  const page = parsePositive(query.page, 1);
  const limit = Math.min(safeMax, parsePositive(query.limit, safeDefault));
  return { page, limit, offset: (page - 1) * limit };
};

/**
 * Reads a query parameter expected to be an ISO-8601 date, returning `null`
 * for absent values and throwing a 400 for values that parse to Invalid Date.
 */
export const parseOptionalDateParam = (value: unknown, fieldName: string): Date | null => {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string") {
    throw ApiError.badRequest(`${fieldName} must be a date string`);
  }
  const parsed = new Date(value.trim());
  if (Number.isNaN(parsed.getTime())) {
    throw ApiError.badRequest(`${fieldName} is not a valid date`);
  }
  return parsed;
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
