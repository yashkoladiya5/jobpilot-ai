import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { clamp01, clampInt, mean, safeDivide, sum } from "../src/utils/math";

describe("Math aggregate and clamp helpers", () => {
  it("mean averages finite values and falls back for empty input", () => {
    assert.equal(mean([1, 2, 3]), 2);
    assert.equal(mean([Number.NaN, 2, 4]), 3);
    assert.equal(mean([], 7), 7);
    assert.equal(mean([Number.NaN]), 0);
  });

  it("sum adds only finite values", () => {
    assert.equal(sum([1, 2, 3]), 6);
    assert.equal(sum([1, Number.NaN, 2, Number.POSITIVE_INFINITY]), 3);
    assert.equal(sum([]), 0);
  });

  it("safeDivide guards zero denominators and non-finite operands", () => {
    assert.equal(safeDivide(10, 4), 2.5);
    assert.equal(safeDivide(1, 0, -1), -1);
    assert.equal(safeDivide(Number.NaN, 2), 0);
    assert.equal(safeDivide(1, Number.POSITIVE_INFINITY), 0);
  });

  it("clamp01 bounds values into the unit interval", () => {
    assert.equal(clamp01(0.5), 0.5);
    assert.equal(clamp01(-3), 0);
    assert.equal(clamp01(3), 1);
    assert.equal(clamp01(Number.NaN), 0);
  });

  it("clampInt rounds bounds and normalizes an inverted range", () => {
    assert.equal(clampInt(2.6, 1, 5), 3);
    assert.equal(clampInt(9, 1, 5), 5);
    assert.equal(clampInt(0, 1, 5), 1);
    assert.equal(clampInt(3, 5, 1), 3);
    assert.equal(clampInt(1.4, 1.2, 1.8), 1);
  });
});