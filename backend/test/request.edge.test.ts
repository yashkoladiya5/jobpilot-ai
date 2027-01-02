import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  isSafeHttpUrl,
  parseQueryEnum,
  parseQueryInt,
  requireStringArray,
} from "../src/utils/request";

describe("Request helper boundary edge cases", () => {
  it("parses the full signed safe-integer range in parseQueryInt", () => {
    assert.equal(
      parseQueryInt(String(Number.MIN_SAFE_INTEGER), 0, {
        min: Number.MIN_SAFE_INTEGER,
      }),
      Number.MIN_SAFE_INTEGER,
    );
    assert.equal(
      parseQueryInt(String(Number.MAX_SAFE_INTEGER), 0, {
        max: Number.MAX_SAFE_INTEGER,
      }),
      Number.MAX_SAFE_INTEGER,
    );
    assert.equal(
      parseQueryInt(["10", String(Number.MIN_SAFE_INTEGER)], 0),
      Number.MIN_SAFE_INTEGER,
    );
    // One digit beyond the safe range still falls back.
    assert.equal(parseQueryInt("90071992547409910", 7), 7);
    assert.equal(parseQueryInt("-90071992547409910", 7), 7);
  });

  it("normalizes negative zero query values to plain zero", () => {
    const parsed = parseQueryInt("-0", 9);
    assert.equal(parsed, 0);
    assert.equal(Object.is(parsed, -0), false);
  });

  it("rejects whitespace, C1 controls, and malformed URLs in isSafeHttpUrl", () => {
    assert.equal(isSafeHttpUrl("https://example.com/jobs"), true);
    assert.equal(isSafeHttpUrl(" https://example.com/jobs "), true);
    assert.equal(isSafeHttpUrl("https://example.com/a b"), false);
    assert.equal(isSafeHttpUrl("https://example.com/\u0085"), false);
    assert.equal(isSafeHttpUrl("https://example.com/\u009f"), false);
    assert.equal(isSafeHttpUrl("https://example.com/\u0001"), false);
    assert.equal(isSafeHttpUrl("not a url"), false);
    assert.equal(isSafeHttpUrl(null), false);
  });

  it("floors fractional and negative maxItems caps in requireStringArray", () => {
    assert.deepEqual(
      requireStringArray([" a ", "a", "", "b", "c"], "bad list", 2.9),
      ["a", "b"],
    );
    assert.deepEqual(
      requireStringArray(["a", "b"], "bad list", -3),
      [],
    );
    assert.deepEqual(
      requireStringArray(["a", "b"], "bad list", Number.NaN),
      [],
    );
  });

  it("trims enum query values and ignores non-string or blank candidates", () => {
    const allowed = ["asc", "desc"] as const;
    assert.equal(parseQueryEnum("  asc  ", allowed, "desc"), "asc");
    assert.equal(parseQueryEnum(["desc", " asc "], allowed, "desc"), "asc");
    assert.equal(parseQueryEnum(["asc", ""], allowed, "desc"), "desc");
    assert.equal(parseQueryEnum(42, allowed, "desc"), "desc");
    assert.equal(parseQueryEnum(undefined, allowed, "desc"), "desc");
  });
});
