import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  formatCompactNumber,
  formatDecimal,
  parseClampedInt,
  parseNonNegativeInt,
  roundNumber,
} from "../src/utils/numbers";

describe("Number formatting and clamping helpers", () => {
  it("formatDecimal fixes decimals and degrades non-finite input to zero", () => {
    assert.equal(formatDecimal(2.345, 2), "2.35");
    assert.equal(formatDecimal(7), "7.0");
    assert.equal(formatDecimal(Number.NaN), "0");
    assert.equal(formatDecimal(1.234, Number.NaN), "1.2");
    assert.equal(formatDecimal(1.234, -3), "1");
    assert.equal(formatDecimal(1.5, 99), "1.50000000000000000000");
  });

  it("roundNumber clamps places and normalizes negative zero", () => {
    assert.equal(roundNumber(2.567, 2), 2.57);
    assert.equal(roundNumber(2.5), 3);
    assert.equal(roundNumber(Number.NaN), 0);
    assert.equal(roundNumber(-0.4), 0);
    assert.ok(!Object.is(roundNumber(-0.4), -0));
    assert.equal(roundNumber(1.6, -1), 2);
  });

  it("formatCompactNumber promotes values at the unit rounding boundary", () => {
    assert.equal(formatCompactNumber(999), "999");
    assert.equal(formatCompactNumber(999.4), "999");
    assert.equal(formatCompactNumber(999.5), "1k");
    assert.equal(formatCompactNumber(999.6), "1k");
    assert.equal(formatCompactNumber(-999.6), "-1k");
    assert.equal(formatCompactNumber(1_260), "1.3k");
  });

  it("parseClampedInt clamps parsed values into the inclusive range", () => {
    assert.equal(parseClampedInt("5", 1, 10, 3), 5);
    assert.equal(parseClampedInt("0", 1, 10, 3), 1);
    assert.equal(parseClampedInt("99", 1, 10, 3), 10);
    assert.equal(parseClampedInt("abc", 1, 10, 3), 3);
    assert.equal(parseClampedInt(undefined, 1, 10, 3), 3);
  });

  it("parseClampedInt normalizes swapped bounds", () => {
    assert.equal(parseClampedInt("5", 10, 1, 3), 5);
    assert.equal(parseClampedInt("0", 10, 1, 3), 1);
    assert.equal(parseClampedInt("99", 10, 1, 3), 10);
  });

  it("parseNonNegativeInt falls back for absent, garbage, and negative values", () => {
    assert.equal(parseNonNegativeInt("7"), 7);
    assert.equal(parseNonNegativeInt("0"), 0);
    assert.equal(parseNonNegativeInt("-1"), 0);
    assert.equal(parseNonNegativeInt("7abc"), 0);
    assert.equal(parseNonNegativeInt(""), 0);
    assert.equal(parseNonNegativeInt(undefined, 4), 4);
  });
});