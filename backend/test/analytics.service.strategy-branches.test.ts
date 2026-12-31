import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { AnalyticsService } from "../src/services/analytics.service";

const originalRandom = Math.random;

afterEach(() => {
  Math.random = originalRandom;
});

describe("AnalyticsService.getApplicationStrategy branches", () => {
  const runWith = async (first: number, second: number) => {
    const values = [first, second];
    Math.random = () => values.shift() ?? 0;
    return new AnalyticsService().getApplicationStrategy("user-1");
  };

  it("recommends increasing volume for low-volume high-targeting searches", async () => {
    // floor(0.02 * 200) + 20 = 24 apps; floor(24 * (0.95 * 0.2 + 0.05)) = 5
    // responses -> 20.8% response rate, just above the 20% boundary.
    const result = await runWith(0.02, 0.95);

    assert.equal(result.totalApplications, 24);
    assert.equal(result.responseRate, 20.8);
    assert.equal(result.strategyType, "Low Volume, High Targeting");
    assert.match(result.advice, /slightly increase your application volume/);
  });

  it("keeps the balanced strategy for low volume and low response rate", async () => {
    // 20 apps and a single response -> 5%.
    const result = await runWith(0, 0);

    assert.equal(result.totalApplications, 20);
    assert.equal(result.responseRate, 5);
    assert.equal(result.strategyType, "Balanced");
    assert.match(result.advice, /balanced/);
  });
});
