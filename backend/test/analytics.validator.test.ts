import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  customRangeQuerySchema,
  monthlyFunnelQuerySchema,
} from "../src/validators/analytics.validator";

describe("Analytics Validators Unit Tests", () => {
  it("monthlyFunnelQuerySchema coerces and bounds months", () => {
    const parsed = monthlyFunnelQuerySchema.safeParse({ query: { months: "6" } });
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.query.months, 6);
    }

    for (const invalid of ["0", "25", "1.5", "abc"]) {
      assert.equal(
        monthlyFunnelQuerySchema.safeParse({ query: { months: invalid } })
          .success,
        false,
        `months=${invalid} should be rejected`
      );
    }
  });

  it("customRangeQuerySchema accepts a valid ordered range", () => {
    const parsed = customRangeQuerySchema.safeParse({
      query: { startDate: "2026-01-01", endDate: "2026-01-31" },
    });
    assert.equal(parsed.success, true);
  });

  it("customRangeQuerySchema rejects missing, invalid, or inverted dates", () => {
    assert.equal(
      customRangeQuerySchema.safeParse({ query: { startDate: "2026-01-01" } })
        .success,
      false
    );
    assert.equal(
      customRangeQuerySchema.safeParse({
        query: { startDate: "nope", endDate: "2026-01-31" },
      }).success,
      false
    );
    assert.equal(
      customRangeQuerySchema.safeParse({
        query: { startDate: "2026-02-01", endDate: "2026-01-31" },
      }).success,
      false
    );
    for (const bad of ["2026-02-30", "2026-13-01", "1"]) {
      assert.equal(
        customRangeQuerySchema.safeParse({
          query: { startDate: bad, endDate: "2026-12-31" },
        }).success,
        false,
        `startDate=${bad} should be rejected`
      );
    }
  });
});
