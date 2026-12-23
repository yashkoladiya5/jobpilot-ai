import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { percentile } from "../src/utils/numbers";

describe("percentile", () => {
  it("returns the median for p=50 on an odd-length list", () => {
    assert.equal(percentile([5, 1, 3, 9, 7], 50), 5);
  });

  it("interpolates between order statistics for even-length lists", () => {
    assert.equal(percentile([1, 2, 3, 4], 50), 2.5);
  });

  it("clamps p outside [0, 100] to the extremes", () => {
    assert.equal(percentile([10, 20, 30], -5), 10);
    assert.equal(percentile([10, 20, 30], 250), 30);
  });

  it("drops non-finite entries before ranking", () => {
    assert.equal(percentile([Number.NaN, 4, 8, 2, Number.POSITIVE_INFINITY], 50), 4);
  });

  it("returns the fallback for empty or all-invalid input", () => {
    assert.equal(percentile([], 50), 0);
    assert.equal(percentile([Number.NaN], 50, -1), -1);
  });

  it("returns the fallback for a non-finite percentile", () => {
    assert.equal(percentile([1, 2, 3], Number.NaN, 7), 7);
  });
});