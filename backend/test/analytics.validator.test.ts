import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  customRangeQuerySchema,
  followUpDueQuerySchema,
  loginDurationSchema,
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

  it("followUpDueQuerySchema coerces days and bounds the window", () => {
    // Omitting days is valid — the controller applies its default window.
    const omitted = followUpDueQuerySchema.safeParse({ query: {} });
    assert.equal(omitted.success, true);
    if (omitted.success) {
      assert.equal(omitted.data.query.days, undefined);
    }

    const coerced = followUpDueQuerySchema.safeParse({ query: { days: "14" } });
    assert.equal(coerced.success, true);
    if (coerced.success) {
      assert.equal(coerced.data.query.days, 14);
    }

    // Both bounds are inclusive.
    assert.equal(
      followUpDueQuerySchema.safeParse({ query: { days: "1" } }).success,
      true,
    );
    assert.equal(
      followUpDueQuerySchema.safeParse({ query: { days: "90" } }).success,
      true,
    );

    for (const days of ["0", "91", "-5", "1.5", "abc"]) {
      assert.equal(
        followUpDueQuerySchema.safeParse({ query: { days } }).success,
        false,
        `days=${days} should be rejected`,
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

  it("customRangeQuerySchema caps the window at two years", () => {
    // 2024-01-01 -> 2025-12-31 spans exactly 730 days (2024 is a leap
    // year); one day more is rejected.
    assert.equal(
      customRangeQuerySchema.safeParse({
        query: { startDate: "2024-01-01", endDate: "2025-12-31" },
      }).success,
      true,
    );
    assert.equal(
      customRangeQuerySchema.safeParse({
        query: { startDate: "2024-01-01", endDate: "2026-01-01" },
      }).success,
      false,
    );
    // A reversed range fails the ordering refine before the window check.
    assert.equal(
      customRangeQuerySchema.safeParse({
        query: { startDate: "2026-01-01", endDate: "2020-01-01" },
      }).success,
      false,
    );
  });

  it("customRangeQuerySchema compares offset-less timestamps as UTC", () => {
    // 2026-01-01 and 2026-01-01 00:00 denote the same UTC instant.
    assert.equal(
      customRangeQuerySchema.safeParse({
        query: { startDate: "2026-01-01", endDate: "2026-01-01 00:00" },
      }).success,
      true,
    );
    // 2024-01-01 -> 2026-01-01 00:00 is 731 UTC days, so it exceeds the cap.
    assert.equal(
      customRangeQuerySchema.safeParse({
        query: { startDate: "2024-01-01", endDate: "2026-01-01 00:00" },
      }).success,
      false,
    );
    // 11:00 UTC is earlier than 12:00 UTC even without an offset suffix.
    assert.equal(
      customRangeQuerySchema.safeParse({
        query: {
          startDate: "2026-01-01T12:00:00Z",
          endDate: "2026-01-01 11:00",
        },
      }).success,
      false,
    );
  });

  it("loginDurationSchema requires a bounded non-negative number", () => {
    assert.equal(
      loginDurationSchema.safeParse({ body: { durationSeconds: 0 } }).success,
      true,
    );
    assert.equal(
      loginDurationSchema.safeParse({ body: { durationSeconds: 3600 } }).success,
      true,
    );
    assert.equal(
      loginDurationSchema.safeParse({ body: { durationSeconds: 31536000 } }).success,
      true,
    );
    for (const bad of [-1, 31536001, Number.POSITIVE_INFINITY, "3600", null, {}]) {
      assert.equal(
        loginDurationSchema.safeParse({ body: { durationSeconds: bad } }).success,
        false,
        `durationSeconds=${String(bad)} should be rejected`,
      );
    }
    assert.equal(loginDurationSchema.safeParse({ body: {} }).success, false);
  });
});
