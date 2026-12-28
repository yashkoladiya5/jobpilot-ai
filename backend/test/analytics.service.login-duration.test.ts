import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { AnalyticsService } from "../src/services/analytics.service";
import { ApiError } from "../src/utils/ApiError";

describe("AnalyticsService.trackLoginDuration", () => {
  it("returns the tracked session for a valid duration", async () => {
    const service = new AnalyticsService();
    const result = await service.trackLoginDuration("user-1", 3600);

    assert.equal(result.userId, "user-1");
    assert.equal(result.durationSeconds, 3600);
    assert.equal(result.durationMinutes, "60.00");
  });

  it("accepts the one-year boundary", async () => {
    const service = new AnalyticsService();
    const result = await service.trackLoginDuration("user-1", 31536000);
    assert.equal(result.durationSeconds, 31536000);
  });

  it("rejects negative, oversized, and non-finite durations with a 400", async () => {
    const service = new AnalyticsService();
    for (const bad of [-1, 31536001, Number.POSITIVE_INFINITY, Number.NaN]) {
      await assert.rejects(
        () => service.trackLoginDuration("user-1", bad),
        (error: unknown) => {
          assert.ok(error instanceof ApiError);
          assert.equal(error.statusCode, 400);
          return true;
        },
        `durationSeconds=${String(bad)} should be rejected`,
      );
    }
  });
});