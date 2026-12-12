import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { clampPercent, lerp, formatPercent, progressPercent } from "../src/utils/math";

describe("Math extended helpers", () => {
  it("clampPercent bounds values to 0-100", () => {
    assert.equal(clampPercent(150), 100);
    assert.equal(clampPercent(-5), 0);
    assert.equal(clampPercent(42), 42);
  });

  it("lerp interpolates and clamps t into [0, 1]", () => {
    assert.equal(lerp(0, 100, 0.5), 50);
    assert.equal(lerp(0, 100, 2), 100);
    assert.equal(lerp(0, 100, -1), 0);
  });

  it("lerp returns start for non-finite inputs", () => {
    assert.equal(lerp(10, 20, Number.NaN), 10);
    assert.equal(lerp(Number.NaN, 20, 0.5), 0);
  });

  it("formatPercent rounds and appends a percent sign", () => {
    assert.equal(formatPercent(67.4), "67%");
    assert.equal(formatPercent(120), "100%");
    assert.equal(formatPercent(Number.NaN), "0%");
  });

  it("progressPercent maps a value into a 0-100 range", () => {
    assert.equal(progressPercent(50, 0, 200), 25);
    assert.equal(progressPercent(500, 0, 100), 100);
    assert.equal(progressPercent(5, 10, 10), 0);
    assert.equal(progressPercent(5, 10, 0), 0);
  });
});
