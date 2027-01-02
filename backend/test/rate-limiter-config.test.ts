import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  RATE_LIMITS,
  retryAfterSecondsForWindow,
} from "../src/middleware/rateLimiter";
import { jobListQuerySchema } from "../src/validators/job.validator";

describe("Rate limit configuration", () => {
  it("every quota has a positive window and max", () => {
    for (const [name, limit] of Object.entries(RATE_LIMITS)) {
      assert.ok(limit.windowMs > 0, `${name} windowMs must be positive`);
      assert.ok(limit.max > 0, `${name} max must be positive`);
      assert.ok(limit.message.length > 0, `${name} needs a message`);
    }
  });

  it("auth attempts are stricter than general api calls", () => {
    assert.ok(RATE_LIMITS.auth.max < RATE_LIMITS.api.max);
    assert.equal(RATE_LIMITS.auth.skipSuccessfulRequests, true);
  });

  it("uploads and AI calls use an hourly window", () => {
    assert.equal(RATE_LIMITS.upload.windowMs, 60 * 60 * 1000);
    assert.equal(RATE_LIMITS.ai.windowMs, 60 * 60 * 1000);
  });

  it("converts every window into a whole-second Retry-After hint", () => {
    for (const [name, limit] of Object.entries(RATE_LIMITS)) {
      const seconds = retryAfterSecondsForWindow(limit.windowMs);
      assert.ok(Number.isInteger(seconds) && seconds > 0, name);
      assert.equal(seconds, Math.ceil(limit.windowMs / 1000), name);
    }
    assert.equal(retryAfterSecondsForWindow(0), 60);
    assert.equal(retryAfterSecondsForWindow(Number.NaN), 60);
    assert.equal(retryAfterSecondsForWindow(-5), 60);
  });
});

describe("jobListQuerySchema", () => {
  it("accepts an empty query", () => {
    assert.equal(jobListQuerySchema.safeParse({ query: {} }).success, true);
  });

  it("rejects a reversed date range", () => {
    const result = jobListQuerySchema.safeParse({
      query: { dateFrom: "2025-05-01", dateTo: "2025-01-01" },
    });
    assert.equal(result.success, false);
  });

  it("rejects out-of-range pagination", () => {
    assert.equal(
      jobListQuerySchema.safeParse({ query: { page: "0" } }).success,
      false,
    );
    assert.equal(
      jobListQuerySchema.safeParse({ query: { limit: "101" } }).success,
      false,
    );
  });
});
