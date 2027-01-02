import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  dashboardActivityQuerySchema,
  snoozeNotificationsSchema,
} from "../src/validators/dashboard.validator";

describe("dashboard validator strict numeric coercion", () => {
  it("activity limit rejects hex, exponent, boolean and structured values", () => {
    for (const limit of ["0x10", "1e1", true, [25], ["25"], { limit: 25 }, null]) {
      const parsed = dashboardActivityQuerySchema.safeParse({
        query: { limit },
      });
      assert.equal(
        parsed.success,
        false,
        `limit=${JSON.stringify(limit)} should be rejected`,
      );
    }
  });

  it("activity limit accepts plain numeric strings and numbers", () => {
    for (const [input, expected] of [
      [" 25 ", 25],
      [42, 42],
      ["1.0", 1],
    ] as const) {
      const parsed = dashboardActivityQuerySchema.safeParse({
        query: { limit: input },
      });
      assert.equal(parsed.success, true, `limit=${String(input)}`);
      if (parsed.success) {
        assert.equal(parsed.data.query.limit, expected);
      }
    }
  });

  it("snooze days rejects blank, hex, exponent and structured inputs", () => {
    for (const snoozeDays of ["", "   ", "0x7", "7e0", [7], ["7"], { d: 7 }, true]) {
      const parsed = snoozeNotificationsSchema.safeParse({
        body: { snoozeDays },
      });
      assert.equal(
        parsed.success,
        false,
        `snoozeDays=${JSON.stringify(snoozeDays)}`,
      );
    }
  });

  it("snooze days accepts trimmed numeric strings and numbers", () => {
    for (const [input, expected] of [
      [" 7 ", 7],
      [30, 30],
      ["365", 365],
    ] as const) {
      const parsed = snoozeNotificationsSchema.safeParse({
        body: { snoozeDays: input },
      });
      assert.equal(parsed.success, true);
      if (parsed.success) {
        assert.equal(parsed.data.body.snoozeDays, expected);
      }
    }
  });
});
