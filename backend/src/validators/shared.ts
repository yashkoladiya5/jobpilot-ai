/**
 * Validation primitives shared by the Zod schema modules. Keeping the
 * control-character range and the id whitelist in one place means a tightening
 * applies to every endpoint instead of drifting file by file.
 */
import { z } from "zod";

export const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
export const ID_PATTERN = /^[A-Za-z0-9_-]+$/;
export const MAX_ID_LENGTH = 64;

export const hasControlChars = (value: string): boolean => CONTROL_CHARS.test(value);

/** Converts a blank (whitespace-only) string field into `undefined`. */
export const emptyToUndefined = (value: unknown): unknown =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

/** Trims and lower-cases a string value, leaving non-strings untouched. */
export const lowerTrimmed = (value: unknown): unknown =>
  typeof value === "string" ? value.trim().toLowerCase() : value;

/**
 * Shared route/body identifier schema: trimmed, bounded, and restricted to
 * URL-safe characters so an id can never carry path separators or query syntax.
 */
export const idString = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required`)
    .max(MAX_ID_LENGTH, `${label} is invalid`)
    .regex(ID_PATTERN, `${label} is invalid`);

/**
 * Shared free-text schema: trimmed, length-bounded, and free of control
 * characters. `min` defaults to 1 so required fields reject blanks; pass 0
 * for optional fields where an emptied string is simply not allowed through
 * `emptyToUndefined` anyway.
 */
export const boundedText = (label: string, max: number, min = 1) =>
  z
    .string()
    .trim()
    .min(min, `${label} must be at least ${min} character${min === 1 ? "" : "s"}`)
    .max(max, `${label} must not exceed ${max} characters`)
    .refine((value) => !hasControlChars(value), `${label} contains invalid characters`);

/** True for absolute http(s) URLs with a host and no embedded credentials. */
export const isHttpUrl = (value: string): boolean => {
  if (typeof value !== "string" || hasControlChars(value)) return false;
  try {
    const url = new URL(value);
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
