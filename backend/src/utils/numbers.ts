import { ApiError } from "./ApiError";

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
  // and "-3" / "abc" are not positive integers.
  return /^\d+$/.test(raw) ? parseInt(raw, 10) : NaN;
};

/**
 * Parses an unknown (usually query/body) value as a non-negative integer.
 * Returns the provided fallback when the value is absent, not a number, or negative.
 */
export const parseIntWithDefault = (value: unknown, fallback: number): number => {
  if (value === undefined || value === null || value === "") {
    return fallback;
  }
  const parsed = parseInt(String(value), 10);
  return Number.isNaN(parsed) || parsed < 0 ? fallback : parsed;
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
  if (typeof parsed !== "number" || isNaN(parsed) || parsed < 1) {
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
  return /^\d+$/.test(raw) ? parseInt(raw, 10) : fallback;
};
