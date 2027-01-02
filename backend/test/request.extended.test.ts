import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parsePagination, parseOptionalDateParam } from "../src/utils/request";
import { ApiError } from "../src/utils/ApiError";

describe("Request extended helpers", () => {
  it("parsePagination defaults to page 1 and a sane limit", () => {
    assert.deepEqual(parsePagination({}), { page: 1, limit: 20, offset: 0 });
  });

  it("parsePagination normalizes invalid and oversized values", () => {
    assert.deepEqual(parsePagination({ page: "0", limit: "500" }), {
      page: 1,
      limit: 100,
      offset: 0,
    });
    assert.deepEqual(parsePagination({ page: "abc", limit: "-3" }), {
      page: 1,
      limit: 20,
      offset: 0,
    });
  });

  it("parsePagination computes the offset from page and limit", () => {
    assert.deepEqual(parsePagination({ page: "3", limit: "10" }), {
      page: 3,
      limit: 10,
      offset: 20,
    });
  });

  it("parseOptionalDateParam returns null for absent values", () => {
    assert.equal(parseOptionalDateParam(undefined, "From"), null);
    assert.equal(parseOptionalDateParam("", "From"), null);
  });

  it("parseOptionalDateParam parses ISO dates and rejects garbage", () => {
    const parsed = parseOptionalDateParam("2025-05-01T00:00:00Z", "From");
    assert.ok(parsed instanceof Date);
    assert.throws(
      () => parseOptionalDateParam("not-a-date", "From"),
      (err: unknown) => err instanceof ApiError && err.statusCode === 400,
    );
  });

  it("parseOptionalDateParam rejects non-ISO and impossible dates", () => {
    for (const value of ["2025", "May 1, 2025", "2025-02-30", "2025-13-01"]) {
      assert.throws(
        () => parseOptionalDateParam(value, "From"),
        (err: unknown) => err instanceof ApiError && err.statusCode === 400,
      );
    }
    const parsed = parseOptionalDateParam("2025-05-01", "From");
    assert.equal(parsed?.toISOString(), "2025-05-01T00:00:00.000Z");
  });

  it("parseOptionalDateParam uses the last value of repeated query params", () => {
    const parsed = parseOptionalDateParam(
      ["2025-01-01", "2025-06-15T10:00:00Z"],
      "From",
    );
    assert.ok(parsed instanceof Date);
    assert.equal(parsed.toISOString(), "2025-06-15T10:00:00.000Z");
  });
});
