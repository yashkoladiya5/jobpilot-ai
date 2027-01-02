import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  dashboardActivityQuerySchema,
  snoozeNotificationsSchema,
} from "../src/validators/dashboard.validator";

describe("dashboard validator coercion guards", () => {
  it("treats a blank activity limit as omitted", () => {
    for (const limit of ["", "   "]) {
      const parsed = dashboardActivityQuerySchema.safeParse({
        query: { limit },
      });
      assert.equal(parsed.success, true, `limit=${JSON.stringify(limit)}`);
      if (parsed.success) {
        assert.equal(parsed.data.query.limit, undefined);
      }
    }

    const missing = dashboardActivityQuerySchema.safeParse({ query: {} });
    assert.equal(missing.success, true);
    if (missing.success) {
      assert.equal(missing.data.query.limit, undefined);
    }
  });

  it("still coerces numeric activity limits and enforces bounds", () => {
    const parsed = dashboardActivityQuerySchema.safeParse({
      query: { limit: " 25 " },
    });
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.query.limit, 25);
    }

    for (const limit of ["0", "101", "1.5", "abc"]) {
      assert.equal(
        dashboardActivityQuerySchema.safeParse({ query: { limit } }).success,
        false,
        `limit=${limit}`,
      );
    }
  });

  it("rejects boolean and structured snooze values that number coercion would accept", () => {
    for (const snoozeDays of [true, false, [7], { value: 7 }, null]) {
      const parsed = snoozeNotificationsSchema.safeParse({
        body: { snoozeDays },
      });
      assert.equal(
        parsed.success,
        false,
        `snoozeDays=${JSON.stringify(snoozeDays)} should be rejected`,
      );
    }
  });

  it("rejects hex and exponent snooze strings", () => {
    for (const snoozeDays of ["0x10", "1e2", " 0x7 ", "1.0e1"]) {
      assert.equal(
        snoozeNotificationsSchema.safeParse({ body: { snoozeDays } }).success,
        false,
        `snoozeDays=${snoozeDays}`,
      );
    }
  });

  it("coerces numeric strings for snooze days and keeps the 1..365 contract", () => {
    const parsed = snoozeNotificationsSchema.safeParse({
      body: { snoozeDays: " 7 " },
    });
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.body.snoozeDays, 7);
    }

    assert.equal(
      snoozeNotificationsSchema.safeParse({ body: { snoozeDays: 365 } }).success,
      true,
    );
    for (const bad of [0, 366, 1.5, "abc", Number.NaN]) {
      assert.equal(
        snoozeNotificationsSchema.safeParse({ body: { snoozeDays: bad } }).success,
        false,
        `snoozeDays=${String(bad)}`,
      );
    }
  });
});
