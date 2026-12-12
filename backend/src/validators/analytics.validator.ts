import { z } from "zod";

/**
 * Query schemas for analytics endpoints that accept parameters. Reads without
 * parameters are intentionally unbounded by Zod; only fields the controller
 * actually consumes are declared so the validation middleware never strips
 * values it does not understand.
 */

/**
 * Optional inclusive date window shared by time-series analytics endpoints.
 * Both bounds are optional; when present they must parse and be ordered so
 * downstream bucketing never receives a reversed range.
 */
export const analyticsRangeQuerySchema = z
  .object({
    query: z.object({
      startDate: z.string().trim().min(1).optional(),
      endDate: z.string().trim().min(1).optional(),
    }),
  })
  .refine(
    (value) =>
      value.query.startDate === undefined ||
      !Number.isNaN(Date.parse(value.query.startDate)),
    { message: "startDate must be a valid date", path: ["query", "startDate"] }
  )
  .refine(
    (value) =>
      value.query.endDate === undefined ||
      !Number.isNaN(Date.parse(value.query.endDate)),
    { message: "endDate must be a valid date", path: ["query", "endDate"] }
  )
  .refine(
    (value) => {
      const { startDate, endDate } = value.query;
      if (!startDate || !endDate) return true;
      return Date.parse(startDate) <= Date.parse(endDate);
    },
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

/** GET /analytics/custom-range */
export const customRangeQuerySchema = z
  .object({
    query: z.object({
      startDate: z.string().trim().min(1, "startDate is required"),
      endDate: z.string().trim().min(1, "endDate is required"),
    }),
  })
  .refine(
    (value) => !Number.isNaN(Date.parse(value.query.startDate)),
    { message: "startDate must be a valid date", path: ["query", "startDate"] }
  )
  .refine(
    (value) => !Number.isNaN(Date.parse(value.query.endDate)),
    { message: "endDate must be a valid date", path: ["query", "endDate"] }
  )
  .refine(
    (value) =>
      Date.parse(value.query.startDate) <= Date.parse(value.query.endDate),
    { message: "startDate must be on or before endDate", path: ["query", "endDate"] }
  );
