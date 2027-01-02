import { ApiError } from "./ApiError";

/**
 * Strict digits-only check shared by the integer parsers. Compiled once
 * instead of re-created on every query-string parse.
 */
const DIGITS_ONLY = /^\d+$/;

/**
 * Parses a non-negative safe integer, or returns null when the string is not
 * a plain digit run. Guards against absurdly long inputs before `Number()`;
 * 16 digits are allowed because MAX_SAFE_INTEGER is 16 digits long.
 */
const parseDigits = (raw: string): number | null => {
  if (raw.length === 0 || raw.length > 16) return null;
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
  if (value === undefined || value === null) return fallback;
  if (typeof value === "string" && value.trim() === "") return fallback;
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
  // Normalize swapped bounds so callers still get a deterministic clamp.
  const low = Math.min(min, max);
  const high = Math.max(min, max);
  return Math.min(high, Math.max(low, parsed));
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

const CURRENCY_SYMBOLS = /[$€£¥₹₩₽]/g;

/** Validates plain or grouped amounts ("1234.56", "1,234.56", "1.234,56"). */
const CURRENCY_AMOUNT_PATTERN = /^(?:\d{1,3}(?:[.,]\d{3})*|\d+)(?:[.,]\d{1,2})?$/;

/** Normalizes comma/dot separators into a plain `Number`-parsable string. */
const normalizeDecimalSeparators = (raw: string): string => {
  const decimalIndex = Math.max(raw.lastIndexOf(","), raw.lastIndexOf("."));
  if (decimalIndex === -1) return raw;
  const fractionLength = raw.length - decimalIndex - 1;
  if (fractionLength === 0 || fractionLength > 2) return raw.replace(/[.,]/g, "");
  const integerPart = raw.slice(0, decimalIndex).replace(/[.,]/g, "");
  const fractionPart = raw.slice(decimalIndex + 1).replace(/[.,]/g, "");
  return `${integerPart || "0"}.${fractionPart}`;
};

/**
 * Parses a currency/locale amount ("$1,234.56", "1.234,56 €", "(42)") into a
 * finite number. Parenthesized and signed negatives are preserved; malformed
 * input returns `fallback` instead of NaN.
 */
export const parseCurrency = (value: unknown, fallback = 0): number => {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return fallback;
    return Object.is(value, -0) ? 0 : value;
  }
  if (value === undefined || value === null) return fallback;
  const raw = String(value).trim();
  if (!raw) return fallback;
  let cleaned = raw
    .replace(CURRENCY_SYMBOLS, "")
    .replace(/\s/g, "")
    // Treat the typographic minus (U+2212) like an ASCII hyphen so pasted
    // figures from spreadsheets/documents parse instead of falling back.
    .replace(/\u2212/g, "-");
  let negative = false;
  if (cleaned.startsWith("(") && cleaned.endsWith(")")) {
    negative = true;
    cleaned = cleaned.slice(1, -1);
  }
  if (cleaned.startsWith("-")) {
    negative = true;
    cleaned = cleaned.slice(1);
  } else if (cleaned.endsWith("-")) {
    negative = true;
    cleaned = cleaned.slice(0, -1);
  }
  // Only a single leading or trailing sign is valid; dashes inside the amount
  // are malformed and must not be silently concatenated into a number.
  if (cleaned.includes("(") || cleaned.includes(")") || cleaned.includes("-")) {
    return fallback;
  }
  if (!CURRENCY_AMOUNT_PATTERN.test(cleaned)) return fallback;
  const parsed = Number(normalizeDecimalSeparators(cleaned));
  if (!Number.isFinite(parsed)) return fallback;
  if (parsed === 0) return 0;
  return negative ? -Math.abs(parsed) : parsed;
};

const shiftDecimal = (value: number, places: number): number => {
  const [coefficient, exponent] = value.toExponential().split("e");
  return Number(`${coefficient}e${Number(exponent) + places}`);
};

