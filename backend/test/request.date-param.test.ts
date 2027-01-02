import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseOptionalDateParam } from "../src/utils/request";
import { ApiError } from "../src/utils/ApiError";

describe("parseOptionalDateParam repeated query values", () => {
  it("returns null for an empty repeated parameter list", () => {
    assert.equal(parseOptionalDateParam([], "From"), null);
    assert.equal(parseOptionalDateParam(["", ""], "From"), null);
  });

  it("validates only the last repeated value", () => {
    assert.throws(
      () => parseOptionalDateParam(["2025-01-01", "not-a-date"], "From"),
      (err: unknown) =>
        err instanceof ApiError &&
        err.statusCode === 400 &&
        /not a valid date/.test(err.message),
    );
    assert.throws(
      () => parseOptionalDateParam(["2025-01-01", 42], "From"),
      (err: unknown) =>
        err instanceof ApiError && /must be a date string/.test(err.message),
    );
  });

  it("parses date-only and timezone-bearing repeated values in UTC", () => {
    const dateOnly = parseOptionalDateParam(
      ["2024-01-01", "2025-02-03"],
      "From",
    );
    assert.equal(dateOnly?.toISOString(), "2025-02-03T00:00:00.000Z");

    const withOffset = parseOptionalDateParam(
      ["2025-02-03T10:00:00+05:30"],
      "From",
    );
    assert.equal(withOffset?.toISOString(), "2025-02-03T04:30:00.000Z");
  });

  it("treats an undefined last element as absent", () => {
    assert.equal(parseOptionalDateParam(["2025-01-01", undefined], "From"), null);
  });
});
