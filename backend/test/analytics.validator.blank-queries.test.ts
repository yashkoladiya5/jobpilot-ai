import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  followUpDueQuerySchema,
  monthlyFunnelQuerySchema,
} from "../src/validators/analytics.validator";

describe("analytics optional query blank handling", () => {
  it("treats blank monthly funnel months as omitted", () => {
    for (const months of ["", "   "]) {
      const parsed = monthlyFunnelQuerySchema.safeParse({
        query: { months },
      });
      assert.equal(parsed.success, true, `months=${JSON.stringify(months)}`);
      if (parsed.success) {
        assert.equal(parsed.data.query.months, undefined);
      }
    }
  });

  it("treats blank follow-up days as omitted", () => {
    for (const days of ["", "\t\n"]) {
      const parsed = followUpDueQuerySchema.safeParse({
        query: { days },
      });
      assert.equal(parsed.success, true, `days=${JSON.stringify(days)}`);
      if (parsed.success) {
        assert.equal(parsed.data.query.days, undefined);
      }
    }
  });

  it("still coerces numeric strings and rejects out-of-contract values", () => {
    const months = monthlyFunnelQuerySchema.safeParse({ query: { months: " 12 " } });
    assert.equal(months.success, true);
    if (months.success) {
      assert.equal(months.data.query.months, 12);
    }

    const days = followUpDueQuerySchema.safeParse({ query: { days: "90" } });
    assert.equal(days.success, true);
    if (days.success) {
      assert.equal(days.data.query.days, 90);
    }

    for (const monthsValue of ["0", "25", "1.5", "abc", "-3"]) {
      assert.equal(
        monthlyFunnelQuerySchema.safeParse({ query: { months: monthsValue } }).success,
        false,
        `months=${monthsValue}`,
      );
    }
    for (const daysValue of ["0", "91", "1.5", "abc", "-1"]) {
      assert.equal(
        followUpDueQuerySchema.safeParse({ query: { days: daysValue } }).success,
        false,
        `days=${daysValue}`,
      );
    }
  });
});
