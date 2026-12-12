import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { aiListQuerySchema, aiIdParamSchema } from "../src/validators/ai.validator";
import { coverLetterListQuerySchema } from "../src/validators/cover-letter.validator";
import { analyticsRangeQuerySchema } from "../src/validators/analytics.validator";
import { dashboardStatsQuerySchema } from "../src/validators/dashboard.validator";

describe("Query schema additions", () => {
  it("aiListQuerySchema accepts empty and bounded pagination", () => {
    assert.equal(aiListQuerySchema.safeParse({ query: {} }).success, true);
    assert.equal(
      aiListQuerySchema.safeParse({ query: { page: "2", limit: "50" } }).success,
      true,
    );
  });

  it("aiListQuerySchema rejects out-of-range limits and pages", () => {
    assert.equal(
      aiListQuerySchema.safeParse({ query: { limit: "500" } }).success,
      false,
    );
    assert.equal(
      aiListQuerySchema.safeParse({ query: { page: "0" } }).success,
      false,
    );
  });

  it("aiIdParamSchema requires a non-blank id bounded to 64 chars", () => {
    assert.equal(aiIdParamSchema.safeParse({ params: { id: "abc" } }).success, true);
    assert.equal(aiIdParamSchema.safeParse({ params: { id: "  " } }).success, false);
    assert.equal(
      aiIdParamSchema.safeParse({ params: { id: "x".repeat(65) } }).success,
      false,
    );
  });

  it("coverLetterListQuerySchema normalizes tone and caps the limit", () => {
    const ok = coverLetterListQuerySchema.safeParse({
      query: { tone: "  Professional ", limit: "20" },
    });
    assert.equal(ok.success, true);
    if (ok.success) assert.equal(ok.data.query.tone, "professional");
    assert.equal(
      coverLetterListQuerySchema.safeParse({ query: { tone: "sarcastic" } }).success,
      false,
    );
  });

  it("analyticsRangeQuerySchema accepts absent bounds and ordered ranges", () => {
    assert.equal(analyticsRangeQuerySchema.safeParse({ query: {} }).success, true);
    assert.equal(
      analyticsRangeQuerySchema.safeParse({
        query: { startDate: "2025-01-01", endDate: "2025-02-01" },
      }).success,
      true,
    );
  });

  it("analyticsRangeQuerySchema rejects reversed and malformed ranges", () => {
    assert.equal(
      analyticsRangeQuerySchema.safeParse({
        query: { startDate: "2025-03-01", endDate: "2025-01-01" },
      }).success,
      false,
    );
    assert.equal(
      analyticsRangeQuerySchema.safeParse({ query: { startDate: "nope" } }).success,
      false,
    );
  });

  it("dashboardStatsQuerySchema only allows known ranges", () => {
    assert.equal(
      dashboardStatsQuerySchema.safeParse({ query: { range: "30d" } }).success,
      true,
    );
    assert.equal(
      dashboardStatsQuerySchema.safeParse({ query: { range: "2y" } }).success,
      false,
    );
  });
});
