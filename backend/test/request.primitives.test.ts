import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ApiError } from "../src/utils/ApiError";
import {
  normalizeQueryArray,
  optionalStringArray,
  optionalTrimmedString,
  parseOptionalStringParam,
  parseQueryBoolean,
  parseQueryInt,
  requireRecord,
} from "../src/utils/request";

describe("Request body and query primitives", () => {
  it("optionalTrimmedString trims and rejects blanks and non-strings", () => {
    assert.equal(optionalTrimmedString("  x  "), "x");
    assert.equal(optionalTrimmedString("   "), undefined);
    assert.equal(optionalTrimmedString(""), undefined);
    assert.equal(optionalTrimmedString(42), undefined);
    assert.equal(optionalTrimmedString(undefined), undefined);
  });

  it("optionalStringArray cleans, dedupes, and caps the list", () => {
    assert.deepEqual(optionalStringArray([" a ", "a", "", "b", 3]), ["a", "b"]);
    assert.deepEqual(optionalStringArray("not-an-array"), []);
    assert.deepEqual(optionalStringArray(["a", "b", "c"], 2), ["a", "b"]);
    assert.deepEqual(optionalStringArray(["a"], 0), []);
  });

  it("normalizeQueryArray accepts single values and repeated params", () => {
    assert.deepEqual(normalizeQueryArray("tag"), ["tag"]);
    assert.deepEqual(normalizeQueryArray(["tag", "tag", ""]), ["tag"]);
    assert.deepEqual(normalizeQueryArray([1, "ok"]), ["ok"]);
    assert.deepEqual(normalizeQueryArray(["a", "b", "c"], 2), ["a", "b"]);
  });

  it("parseOptionalStringParam takes the last repeated value and caps code points", () => {
    assert.equal(parseOptionalStringParam(["first", "second"]), "second");
    assert.equal(parseOptionalStringParam("  padded  "), "padded");
    assert.equal(parseOptionalStringParam("   "), undefined);
    assert.equal(parseOptionalStringParam("héllo", 3), "hél");
    assert.equal(parseOptionalStringParam("a\u{1f600}b", 2), "a\u{1f600}");
  });

  it("parseQueryBoolean accepts literals and keeps the last repeated value", () => {
    assert.equal(parseQueryBoolean("yes"), true);
    assert.equal(parseQueryBoolean("off"), false);
    assert.equal(parseQueryBoolean(["true", "false"]), false);
    assert.equal(parseQueryBoolean("maybe", true), true);
    assert.equal(parseQueryBoolean(undefined), false);
  });

  it("parseQueryInt clamps into bounds and uses the last repeated value", () => {
    assert.equal(parseQueryInt("5", 0, { min: 1, max: 10 }), 5);
    assert.equal(parseQueryInt("99", 0, { max: 10 }), 10);
    assert.equal(parseQueryInt("-3", 0, { min: 1 }), 1);
    assert.equal(parseQueryInt(["3", "8"], 0), 8);
    assert.equal(parseQueryInt("abc", 7), 7);
    assert.equal(parseQueryInt("2.5", 4), 4);
  });

  it("requireRecord accepts plain objects and rejects everything else", () => {
    assert.deepEqual(requireRecord({ a: 1 }, "msg"), { a: 1 });
    const nullProto = requireRecord(Object.create(null), "msg");
    assert.equal(Object.getPrototypeOf(nullProto), null);
    const isBadRequest = (err: unknown): boolean =>
      err instanceof ApiError && err.statusCode === 400;
    assert.throws(() => requireRecord([], "msg"), isBadRequest);
    assert.throws(() => requireRecord(null, "msg"), isBadRequest);
    assert.throws(() => requireRecord("text", "msg"), isBadRequest);
    assert.throws(() => requireRecord(new Date(), "msg"), isBadRequest);
  });
});