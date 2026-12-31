import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  customRangeQuerySchema,
  loginDurationSchema,
} from "../src/validators/analytics.validator";

describe("analytics validator date range edges", () => {
  it("trims surrounding whitespace around valid range bounds", () => {
    const parsed = customRangeQuerySchema.safeParse({
      query: {
        startDate: " 2026-01-01 ",
        endDate: "\t2026-01-31\n",
      },
    });

    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.query.startDate, "2026-01-01");
      assert.equal(parsed.data.query.endDate, "2026-01-31");
    }
  });

  it("rejects oversized bounds and non-ISO date shapes", () => {
    assert.equal(
      customRangeQuerySchema.safeParse({
        query: {
          startDate: "x".repeat(41),
          endDate: "2026-01-31",
        },
      }).success,
      false,
    );

    for (const bad of [
      "01/01/2026",
      "2026-1-1",
      "2026-01-01T25:00",
      "2026-01-01T10:60",
      "2026-01-01T10:00:60",
      "2026-01-01T10:00+25:00",
    ]) {
      assert.equal(
        customRangeQuerySchema.safeParse({
          query: { startDate: bad, endDate: "2026-12-31" },
        }).success,
        false,
        `startDate=${bad} should be rejected`,
      );
    }
  });

  it("orders timestamps using their offsets rather than the wall-clock text", () => {
    // 12:00+02:00 is 10:00Z, which is after 09:00Z.
    assert.equal(
      customRangeQuerySchema.safeParse({
        query: {
          startDate: "2026-01-01T12:00:00+02:00",
          endDate: "2026-01-01T09:00:00Z",
        },
      }).success,
      false,
    );
    // 12:00+02:00 (10:00Z) is before 11:00Z.
    assert.equal(
      customRangeQuerySchema.safeParse({
        query: {
          startDate: "2026-01-01T12:00:00+02:00",
          endDate: "2026-01-01T11:00:00Z",
        },
      }).success,
      true,
    );
  });

  it("accepts the exact 730-day window and rejects one day more with times", () => {
    assert.equal(
      customRangeQuerySchema.safeParse({
        query: {
          startDate: "2024-01-01T00:00:00Z",
          endDate: "2025-12-31T00:00:00Z",
        },
      }).success,
      true,
    );
    assert.equal(
      customRangeQuerySchema.safeParse({
        query: {
          startDate: "2024-01-01T00:00:00Z",
          endDate: "2026-01-01T00:00:01Z",
        },
      }).success,
      false,
    );
  });

  it("keeps the login duration boundary exact", () => {
    assert.equal(
      loginDurationSchema.safeParse({ body: { durationSeconds: 0 } }).success,
      true,
    );
    assert.equal(
      loginDurationSchema.safeParse({ body: { durationSeconds: 31536000 } }).success,
      true,
    );
    assert.equal(
      loginDurationSchema.safeParse({ body: { durationSeconds: 31536000.1 } }).success,
      false,
    );
  });
});
