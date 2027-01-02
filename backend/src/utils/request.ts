import { ApiError } from "./ApiError";
import { parseIsoDate } from "./dates";
import { parseBoolean } from "./numbers";

/**
 * Ensures a request body value is an array of strings, throwing a 400 otherwise.
 * The result is trimmed, emptied-out entries removed, duplicates collapsed, and
 * the list capped at `maxItems` so a single request cannot build an unbounded
 * `IN (...)` clause downstream.
 */
const normalizeMaxItems = (maxItems: number): number =>
  Number.isFinite(maxItems) ? Math.max(0, Math.floor(maxItems)) : 0;

/** Parses a repeated query value (last wins) as a safe integer, or null. */
const parseIntegerLike = (value: unknown): number | null => {
  const raw = Array.isArray(value) ? value[value.length - 1] : value;
  if (typeof raw !== "string" && typeof raw !== "number") return null;
  const text = String(raw).trim();
  if (!/^-?\d+$/.test(text)) return null;
  const digits = text.startsWith("-") ? text.slice(1) : text;
  // 16 digits covers MAX_SAFE_INTEGER; the optional sign sits outside it.
  if (digits.length > 16) return null;
  const parsed = Number(text);
  if (!Number.isSafeInteger(parsed)) return null;
  // "-0" parses to negative zero; normalize so callers comparing/stringifying
  // query values never observe a signed zero.
  return Object.is(parsed, -0) ? 0 : parsed;
};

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
    // Repeated query params arrive as arrays; use the last value like the
    // other query helpers instead of stringifying a comma-joined list.
    const candidate = Array.isArray(value) ? value[value.length - 1] : value;
    const raw = String(candidate ?? "").trim();
    if (!/^\d+$/.test(raw)) return fallback;
    const parsed = Number(raw);
    return Number.isSafeInteger(parsed) && parsed >= 1 ? parsed : fallback;
  };
  const page = parsePositive(query.page, 1);
  const limit = Math.min(safeMax, parsePositive(query.limit, safeDefault));
  // A huge page number overflows `(page - 1) * limit` to Infinity; clamp to
  // the largest safe offset so downstream queries fail closed as empty pages.
  const offset = Math.min((page - 1) * limit, Number.MAX_SAFE_INTEGER);
  return { page, limit, offset };
};

/**
 * Reads a query parameter expected to be an ISO-8601 date, returning `null`
 * for absent values and throwing a 400 for values that parse to Invalid Date.
 */
export const parseOptionalDateParam = (value: unknown, fieldName: string): Date | null => {
  // Repeated query params arrive as arrays; use the last value like the other
  // query helpers instead of rejecting an otherwise-valid date request.
  const candidate = Array.isArray(value) ? value[value.length - 1] : value;
  if (candidate === undefined || candidate === null || candidate === "") return null;
  if (typeof candidate !== "string") {
    throw ApiError.badRequest(`${fieldName} must be a date string`);
  }
  const parsed = parseIsoDate(candidate);
  if (!parsed) {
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

/**
 * Reads a query integer with a fallback, clamped into the inclusive [min, max]
 * bounds. Repeated params use the last value; malformed values use `fallback`.
 */
export const parseQueryInt = (
  value: unknown,
  fallback: number,
  bounds: { min?: number; max?: number } = {}
): number => {
  const low = typeof bounds.min === "number" && Number.isFinite(bounds.min)
    ? Math.trunc(bounds.min)
    : Number.MIN_SAFE_INTEGER;
  const high = typeof bounds.max === "number" && Number.isFinite(bounds.max)
    ? Math.trunc(bounds.max)
    : Number.MAX_SAFE_INTEGER;
  const [min, max] = low <= high ? [low, high] : [high, low];
  // Truncate a fractional fallback so callers never receive a non-integer
  // result from a helper that promises an integer query value.
  const parsedFallback = Number.isFinite(fallback) ? Math.trunc(fallback) : 0;
  const parsed = parseIntegerLike(value) ?? parsedFallback;
  return Math.min(max, Math.max(min, parsed));
};

/** Reads a query boolean flag, accepting repeated params (last value wins). */
export const parseQueryBoolean = (value: unknown, fallback = false): boolean => {
  const raw = Array.isArray(value) ? value[value.length - 1] : value;
  return parseBoolean(raw, fallback);
};

/**
 * Normalizes a query value that may be a single string or repeated values into
 * a deduplicated list of trimmed, non-empty strings capped at `maxItems`.
 */
export const normalizeQueryArray = (value: unknown, maxItems = 100): string[] => {
  const limit = normalizeMaxItems(maxItems);
  const values = Array.isArray(value) ? value : [value];
  const cleaned = values
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
  return Array.from(new Set(cleaned)).slice(0, limit);
};

/**
 * Reads an optional string query/body value, returning `undefined` for
 * non-strings and blanks. `maxLength` is enforced in code points so surrogate
 * pairs are never split.
 */
export const parseOptionalStringParam = (value: unknown, maxLength = 200): string | undefined => {
  const raw = Array.isArray(value) ? value[value.length - 1] : value;
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const max = Number.isFinite(maxLength) && maxLength > 0 ? Math.floor(maxLength) : 200;
  const chars = Array.from(trimmed);
  return chars.length <= max ? trimmed : chars.slice(0, max).join("");
};

/**
 * Strips control characters so untrusted values cannot inject HTTP headers
 * and bounds the result to [maxLength] code points to keep oversized client
 * strings out of downstream response headers.
 */
export const sanitizeHeaderValue = (
  value: unknown,
  fallback = "",
  maxLength = 512
): string => {
  if (typeof value !== "string") return fallback;
  const cleaned = value.replace(/[\u0000-\u001f\u007f-\u009f]/g, "").trim();
  if (cleaned.length === 0) return fallback;
  const max = Number.isFinite(maxLength) && maxLength > 0 ? Math.floor(maxLength) : 512;
  const chars = Array.from(cleaned);
  return chars.length <= max ? cleaned : chars.slice(0, max).join("");
};

/** True for absolute http(s) URLs without control characters. */
export const isSafeHttpUrl = (value: unknown): value is string => {
  if (typeof value !== "string") return false;
  const raw = value.trim();
  if (!raw || /\s/.test(raw) || /[\u0000-\u001f\u007f-\u009f]/.test(raw)) return false;
  try {
    const url = new URL(raw);
    return (
      (url.protocol === "http:" || url.protocol === "https:") &&
      url.hostname.length > 0 &&
      url.username === "" &&
      url.password === ""
    );
  } catch {
    return false;
  }
};

/** Parses a query value against a closed set, returning the fallback otherwise. */
export const parseQueryEnum = <T extends string>(
  value: unknown,
  allowed: readonly T[],
  fallback: T,
): T => {
  const candidate = Array.isArray(value) ? value[value.length - 1] : value;
  if (typeof candidate !== "string") return fallback;
  const normalized = candidate.trim();
  return (allowed as readonly string[]).includes(normalized)
    ? (normalized as T)
    : fallback;
};
