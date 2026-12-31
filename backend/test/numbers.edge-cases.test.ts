import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  formatCompactNumber,
  formatDecimal,
  parseClampedInt,
  parseCurrency,
  parsePercentage,
  parsePositiveInt,
  toOrdinal,
  toFiniteNumber,
} from "../src/utils/numbers";
import { ApiError } from "../src/utils/ApiError";

describe("Number edge cases for parsing and negative zero", () => {
  it("parseCurrency never returns negative zero for signed or parenthesized zero", () => {
    assert.equal(parseCurrency("-0"), 0);
    assert.equal(parseCurrency("-$0.00"), 0);
    assert.equal(parseCurrency("(0)"), 0);
    assert.equal(parseCurrency("($0.00)"), 0);
    assert.equal(Object.is(parseCurrency("-0"), -0), false);
    assert.equal(Object.is(parseCurrency("(0)"), -0), false);
    assert.equal(Object.is(parseCurrency(-0), -0), false);
  });

  it("parseCurrency validates grouping and locale separators", () => {
    assert.equal(parseCurrency("1,234,567.89"), 1234567.89);
    assert.equal(parseCurrency("1.234.567,89 €"), 1234567.89);
    assert.equal(parseCurrency("12,34"), 12.34);
    assert.equal(parseCurrency("12,345", 7), 12345);
    assert.equal(parseCurrency("1,23,4", 7), 7);
    assert.equal(parseCurrency("()", 7), 7);
    assert.equal(parseCurrency("(42", 7), 7);
    assert.equal(parseCurrency("0x10", 7), 7);
  });

  it("parseCurrency accepts numeric inputs and non-positive fallback values", () => {
    assert.equal(parseCurrency(12.5), 12.5);
    assert.equal(parseCurrency(-7), -7);
    assert.equal(parseCurrency(Number.NaN, -3), -3);
    assert.equal(parseCurrency(undefined, 9), 9);
    assert.equal(parseCurrency(null, 9), 9);
    assert.equal(parseCurrency("   ", 9), 9);
  });

  it("parsePositiveInt returns NaN for non-digit and oversized values", () => {
    assert.ok(Number.isNaN(parsePositiveInt("0x10", undefined)!));
    assert.ok(Number.isNaN(parsePositiveInt("1.5", undefined)!));
    assert.ok(Number.isNaN(parsePositiveInt("9007199254740992", undefined)!));
    assert.equal(parsePositiveInt("9007199254740991", undefined), 9007199254740991);
  });

  it("parseClampedInt clamps even when the fallback is outside the range", () => {
    assert.equal(parseClampedInt(undefined, 1, 5, 99), 5);
    assert.equal(parseClampedInt("", 1, 5, -10), 1);
    assert.equal(parseClampedInt("3.9", 1, 5, 2), 2);
    assert.equal(parseClampedInt("3", 1, 5, 2), 3);
  });

  it("parsePercentage accepts leading decimals, signs and rejects malformed values", () => {
    assert.equal(parsePercentage(".5%"), 0.5);
    assert.equal(parsePercentage("+25.0%"), 25);
    assert.equal(parsePercentage("-0%"), 0);
    assert.equal(parsePercentage(" 100 ", 1), 100);
    assert.equal(parsePercentage("Infinity", 4), 4);
    assert.equal(parsePercentage(true, 4), 4);
    assert.equal(parsePercentage(Number.POSITIVE_INFINITY, 4), 4);
  });

  it("formatDecimal and toFiniteNumber normalize awkward numeric inputs", () => {
    assert.equal(formatDecimal(-0, 1), "0.0");
    assert.equal(formatDecimal(1.2, 1.9), "1.2");
    assert.equal(formatDecimal(1.2, Number.POSITIVE_INFINITY), "1.2");
    assert.equal(toFiniteNumber(true, 7), 1);
    assert.equal(toFiniteNumber(false, 7), 0);
    assert.equal(toFiniteNumber("0x10", 7), 16);
    assert.equal(toFiniteNumber({}, 7), 7);
  });

  it("formatCompactNumber handles large magnitudes and negative boundary values", () => {
    assert.equal(formatCompactNumber(1_500_000_000), "1.5B");
    assert.equal(formatCompactNumber(-999_950_000), "-1B");
    assert.equal(formatCompactNumber(-999_950), "-1M");
    assert.equal(formatCompactNumber(999), "999");
    assert.equal(formatCompactNumber(-999), "-999");
  });

  it("toOrdinal handles 11th-13th across hundreds and truncates fractions", () => {
    assert.equal(toOrdinal(211), "211th");
    assert.equal(toOrdinal(212), "212th");
    assert.equal(toOrdinal(213), "213th");
    assert.equal(toOrdinal(-112), "-112th");
    assert.equal(toOrdinal(0), "0th");
  });

  it("parsePositiveIntOrThrow exposes bad request errors", () => {
    assert.throws(
      () => {
        const { parsePositiveIntOrThrow } = require("../src/utils/numbers") as typeof import("../src/utils/numbers");
        parsePositiveIntOrThrow("9007199254740992", 1, "Limit too large");
      },
      (error: unknown) => error instanceof ApiError && error.statusCode === 400,
    );
  });
});
