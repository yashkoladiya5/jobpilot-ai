import { z } from "zod";
import { isValidIsoDateString, parseIsoDate } from "../utils/dates";
import { emptyToUndefined } from "./shared";

/**
 * Query schemas for analytics endpoints that accept parameters. Reads without
 * parameters are intentionally unbounded by Zod; only fields the controller
 * actually consumes are declared so the validation middleware never strips
 * values it does not understand.
 */

const DATE_PARAM_MAX = 40;

/**
 * Maximum accepted window for the custom-range report: two years. Wider
 * windows add no insight for a job search and would let a single request
 * ask for arbitrarily large aggregations.
 */
const MAX_CUSTOM_RANGE_DAYS = 730;
const MS_PER_DAY_LOCAL = 1000 * 60 * 60 * 24;

/** Parses a bound through the same UTC-normalizing parser the service uses. */
const timestampFor = (value?: string): number | null => {
  if (!value) return null;
  const parsed = parseIsoDate(value);
  return parsed ? parsed.getTime() : null;
};

/** True when both bounds parse and the window is ordered start <= end. */
const isOrderedDateRange = (startDate?: string, endDate?: string): boolean => {
  if (!startDate || !endDate) return true;
  if (!isValidIsoDateString(startDate) || !isValidIsoDateString(endDate)) {
    return true;
  }
  const start = timestampFor(startDate);
  const end = timestampFor(endDate);
  if (start === null || end === null) return true;
  return start <= end;
};

/** True when the ordered, valid range spans at most MAX_CUSTOM_RANGE_DAYS. */
const isWithinCustomRangeWindow = (startDate?: string, endDate?: string): boolean => {
  if (!startDate || !endDate) return true;
  if (!isValidIsoDateString(startDate) || !isValidIsoDateString(endDate)) {
    return true;
  }
  const start = timestampFor(startDate);
  const end = timestampFor(endDate);
  if (start === null || end === null) return true;
  const spanDays = (end - start) / MS_PER_DAY_LOCAL;
  return spanDays <= MAX_CUSTOM_RANGE_DAYS;
};

/** POST /analytics/monthly-funnel-trend */
export const monthlyFunnelQuerySchema = z.object({
  query: z.object({
    months: z.preprocess(
      emptyToUndefined,
      z.coerce
        .number()
        .int("months must be a whole number")
        .min(1, "months must be at least 1")
        .max(24, "months must not exceed 24")
        .optional(),
    ),
  }),
});

/** GET /analytics/follow-up-due — bounds the idle-days window. */
export const followUpDueQuerySchema = z.object({
  query: z.object({
    days: z.preprocess(
      emptyToUndefined,
      z.coerce
        .number()
        .int("days must be a whole number")
        .min(1, "days must be at least 1")
        .max(90, "days must not exceed 90")
        .optional(),
    ),
  }),
});

/** GET /analytics/custom-range */
export const customRangeQuerySchema = z
  .object({
    query: z.object({
      startDate: z
        .string()
        .trim()
        .min(1, "startDate is required")
        .max(DATE_PARAM_MAX, "startDate must not exceed 40 characters"),
      endDate: z
        .string()
        .trim()
        .min(1, "endDate is required")
        .max(DATE_PARAM_MAX, "endDate must not exceed 40 characters"),
    }),
  })
  .refine(
    (value) => isValidIsoDateString(value.query.startDate),
    { message: "startDate must be a valid date", path: ["query", "startDate"] }
  )
  .refine(
    (value) => isValidIsoDateString(value.query.endDate),
    { message: "endDate must be a valid date", path: ["query", "endDate"] }
  )
  .refine(
    (value) => isOrderedDateRange(value.query.startDate, value.query.endDate),
    { message: "startDate must be on or before endDate", path: ["query", "endDate"] }
  )
  .refine(
    (value) => isWithinCustomRangeWindow(value.query.startDate, value.query.endDate),
    {
      message: `Date range must not exceed ${MAX_CUSTOM_RANGE_DAYS} days`,
      path: ["query", "endDate"],
    }
  );

/**
 * POST /analytics/login-duration — a session length is a real JSON number of
 * seconds, bounded to one year so an absurd value never reaches the tracker.
 */
export const loginDurationSchema = z.object({
  body: z.object({
    durationSeconds: z
      .number()
      .finite("durationSeconds must be a finite number")
      .min(0, "durationSeconds must be non-negative")
      .max(31536000, "durationSeconds must not exceed one year (31536000)"),
  }),
});
