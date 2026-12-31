import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  formatCompactNumber,
  formatDecimal,
  parseIntWithDefault,
  parseBoolean,
  parseClampedInt,
  parseCurrency,
  parseNonNegativeInt,
  parsePercentage,
  parsePositiveInt,
  parsePositiveIntOrThrow,
  parseRange,
  percentile,
  roundNumber,
  toFiniteNumber,
  toOrdinal,
} from "../src/utils/numbers";
import { ApiError } from "../src/utils/ApiError";

describe("Number helper uncovered branches", () => {
  it("toFiniteNumber accepts numeric strings and booleans but rejects objects", () => {
    assert.equal(toFiniteNumber(undefined, 5), 5);
    assert.equal(toFiniteNumber(null, 5), 5);
    assert.equal(toFiniteNumber("   ", 5), 5);
    assert.equal(toFiniteNumber("1e3"), 1000);
    assert.equal(toFiniteNumber(false, 5), 0);
    assert.equal(toFiniteNumber(true, 5), 1);
    assert.equal(toFiniteNumber({}, 5), 5);
    assert.equal(toFiniteNumber([2], 5), 2);
  });

  it("integer parsers handle padded strings, leading zeros, numbers and bad lengths", () => {
    assert.equal(parsePositiveInt("  42  ", undefined), 42);
    assert.equal(parsePositiveInt(42, undefined), 42);
    assert.equal(parsePositiveInt("0", undefined), 0);
    assert.ok(Number.isNaN(parsePositiveInt(true, undefined)!));
    assert.equal(parsePositiveInt("0007", undefined), 7);
    assert.ok(Number.isNaN(parsePositiveInt("12345678901234567", undefined)!));

    assert.equal(parseIntWithDefault(" 15 ", 9), 15);
    assert.equal(parseIntWithDefault(12, 9), 12);
    assert.equal(parseIntWithDefault("00012", 9), 12);
    assert.equal(parseIntWithDefault("12345678901234567", 9), 9);
  });

  it("parsePositiveIntOrThrow falls back to usable fallback values and rejects zero", () => {
    assert.equal(parsePositiveIntOrThrow(undefined, 7, "bad"), 7);
    assert.equal(parsePositiveIntOrThrow("", 7, "bad"), 7);
    assert.throws(
      () => parsePositiveIntOrThrow("", 0, "bad"),
      (error: unknown) => error instanceof ApiError && error.statusCode === 400,
    );
  });

  it("parseBoolean handles literals, booleans, numbers and blank values", () => {
    assert.equal(parseBoolean(undefined, true), true);
    assert.equal(parseBoolean(null, true), true);
    assert.equal(parseBoolean("", true), true);
    assert.equal(parseBoolean("  TRUE "), true);
    assert.equal(parseBoolean(" on "), true);
    assert.equal(parseBoolean(1), true);
    assert.equal(parseBoolean(0), false);
    assert.equal(parseBoolean(true), true);
    assert.equal(parseBoolean(false), false);
    assert.equal(parseBoolean("no", true), false);
    assert.equal(parseBoolean("maybe", true), true);
  });

  it("parseNonNegativeInt and parseClampedInt cover numeric and fractional values", () => {
    assert.equal(parseNonNegativeInt(7), 7);
    assert.equal(parseNonNegativeInt(" 8 "), 8);
    assert.equal(parseNonNegativeInt(Number.NaN, 4), 4);
    assert.equal(parseNonNegativeInt(true, 4), 4);
    assert.equal(parseClampedInt("2.9", 1, 10, 5), 5);
    assert.equal(parseClampedInt(4, 1, 10, 5), 4);
    assert.equal(parseClampedInt("99999999999999999", 1, 10, 5), 5);
  });

  it("formatDecimal and roundNumber clamp decimal counts and normalize non-finite input", () => {
    assert.equal(formatDecimal(Number.POSITIVE_INFINITY), "0");
    assert.equal(formatDecimal(1.5, Number.NaN), "1.5");
    assert.equal(formatDecimal(1.5, Number.POSITIVE_INFINITY), "1.5");
    assert.equal(formatDecimal(1.5, -2), "2");
    assert.equal(roundNumber(Number.POSITIVE_INFINITY), 0);
    assert.equal(roundNumber(1.5, Number.NaN), 2);
    assert.equal(roundNumber(1.5, -2), 2);
    assert.equal(roundNumber(1.5, 99), 1.5);
    assert.equal(roundNumber(Number.MAX_VALUE, 2), Number.MAX_VALUE);
  });

  it("parseCurrency handles every sign/parenthesis and locale grouping form", () => {
    assert.equal(parseCurrency("1,234"), 1234);
    assert.equal(parseCurrency("12,345"), 12345);
    assert.equal(parseCurrency("1.234,5"), 1234.5);
    assert.equal(parseCurrency("1,234.5"), 1234.5);
    assert.equal(parseCurrency("42-"), -42);
    assert.equal(parseCurrency("(42)-", 9), 9);
    assert.equal(parseCurrency("$-0"), 0);
    assert.equal(parseCurrency("₽ 1 234,50"), 1234.5);
    assert.equal(parseCurrency(Number.POSITIVE_INFINITY, 9), 9);
    assert.equal(parseCurrency(" - ", 9), 9);
  });

  it("toOrdinal handles negative teens, hundreds and non-finite input", () => {
    assert.equal(toOrdinal(-11), "-11th");
    assert.equal(toOrdinal(-21), "-21st");
    assert.equal(toOrdinal(101), "101st");
    assert.equal(toOrdinal(112), "112th");
    assert.equal(toOrdinal(Number.POSITIVE_INFINITY), "");
    assert.equal(toOrdinal(Number.NaN), "");
  });

  it("parseRange accepts decimals, unicode dashes and rejects malformed bounds", () => {
    assert.deepEqual(parseRange("  1.5 — 2.5 "), { min: 1.5, max: 2.5 });
    assert.deepEqual(parseRange("-2--1"), { min: -2, max: -1 });
    assert.deepEqual(parseRange("5 to -5"), { min: -5, max: 5 });
    assert.equal(parseRange("1.2.3-4"), null);
    assert.equal(parseRange(undefined), null);
  });

  it("formatCompactNumber covers zero, NaN and exact unit boundaries", () => {
    assert.equal(formatCompactNumber(Number.NaN), "0");
    assert.equal(formatCompactNumber(0), "0");
    assert.equal(formatCompactNumber(0.5), "1");
    assert.equal(formatCompactNumber(1000), "1k");
    assert.equal(formatCompactNumber(1_500), "1.5k");
    assert.equal(formatCompactNumber(1_000_000), "1M");
    assert.equal(formatCompactNumber(1_000_000_000), "1B");
    assert.equal(formatCompactNumber(-999_949), "-999.9k");
  });

  it("percentile clamps p into [0,100] and falls back for empty or invalid input", () => {
    assert.equal(percentile([], 50, 7), 7);
    assert.equal(percentile([Number.NaN], 50, 7), 7);
    assert.equal(percentile([1, 2, 3], Number.NaN, 7), 7);
    assert.equal(percentile([3, 1, 2], -10), 1);
    assert.equal(percentile([3, 1, 2], 110), 3);
    assert.equal(percentile([10], 50), 10);
    assert.equal(percentile([0, 10], 25), 2.5);
  });

  it("parsePercentage clamps numeric input and rejects non-numeric shapes", () => {
    assert.equal(parsePercentage(Number.NaN, 4), 4);
    assert.equal(parsePercentage(-5, 4), 0);
    assert.equal(parsePercentage(125, 4), 100);
    assert.equal(parsePercentage("82.%"), 82);
    assert.equal(parsePercentage("  +.5 % ", 4), 0.5);
    assert.equal(parsePercentage("1e2", 4), 4);
    assert.equal(parsePercentage("   ", 4), 4);
    assert.equal(parsePercentage(null, 4), 4);
  });
});
