import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  dashboardActivityQuerySchema,
  notificationPreferencesSchema,
  snoozeNotificationsSchema,
  widgetPreferencesSchema,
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
});
