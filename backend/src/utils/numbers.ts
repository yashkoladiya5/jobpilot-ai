import { ApiError } from "./ApiError";

/**
 * Strict digits-only check shared by the integer parsers. Compiled once
 * instead of re-created on every query-string parse.
 */
const DIGITS_ONLY = /^\d+$/;

/**
 * Parses a non-negative safe integer, or returns null when the string is not
 * a plain digit run. Guards against absurdly long inputs before `Number()`.
 */
const parseDigits = (raw: string): number | null => {
  if (raw.length === 0 || raw.length > 15) return null;
  if (!DIGITS_ONLY.test(raw)) return null;
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) ? parsed : null;
};

/**
 * Parses an unknown (usually query/body) value as a positive integer.
 * Returns the provided fallback (often a default, or undefined) when the
 * value is absent.
 * Returns NaN for values that cannot be parsed as a number.
 */
export const parsePositiveInt = (value: unknown, fallback: number | undefined): number | undefined => {
  if (value === undefined || value === null || value === "") {
    return fallback;
  }
  const raw = String(value).trim();
  // Strict full-string numeric check: "12abc" must NOT silently become 12,
  // and "-3" / "abc" are not positive integers. Numbers beyond the safe
  // integer range are rejected instead of becoming imprecise floats.
  return parseDigits(raw) ?? NaN;
};

/**
 * Parses an unknown (usually query/body) value as a non-negative integer.
 * Returns the provided fallback when the value is absent, malformed, or
 * negative. Trailing garbage (e.g. "12abc") falls back rather than silently
 * being truncated to 12.
 */
export const parseIntWithDefault = (value: unknown, fallback: number): number => {
  if (value === undefined || value === null || value === "") {
    return fallback;
  }
  const raw = String(value).trim();
  return parseDigits(raw) ?? fallback;
};

/**
 * Parses a query value as a positive integer, throwing a 400 API error
 * when the value (or its fallback) is not a positive integer.
 */
export const parsePositiveIntOrThrow = (
  value: unknown,
  fallback: number,
  message: string
): number => {
  const parsed = parsePositiveInt(value, fallback);
  if (typeof parsed !== "number" || !Number.isSafeInteger(parsed) || parsed < 1) {
    throw ApiError.badRequest(message);
  }
  return parsed;
};

/**
 * Parses an unknown (usually query) value as a boolean flag. Accepts the
 * common truthy/falsy literals and booleans; anything else falls back to
 * `fallback` instead of coercing surprising strings to true/false.
 */
export const parseBoolean = (value: unknown, fallback = false): boolean => {
  if (value === undefined || value === null || value === "") return fallback;
  if (typeof value === "boolean") return value;
  const raw = String(value).trim().toLowerCase();
  if (["true", "1", "yes", "on"].includes(raw)) return true;
  if (["false", "0", "no", "off"].includes(raw)) return false;
  return fallback;
};
/**
 * Coerces an unknown value to a finite number, returning `fallback` for
 * absent, malformed, or non-finite inputs instead of propagating NaN.
 */
export const toFiniteNumber = (value: unknown, fallback = 0): number => {
  if (value === undefined || value === null || value === "") return fallback;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

/**
 * Parses an unknown value as a non-negative integer, falling back when the
 * value is absent or negative. Unlike `parseIntWithDefault`, trailing garbage
 * is rejected rather than silently truncated.
 */
export const parseNonNegativeInt = (value: unknown, fallback = 0): number => {
  if (value === undefined || value === null || value === "") return fallback;
  const raw = String(value).trim();
  return parseDigits(raw) ?? fallback;
};

/**
 * Parses an integer from a value, clamped into the inclusive [min, max] range.
 * Absent or malformed values return the device-sanitized fallback so a bad
 * query param (e.g. `?page=0`) never escapes as 0 or a negative page size.
 */
export const parseClampedInt = (
  value: unknown,
  min: number,
  max: number,
  fallback: number
): number => {
  const parsed = parseIntWithDefault(value, fallback);
  return Math.min(max, Math.max(min, parsed));
};

/**
 * Rounds a numeric value to `decimals` places and returns it as a fixed string
 * (default 1). Non-finite input returns "0" so metric labels never show NaN.
 */
export const formatDecimal = (value: number, decimals = 1): string => {
  if (!Number.isFinite(value)) return "0";
  const places = Number.isFinite(decimals) ? Math.min(20, Math.max(0, Math.floor(decimals))) : 1;
  return value.toFixed(places);
};
