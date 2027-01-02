import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  dashboardActivityQuerySchema,
  notificationPreferencesSchema,
  snoozeNotificationsSchema,
  widgetPreferencesSchema,
  weeklyGoalQuerySchema,
} from "../src/validators/dashboard.validator";

describe("Dashboard Validators Unit Tests", () => {
  it("notificationPreferencesSchema requires at least one flag", () => {
    assert.equal(
      notificationPreferencesSchema.safeParse({ body: {} }).success,
      false
    );
    assert.equal(
      notificationPreferencesSchema.safeParse({
        body: { emailWeeklyReport: true },
      }).success,
      true
    );
  });

  it("notificationPreferencesSchema rejects stringified booleans", () => {
    const parsed = notificationPreferencesSchema.safeParse({
      body: { pushDailyGoals: "false" },
    });
    assert.equal(parsed.success, false);
  });

  it("widgetPreferencesSchema requires at least one known flag", () => {
    assert.equal(widgetPreferencesSchema.safeParse({ body: {} }).success, false);
    assert.equal(
      widgetPreferencesSchema.safeParse({
        body: { showBurnout: false },
      }).success,
      true
    );
    assert.equal(
      widgetPreferencesSchema.safeParse({ body: { unknownFlag: true } }).success,
      false
    );
  });

  it("snoozeNotificationsSchema coerces numeric strings and enforces bounds", () => {
    const coerced = snoozeNotificationsSchema.safeParse({
      body: { snoozeDays: "7" },
    });
    assert.equal(coerced.success, true);
    if (coerced.success) {
      assert.equal(coerced.data.body.snoozeDays, 7);
    }

    for (const invalid of [0, -1, 366, 1.5, "abc"]) {
      assert.equal(
        snoozeNotificationsSchema.safeParse({ body: { snoozeDays: invalid } })
          .success,
        false,
        `snoozeDays=${String(invalid)} should be rejected`
      );
    }
  });

  it("dashboardActivityQuerySchema coerces and bounds the limit", () => {
    const parsed = dashboardActivityQuerySchema.safeParse({
      query: { limit: "25" },
    });
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.query.limit, 25);
    }

    assert.equal(
      dashboardActivityQuerySchema.safeParse({ query: { limit: "0" } }).success,
      false
    );
    assert.equal(
      dashboardActivityQuerySchema.safeParse({ query: { limit: "101" } })
        .success,
      false
    );
  });

  it("weeklyGoalQuerySchema coerces the target and keeps it optional", () => {
    // An absent (or blank) target keeps the controller's default of 10.
    assert.equal(weeklyGoalQuerySchema.safeParse({ query: {} }).success, true);
    assert.equal(
      weeklyGoalQuerySchema.safeParse({ query: { target: "  " } }).success,
      true,
    );

    const parsed = weeklyGoalQuerySchema.safeParse({ query: { target: "25" } });
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.query.target, 25);
    }

    for (const bad of ["0", "-5", "1001", "2.5", "abc", ["1", "2"], "0x10", "1e2", true]) {
      assert.equal(
        weeklyGoalQuerySchema.safeParse({ query: { target: bad } }).success,
        false,
        `target=${String(bad)} should be rejected`,
      );
    }
  });
});
