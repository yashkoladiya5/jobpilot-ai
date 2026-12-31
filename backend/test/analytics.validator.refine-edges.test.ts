import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  customRangeQuerySchema,
  followUpDueQuerySchema,
  loginDurationSchema,
  monthlyFunnelQuerySchema,
} from "../src/validators/analytics.validator";

describe("Analytics validator uncovered refine branches", () => {
  it("rejects an invalid endDate with the field-specific message", () => {
    for (const endDate of ["nope", "2026-02-30", "2026-13-01", "1"]) {
      const parsed = customRangeQuerySchema.safeParse({
        query: { startDate: "2026-01-01", endDate },
      });
      assert.equal(parsed.success, false, `endDate=${endDate}`);
      if (!parsed.success) {
        const issue = parsed.error.issues.find((entry) => entry.path.includes("endDate"));
        assert.ok(issue);
        assert.match(issue.message, /endDate must be a valid date/);
      }
    }
  });

  it("reports both invalid bounds when neither parses", () => {
    const parsed = customRangeQuerySchema.safeParse({
      query: { startDate: "bad-start", endDate: "bad-end" },
    });
    assert.equal(parsed.success, false);
    if (!parsed.success) {
      const messages = parsed.error.issues.map((entry) => entry.message);
      assert.ok(messages.some((message) => /startDate must be a valid date/.test(message)));
      assert.ok(messages.some((message) => /endDate must be a valid date/.test(message)));
    }
  });

  it("orders timestamps across negative and positive offsets with milliseconds", () => {
    assert.equal(
      customRangeQuerySchema.safeParse({
        query: {
          startDate: "2026-01-01T00:00:00.250-05:00",
          endDate: "2026-01-01T05:00:00.249Z",
        },
      }).success,
      false,
    );
    assert.equal(
      customRangeQuerySchema.safeParse({
        query: {
          startDate: "2026-01-01T00:00:00.250-05:00",
          endDate: "2026-01-01T05:00:00.250Z",
        },
      }).success,
      true,
    );
    assert.equal(
      customRangeQuerySchema.safeParse({
        query: {
          startDate: "2026-01-01T00:00:00.250Z",
          endDate: "2026-01-01T00:00:00.2501Z",
        },
      }).success,
      false,
    );
  });

  it("rejects missing query objects and non-string date bounds", () => {
    assert.equal(customRangeQuerySchema.safeParse({}).success, false);
    assert.equal(
      customRangeQuerySchema.safeParse({
        query: { startDate: 20260101, endDate: "2026-01-31" },
      }).success,
      false,
    );
    assert.equal(
      customRangeQuerySchema.safeParse({
        query: { startDate: "2026-01-01", endDate: ["2026-01-31"] },
      }).success,
      false,
    );
  });

  it("coerces numeric and string funnel months and rejects missing query", () => {
    const numeric = monthlyFunnelQuerySchema.safeParse({ query: { months: 6 } });
    assert.equal(numeric.success, true);
    if (numeric.success) {
      assert.equal(numeric.data.query.months, 6);
    }
    assert.equal(
      monthlyFunnelQuerySchema.safeParse({ query: { months: Number.NaN } }).success,
      false,
    );
    assert.equal(monthlyFunnelQuerySchema.safeParse({}).success, false);
  });

  it("coerces numeric and string follow-up days and rejects null windows", () => {
    for (const days of [14, " 14 "]) {
      const parsed = followUpDueQuerySchema.safeParse({ query: { days } });
      assert.equal(parsed.success, true, `days=${String(days)}`);
      if (parsed.success) {
        assert.equal(parsed.data.query.days, 14);
      }
    }
    assert.equal(followUpDueQuerySchema.safeParse({ query: { days: null } }).success, false);
    assert.equal(followUpDueQuerySchema.safeParse({ query: { days: Number.NaN } }).success, false);
    assert.equal(followUpDueQuerySchema.safeParse({}).success, false);
  });

  it("accepts negative zero login durations and rejects booleans or absent bodies", () => {
    assert.equal(
      loginDurationSchema.safeParse({ body: { durationSeconds: -0 } }).success,
      true,
    );
    assert.equal(
      loginDurationSchema.safeParse({ body: { durationSeconds: true } }).success,
      false,
    );
    assert.equal(
      loginDurationSchema.safeParse({ body: { durationSeconds: Number.NaN } }).success,
      false,
    );
    assert.equal(loginDurationSchema.safeParse({}).success, false);
  });
});
