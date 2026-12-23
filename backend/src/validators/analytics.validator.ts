import { z } from "zod";
import { isValidIsoDateString } from "../utils/dates";

/**
 * Query schemas for analytics endpoints that accept parameters. Reads without
 * parameters are intentionally unbounded by Zod; only fields the controller
 * actually consumes are declared so the validation middleware never strips
 * values it does not understand.
 */

const DATE_PARAM_MAX = 40;

/** True when both bounds parse and the window is ordered start <= end. */
const isOrderedDateRange = (startDate?: string, endDate?: string): boolean => {
  if (!startDate || !endDate) return true;
  if (!isValidIsoDateString(startDate) || !isValidIsoDateString(endDate)) {
    return true;
  }
  return Date.parse(startDate) <= Date.parse(endDate);
};

/**
 * Optional inclusive date window shared by time-series analytics endpoints.
 * Both bounds are optional; when present they must parse and be ordered so
 * downstream bucketing never receives a reversed range.
 */
export const analyticsRangeQuerySchema = z
  .object({
    query: z.object({
      startDate: z.string().trim().min(1).max(DATE_PARAM_MAX).optional(),
      endDate: z.string().trim().min(1).max(DATE_PARAM_MAX).optional(),
    }),
  })
  .refine(
    (value) =>
      value.query.startDate === undefined ||
      isValidIsoDateString(value.query.startDate),
    { message: "startDate must be a valid date", path: ["query", "startDate"] }
  )
  .refine(
    (value) =>
      value.query.endDate === undefined ||
      isValidIsoDateString(value.query.endDate),
    { message: "endDate must be a valid date", path: ["query", "endDate"] }
  )
  .refine(
    (value) => isOrderedDateRange(value.query.startDate, value.query.endDate),
    { message: "startDate must be on or before endDate", path: ["query", "endDate"] }
  );

/** POST /analytics/monthly-funnel-trend */
export const monthlyFunnelQuerySchema = z.object({
  query: z.object({
    months: z.coerce
      .number()
      .int("months must be a whole number")
      .min(1, "months must be at least 1")
      .max(24, "months must not exceed 24")
      .optional(),
  }),
});

/** GET /analytics/follow-up-due — bounds the idle-days window. */
export const followUpDueQuerySchema = z.object({
  query: z.object({
    days: z.coerce
      .number()
      .int("days must be a whole number")
      .min(1, "days must be at least 1")
      .max(90, "days must not exceed 90")
      .optional(),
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
  );