/** Rounds to `decimals` places (clamped to [0, 20]); non-finite input yields 0. */
export const roundNumber = (value: number, decimals = 0): number => {
  if (!Number.isFinite(value)) return 0;
  const places = Number.isFinite(decimals) ? Math.min(20, Math.max(0, Math.floor(decimals))) : 0;
  if (places === 0) {
    const rounded = Math.round(value);
    return Object.is(rounded, -0) ? 0 : rounded;
  }
  const shifted = shiftDecimal(value, places);
  if (!Number.isFinite(shifted)) return value;
  const rounded = shiftDecimal(Math.round(shifted), -places);
  return Object.is(rounded, -0) ? 0 : rounded;
};

/** Formats an integer with its English ordinal suffix (1st, 2nd, 11th). */
export const toOrdinal = (value: number): string => {
  if (!Number.isFinite(value)) return "";
  const rounded = Math.trunc(value);
  const abs = Math.abs(rounded) % 100;
  if (abs >= 11 && abs <= 13) return `${rounded}th`;
  switch (Math.abs(rounded) % 10) {
    case 1:
      return `${rounded}st`;
    case 2:
      return `${rounded}nd`;
    case 3:
      return `${rounded}rd`;
    default:
      return `${rounded}th`;
  }
};

/**
 * Parses a numeric range such as "10-20", "10 to 20", or "-5 – 5" into
 * ordered bounds. Returns null when the text is not a complete range.
 */
export const parseRange = (value: unknown): { min: number; max: number } | null => {
  if (typeof value !== "string") return null;
  const match = value.trim().match(/^(-?\d+(?:\.\d+)?)\s*(?:-|–|—|\bto\b)\s*(-?\d+(?:\.\d+)?)$/i);
  if (!match) return null;
  const first = Number(match[1]);
  const second = Number(match[2]);
  if (!Number.isFinite(first) || !Number.isFinite(second)) return null;
  return { min: Math.min(first, second), max: Math.max(first, second) };
};

/** Formats a number compactly, e.g. 1_250 -> "1.3k", 2_000_000 -> "2M". */
export const formatCompactNumber = (value: number): string => {
  if (!Number.isFinite(value)) return '0';
  const sign = value < 0 ? '-' : '';
  const absolute = Math.abs(value);
  // Promote at the rounding boundary so 999_950 renders as "1M" instead of
  // "1000k" once one decimal place rounds up.
  if (absolute >= 999_950_000) {
    return `${sign}${formatDecimal(absolute / 1_000_000_000, 1).replace(/\.0$/, '')}B`;
  }
  if (absolute >= 999_950) {
    return `${sign}${formatDecimal(absolute / 1_000_000, 1).replace(/\.0$/, '')}M`;
  }
  if (absolute >= 1_000) {
    return `${sign}${formatDecimal(absolute / 1_000, 1).replace(/\.0$/, '')}k`;
  }
  // Promote at the rounding boundary for plain numbers too, so 999.6 renders
  // as "1k" instead of "1000".
  if (absolute >= 999.5) {
    return `${sign}${formatDecimal(absolute / 1_000, 1).replace(/\.0$/, '')}k`;
  }
  // A sub-unit negative (e.g. -0.4) rounds to zero; never render "-0".
  const rounded = Math.round(absolute);
  return rounded === 0 ? "0" : `${sign}${rounded}`;
};

/**
 * Returns the p-th percentile (p in [0, 100]) of a numeric list using linear
 * interpolation between order statistics. Non-finite entries are dropped;
 * empty input yields `fallback` instead of NaN.
 */
export const percentile = (
  values: readonly number[],
  p: number,
  fallback = 0,
): number => {
  const sorted = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (sorted.length === 0 || !Number.isFinite(p)) return fallback;
  const clamped = Math.min(100, Math.max(0, p));
  const rank = (clamped / 100) * (sorted.length - 1);
  const lower = Math.floor(rank);
  const upper = Math.ceil(rank);
  if (lower === upper) return sorted[lower];
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (rank - lower);
};

/** Parses a percentage string ("82.5%") into a clamped 0–100 number. */
export const parsePercentage = (value: unknown, fallback = 0): number => {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.min(100, Math.max(0, value));
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)\s*%?$/.test(trimmed)) return fallback;
    const parsed = Number.parseFloat(trimmed);
    if (Number.isFinite(parsed)) return Math.min(100, Math.max(0, parsed));
  }
  return fallback;
};
