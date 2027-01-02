import { z } from "zod";
import { idString } from "./shared";

/**
 * Accepts a finite number or plain decimal string, treating blank strings as
 * omitted. Hex/exponent strings, booleans, arrays and objects are passed
 * through unchanged so the number schema rejects them instead of coercing.
 */
const parseStrictNumeric = (value: unknown): unknown => {
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed === "") return undefined;
    if (/^-?\d+(?:\.\d+)?$/.test(trimmed)) return Number(trimmed);
    return value;
  }
  if (typeof value === "number" && Number.isFinite(value)) return value;
  return value;
};

/**
 * Zod schemas for dashboard preference and notification mutations.
 * Unknown keys are ignored by the service, but types are enforced here so a
 * string like "false" is never treated as truthy by downstream code.
 */
export const notificationPreferencesSchema = z.object({
  body: z
    .object({
      emailWeeklyReport: z.boolean().optional(),
      pushDailyGoals: z.boolean().optional(),
    })
    .refine(
      (body) =>
        body.emailWeeklyReport !== undefined ||
        body.pushDailyGoals !== undefined,
      { message: "At least one valid preference flag must be provided." }
    ),
});

export const widgetPreferencesSchema = z.object({
  body: z
    .object({
      showBurnout: z.boolean().optional(),
      showGamification: z.boolean().optional(),
      showConsistency: z.boolean().optional(),
    })
    .refine(
      (body) =>
        body.showBurnout !== undefined ||
        body.showGamification !== undefined ||
        body.showConsistency !== undefined,
      { message: "At least one valid widget preference flag must be provided." }
    ),
});

export const snoozeNotificationsSchema = z.object({
  body: z.object({
    // Strict parsing rejects booleans, arrays, objects, hex and exponent
    // strings while still accepting plain numeric strings like " 7 ".
    snoozeDays: z.preprocess(
      parseStrictNumeric,
      z
        .number({ invalid_type_error: "snoozeDays must be a whole number" })
        .int("snoozeDays must be a whole number")
        .min(1, "snoozeDays must be at least 1")
        .max(365, "snoozeDays must not exceed 365"),
    ),
  }),
});

export const dashboardActivityQuerySchema = z.object({
  query: z.object({
    limit: z.preprocess(
      parseStrictNumeric,
      z
        .number({ invalid_type_error: "limit must be a whole number" })
        .int("limit must be a whole number")
        .min(1, "limit must be at least 1")
        .max(100, "limit must not exceed 100")
        .optional(),
    ),
  }),
});

/**
 * GET /weekly-goal-progress — a weekly application goal is a positive whole
 * number up to 1000; a four-figure weekly goal is a typo, not a target. An
 * absent target keeps the controller's default of 10.
 */
export const weeklyGoalQuerySchema = z.object({
  query: z.object({
    target: z.preprocess(
      parseStrictNumeric,
      z
        .number({ invalid_type_error: "target must be a whole number" })
        .int("target must be a whole number")
        .min(1, "target must be a positive integer.")
        .max(1000, "target must not exceed 1000")
        .optional(),
    ),
  }),
});

/**
 * Validates the `:alertId` path parameter used by the dismiss/pin routes.
 * Alert ids are opaque strings, so only blank values and absurd lengths are
 * rejected; the service still verifies ownership.
 */
export const alertIdParamSchema = z.object({
  params: z.object({
    alertId: idString("Alert ID"),
  }),
});
