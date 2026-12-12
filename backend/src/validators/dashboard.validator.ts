import { z } from "zod";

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
    snoozeDays: z.coerce
      .number()
      .int("snoozeDays must be a whole number")
      .min(1, "snoozeDays must be at least 1")
      .max(365, "snoozeDays must not exceed 365"),
  }),
});

export const dashboardActivityQuerySchema = z.object({
  query: z.object({
    limit: z.coerce.number().int().min(1).max(100).optional(),
  }),
});

/**
 * Query schema for the stats endpoint. `range` restricts the reporting window
 * to a known preset so the service never has to guess a default per caller.
 */
export const dashboardStatsQuerySchema = z.object({
  query: z.object({
    range: z.enum(["7d", "30d", "90d", "all"]).optional(),
  }),
});

/**
 * Validates the `:alertId` path parameter used by the dismiss/pin routes.
 * Alert ids are opaque strings, so only blank values and absurd lengths are
 * rejected; the service still verifies ownership.
 */
export const alertIdParamSchema = z.object({
  params: z.object({
    alertId: z
      .string()
      .trim()
      .min(1, "Alert ID is required.")
      .max(64, "Alert ID is invalid."),
  }),
});
