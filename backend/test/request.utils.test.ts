import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { isSafeHttpUrl, requireStringArray, sanitizeHeaderValue } from "../src/utils/request";
import { ApiError } from "../src/utils/ApiError";

describe("Request Utilities Unit Tests", () => {
  it("requireStringArray returns valid string array", () => {
    const list = ["react", "flutter", "typescript"];
    const result = requireStringArray(list, "Invalid array");
    assert.deepEqual(result, list);
  });

  it("requireStringArray accepts empty string array", () => {
    const empty: string[] = [];
    const result = requireStringArray(empty, "Invalid array");
    assert.deepEqual(result, []);
  });

  it("requireStringArray throws badRequest ApiError on non-array inputs", () => {
    assert.throws(
      () => requireStringArray("not an array", "Expected array of strings"),
      (err: unknown) => err instanceof ApiError && err.statusCode === 400
    );

    assert.throws(
      () => requireStringArray(null, "Expected array of strings"),
      (err: unknown) => err instanceof ApiError && err.statusCode === 400
    );

    assert.throws(
      () => requireStringArray([1, "flutter", 3], "Expected array of strings"),
      (err: unknown) => err instanceof ApiError && err.statusCode === 400
    );
  });
});

describe("Request enum helper", () => {
  it("accepts allowed values and falls back otherwise", async () => {
    const { parseQueryEnum } = await import("../src/utils/request");
    const allowed = ["asc", "desc"] as const;
    assert.equal(parseQueryEnum("asc", allowed, "desc"), "asc");
    assert.equal(parseQueryEnum(["desc", "asc"], allowed, "asc"), "asc");
    assert.equal(parseQueryEnum("sideways", allowed, "desc"), "desc");
    assert.equal(parseQueryEnum(undefined, allowed, "desc"), "desc");
  });
  it("sanitizeHeaderValue strips all control characters", () => {
    assert.equal(sanitizeHeaderValue("  hello  "), "hello");
    assert.equal(sanitizeHeaderValue("a\r\nb\u0000c\u0001d\u007fe"), "abcde");
    assert.equal(sanitizeHeaderValue("a\u0085b\u009fc"), "abc");
    assert.equal(sanitizeHeaderValue("\u0000\r\n", "fallback"), "fallback");
    assert.equal(sanitizeHeaderValue(42, "fallback"), "fallback");
  });
  it("sanitizeHeaderValue truncates by code point without splitting surrogates", () => {
    assert.equal(sanitizeHeaderValue("😀😀😀", "", 2), "😀😀");
    assert.equal(sanitizeHeaderValue("héllo", "", 3), "hél");
  });
  it("isSafeHttpUrl rejects credentials and control characters", () => {
    assert.equal(isSafeHttpUrl("https://example.com/jobs"), true);
    assert.equal(isSafeHttpUrl("http://example.com"), true);
    assert.equal(isSafeHttpUrl("ftp://example.com"), false);
    assert.equal(isSafeHttpUrl("https://user:pass@example.com"), false);
    assert.equal(isSafeHttpUrl("https://example.com/\u0001"), false);
    assert.equal(isSafeHttpUrl(42), false);
  });
});
