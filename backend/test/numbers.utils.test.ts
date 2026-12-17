import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parsePositiveInt, parseIntWithDefault, parsePositiveIntOrThrow, parseBoolean, toFiniteNumber, parseCurrency } from "../src/utils/numbers";
import { ApiError } from "../src/utils/ApiError";

describe("Numbers Utilities Unit Tests", () => {
  it("parsePositiveInt parses positive integer strings and returns fallback for empty", () => {
    assert.equal(parsePositiveInt("42", undefined), 42);
    assert.equal(parsePositiveInt("100", 10), 100);
    assert.equal(parsePositiveInt("", 5), 5);
    assert.equal(parsePositiveInt(null, 10), 10);
    assert.equal(parsePositiveInt(undefined, undefined), undefined);
    assert.ok(isNaN(parsePositiveInt("abc", undefined)!));
    assert.ok(isNaN(parsePositiveInt("12abc", undefined)!));
    assert.ok(isNaN(parsePositiveInt("-5", undefined)!));
  });

  it("parseIntWithDefault provides fallback on invalid or negative numbers", () => {
    assert.equal(parseIntWithDefault("15", 10), 15);
    assert.equal(parseIntWithDefault("0", 10), 0);
    assert.equal(parseIntWithDefault("-5", 10), 10);
    assert.equal(parseIntWithDefault("invalid", 10), 10);
    assert.equal(parseIntWithDefault(null, 20), 20);
  });

  it("parsePositiveIntOrThrow returns valid integer or throws badRequest ApiError", () => {
    assert.equal(parsePositiveIntOrThrow("25", 10, "Invalid limit"), 25);
    assert.equal(parsePositiveIntOrThrow("", 10, "Invalid limit"), 10);

    assert.throws(
      () => parsePositiveIntOrThrow("0", 0, "Limit must be at least 1"),
      (err: unknown) => err instanceof ApiError && err.statusCode === 400
    );

    assert.throws(
      () => parsePositiveIntOrThrow("not-a-number", 1, "Limit must be a number"),
      (err: unknown) => err instanceof ApiError && err.statusCode === 400
    );
  });

  it("parseBoolean understands truthy/falsy literals and falls back otherwise", () => {
    assert.equal(parseBoolean("true"), true);
    assert.equal(parseBoolean("YES"), true);
    assert.equal(parseBoolean("0"), false);
    assert.equal(parseBoolean("off"), false);
    assert.equal(parseBoolean(undefined, true), true);
    assert.equal(parseBoolean("maybe", false), false);
  });
});

describe("Number percentage helper", () => {
  it("parses percent strings and clamps the range", async () => {
    const { parsePercentage } = await import("../src/utils/numbers");
    assert.equal(parsePercentage("82.5%"), 82.5);
    assert.equal(parsePercentage(120), 100);
    assert.equal(parsePercentage(-5), 0);
    assert.equal(parsePercentage("nope", 10), 10);
    assert.equal(parsePercentage(" 82.5 % ", 0), 82.5);
    assert.equal(parsePercentage("82%junk", 10), 10);
    assert.equal(parsePercentage("82 5", 10), 10);
    assert.equal(parsePercentage("82%%", 10), 10);
  });
  it("toFiniteNumber treats blank strings and non-finite values as absent", () => {
    assert.equal(toFiniteNumber("  ", 7), 7);
    assert.equal(toFiniteNumber("", 7), 7);
    assert.equal(toFiniteNumber("42.5", 0), 42.5);
    assert.equal(toFiniteNumber(Number.NaN, 7), 7);
    assert.equal(toFiniteNumber(Number.POSITIVE_INFINITY, 7), 7);
    assert.equal(toFiniteNumber(null, 7), 7);
  });
  it("parseCurrency handles symbols, signs, and locale separators", () => {
    assert.equal(parseCurrency("$1,234.56"), 1234.56);
    assert.equal(parseCurrency("€1.234,56"), 1234.56);
    assert.equal(parseCurrency("-$1,234.56"), -1234.56);
    assert.equal(parseCurrency("$-100"), -100);
    assert.equal(parseCurrency("(42)"), -42);
    assert.equal(parseCurrency("not money", 5), 5);
    assert.equal(parseCurrency(Number.NaN, 5), 5);
  });
});
