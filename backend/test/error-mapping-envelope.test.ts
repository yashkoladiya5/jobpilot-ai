import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ApiError } from "../src/utils/ApiError";
import { retryHintsFor, statusCodeFor, isRetryableStatus, retryAfterHeaderValue } from "../src/utils/errorMapping";
import { successEnvelope, paginatedEnvelope, errorEnvelope } from "../src/utils/envelope";

describe("errorMapping helpers", () => {
  it("statusCodeFor returns ApiError status and 500 for unknown errors", () => {
    assert.equal(statusCodeFor(ApiError.notFound("x")), 404);
    assert.equal(statusCodeFor(new Error("boom")), 500);
    assert.equal(statusCodeFor("string"), 500);
  });

  it("statusCodeFor reports recognized network failures as 503", () => {
    const refused = Object.assign(new Error("connect ECONNREFUSED"), {
      code: "ECONNREFUSED",
    });
    assert.equal(statusCodeFor(refused), 503);
    // An explicit HTTP status still wins over socket classification.
    assert.equal(statusCodeFor({ code: "ECONNREFUSED", status: 418 }), 418);
  });

  it("retryHintsFor marks rate limits retryable with backoff", () => {
    const hints = retryHintsFor(ApiError.tooManyRequests("slow down"));
    assert.equal(hints.retryable, true);
    assert.equal(hints.retryAfterSeconds, 30);
  });

  it("retryHintsFor prefers an explicit retry-after and floors it", () => {
    const hints = retryHintsFor(ApiError.tooManyRequests("slow"), 12.9);
    assert.equal(hints.retryAfterSeconds, 12);
  });

  it("retryHintsFor ignores invalid explicit values", () => {
    const hints = retryHintsFor(ApiError.badGateway(), Number.NaN);
    assert.equal(hints.retryAfterSeconds, 10);
  });

  it("isRetryableStatus covers timeouts, rate limits, and 5xx only", () => {
    assert.equal(isRetryableStatus(408), true);
    assert.equal(isRetryableStatus(429), true);
    assert.equal(isRetryableStatus(500), true);
    assert.equal(isRetryableStatus(503), true);
    assert.equal(isRetryableStatus(400), false);
    assert.equal(isRetryableStatus(404), false);
    assert.equal(isRetryableStatus(600), false);
  });

  it("retryAfterHeaderValue serializes hints or returns null", () => {
    // 429s get the conservative status-derived back-off.
    assert.equal(retryAfterHeaderValue(ApiError.tooManyRequests("slow")), "30");
    // An explicit hint wins over the status-derived default.
    assert.equal(
      retryAfterHeaderValue(ApiError.tooManyRequests("slow"), 7),
      "7",
    );
    // Non-retryable errors carry no header value at all.
    assert.equal(retryAfterHeaderValue(ApiError.badRequest("nope")), null);
    // Even an explicit hint must not add Retry-After to a non-retryable error.
    assert.equal(retryAfterHeaderValue(ApiError.badRequest("nope"), 7), null);
    assert.equal(retryAfterHeaderValue(ApiError.notFound("missing"), 12), null);
    // An explicit zero delay is valid for a retryable error.
    assert.equal(retryAfterHeaderValue(ApiError.tooManyRequests("slow"), 0), "0");
  });

  it("statusCodeFor reads framework status fields and rejects invalid ones", () => {
    assert.equal(statusCodeFor({ statusCode: 503 }), 503);
    assert.equal(statusCodeFor({ status: 404 }), 404);
    // A valid status field is used when statusCode is outside the HTTP range.
    assert.equal(statusCodeFor({ statusCode: 200, status: 409 }), 409);
    // Non-numeric or out-of-range values fall through to 500.
    assert.equal(statusCodeFor({ statusCode: "503", status: 700 }), 500);
  });

  it("retryHintsFor marks validation errors as not retryable", () => {
    const hints = retryHintsFor(ApiError.badRequest("bad"));
    assert.equal(hints.retryable, false);
    assert.equal(hints.retryAfterSeconds, null);
  });
});

describe("envelope helpers", () => {
  it("errorEnvelope carries the failure shape and optional request id", () => {
    const env = errorEnvelope("Something went wrong");
    assert.deepEqual(env, {
      success: false,
      message: "Something went wrong",
      errors: null,
      meta: null,
      data: null,
    });

    const withId = errorEnvelope(
      "Nope",
      [{ field: "name" }],
      { truncated: true },
      "req-1",
    );
    assert.equal(withId.success, false);
    assert.equal(withId.requestId, "req-1");
    assert.deepEqual(withId.errors, [{ field: "name" }]);
    assert.deepEqual(withId.meta, { truncated: true });
  });

  it("successEnvelope wraps data with the standard shape", () => {
    const env = successEnvelope({ id: 1 }, "Created");
    assert.deepEqual(env, {
      success: true,
      message: "Created",
      data: { id: 1 },
      errors: null,
    });
  });

  it("paginatedEnvelope computes totalPages and clamps a zero limit", () => {
    const env = paginatedEnvelope([1, 2, 3], { page: 1, limit: 0, total: 3 });
    assert.equal(env.data?.pagination.limit, 1);
    assert.equal(env.data?.pagination.totalPages, 3);
  });

  it("paginatedEnvelope round-trips items and total pages", () => {
    const env = paginatedEnvelope(["a", "b"], { page: 2, limit: 2, total: 5 });
    assert.equal(env.data?.pagination.totalPages, 3);
    assert.equal(env.data?.pagination.page, 2);
    assert.deepEqual(env.data?.items, ["a", "b"]);
  });
  it("paginatedEnvelope normalizes invalid pagination metadata", () => {
    const env = paginatedEnvelope([], {
      page: Number.NaN,
      limit: Number.POSITIVE_INFINITY,
      total: -5,
    });
    assert.deepEqual(env.data?.pagination, {
      page: 1,
      limit: 1,
      total: 0,
      totalPages: 1,
    });
  });

  it("paginatedEnvelope floors fractional pagination metadata", () => {
    const env = paginatedEnvelope([1], { page: 2.9, limit: 2.7, total: 5.8 });
    assert.deepEqual(env.data?.pagination, {
      page: 2,
      limit: 2,
      total: 5,
      totalPages: 3,
    });
  });
});
