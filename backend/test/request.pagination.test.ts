import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  parseOptionalStringParam,
  parsePagination,
  parseQueryInt,
  requireRecord,
  sanitizeHeaderValue,
} from "../src/utils/request";
import { ApiError } from "../src/utils/ApiError";

describe("parsePagination repeated query values", () => {
  it("uses the last value when a query parameter is repeated", () => {
    assert.deepEqual(
      parsePagination({ page: ["2", "4"], limit: ["10", "25"] }),
      { page: 4, limit: 25, offset: 75 },
    );
  });

  it("falls back when the repeated value tail is invalid or empty", () => {
    assert.deepEqual(parsePagination({ page: ["2", ""], limit: ["5", "bad"] }), {
      page: 1,
      limit: 20,
      offset: 0,
    });
    assert.deepEqual(parsePagination({ page: [] }), {
      page: 1,
      limit: 20,
      offset: 0,
    });
  });

  it("sanitizes custom default and max limits", () => {
    assert.deepEqual(parsePagination({}, { defaultLimit: -5, maxLimit: 0 }), {
      page: 1,
      limit: 1,
      offset: 0,
    });
    assert.deepEqual(parsePagination({}, { defaultLimit: 500, maxLimit: 50 }), {
      page: 1,
      limit: 50,
      offset: 0,
    });
    assert.deepEqual(
      parsePagination({}, { defaultLimit: 30.9, maxLimit: 25.9 }),
      { page: 1, limit: 25, offset: 0 },
    );
    assert.deepEqual(
      parsePagination({}, { defaultLimit: Number.NaN, maxLimit: Number.POSITIVE_INFINITY }),
      { page: 1, limit: 20, offset: 0 },
    );
  });

  it("rejects unsafe-integer page values and clamps oversized offsets", () => {
    assert.deepEqual(parsePagination({ page: "9007199254740992" }), {
      page: 1,
      limit: 20,
      offset: 0,
    });
    const huge = parsePagination({ page: "9007199254740991", limit: "2" });
    assert.equal(huge.offset, Number.MAX_SAFE_INTEGER);
    assert.equal(huge.limit, 2);
  });
});

describe("request helper boundary branches", () => {
  it("swaps inverted parseQueryInt bounds and truncates fractional fallbacks", () => {
    assert.equal(parseQueryInt("7", 0, { min: 10, max: 5 }), 7);
    assert.equal(parseQueryInt("20", 0, { min: 10, max: 5 }), 10);
    assert.equal(parseQueryInt("1", 0, { min: 10, max: 5 }), 5);
    assert.equal(parseQueryInt("abc", 4.9), 4);
    assert.equal(parseQueryInt("abc", Number.POSITIVE_INFINITY), 0);
    assert.equal(parseQueryInt("abc", 0, { min: Number.NaN, max: Number.NaN }), 0);
  });

  it("falls back to default caps for invalid max lengths", () => {
    assert.equal(parseOptionalStringParam("x".repeat(250), 0)?.length, 200);
    assert.equal(parseOptionalStringParam("x".repeat(250), Number.NaN)?.length, 200);
    assert.equal(sanitizeHeaderValue("x".repeat(600), "", 0).length, 512);
  });

  it("rejects class instances and accepts null-prototype records", () => {
    class Payload {
      value = 1;
    }
    const isBad = (error: unknown) =>
      error instanceof ApiError && error.statusCode === 400;
    assert.throws(() => requireRecord(new Payload(), "bad"), isBad);
    assert.throws(() => requireRecord(() => undefined, "bad"), isBad);
    const nullProto = Object.assign(Object.create(null), { ok: true });
    assert.equal(requireRecord(nullProto, "bad").ok, true);
  });
});
