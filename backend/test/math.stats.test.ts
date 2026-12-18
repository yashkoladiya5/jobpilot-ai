import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { median, percentChange, variance } from "../src/utils/math";

describe("Math stats helpers", () => {
  it("percentChange handles growth, decline, and zero baselines", () => {
    assert.equal(percentChange(100, 150), 50);
    assert.equal(percentChange(100, 50), -50);
    assert.equal(percentChange(-100, -50), 50);
    assert.equal(percentChange(0, 50), 0);
    assert.equal(percentChange(0, 50, 100), 100);
    assert.equal(percentChange(Number.NaN, 5), 0);
  });

  it("median averages the middle pair for even counts and ignores NaN", () => {
    assert.equal(median([3, 1, 2]), 2);
    assert.equal(median([4, 1, 3, 2]), 2.5);
    assert.equal(median([Number.NaN, 5], 7), 5);
    assert.equal(median([], 7), 7);
    assert.equal(median([]), 0);
  });

  it("variance computes population variance and needs two finite values", () => {
    assert.equal(variance([2, 4, 4, 4, 5, 5, 7, 9]), 4);
    assert.equal(variance([1]), 0);
    assert.equal(variance([]), 0);
    assert.equal(variance([Number.NaN, 2]), 0);
  });
});
