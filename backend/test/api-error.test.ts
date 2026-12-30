import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ApiError } from "../src/utils/ApiError";

describe("ApiError Class Unit Tests", () => {
  it("constructor properly initializes status code, message, and operational flag", () => {
    const error = new ApiError(400, "Validation failed", true);
    assert.equal(error.statusCode, 400);
    assert.equal(error.message, "Validation failed");
    assert.equal(error.isOperational, true);
    assert.ok(error instanceof Error);
    assert.ok(error instanceof ApiError);
  });

  it("factory methods instantiate standard HTTP status codes correctly", () => {
    const badReq = ApiError.badRequest("Invalid input");
    assert.equal(badReq.statusCode, 400);
    assert.equal(badReq.message, "Invalid input");

    const unauth = ApiError.unauthorized("Missing token");
    assert.equal(unauth.statusCode, 401);

    const forbidden = ApiError.forbidden("Access denied");
    assert.equal(forbidden.statusCode, 403);

    const notFound = ApiError.notFound("Resource not found");
    assert.equal(notFound.statusCode, 404);

    const unprocessable = ApiError.unprocessableEntity("Semantic error");
    assert.equal(unprocessable.statusCode, 422);

    const rateLimit = ApiError.tooManyRequests("Rate limit reached");
    assert.equal(rateLimit.statusCode, 429);

    const serverErr = ApiError.internal("Unexpected error");
    assert.equal(serverErr.statusCode, 500);
  });

  it("conflict factory returns 409 and the server/client predicates match", () => {
    const conflict = ApiError.conflict("Duplicate");
    assert.equal(conflict.statusCode, 409);
    assert.equal(conflict.isClientError, true);
    assert.equal(conflict.isServerError, false);

    const server = ApiError.internal("Boom");
    assert.equal(server.isServerError, true);
    assert.equal(server.isClientError, false);
  });
});

describe("ApiError helper predicates and serialization", () => {
  it("builds the remaining HTTP status factories with defaults", () => {
    assert.equal(ApiError.payloadTooLarge("Too big").statusCode, 413);
    assert.equal(ApiError.timeout().statusCode, 408);
    assert.equal(ApiError.timeout().message, "Request timed out");
    assert.equal(ApiError.badGateway().statusCode, 502);
    assert.equal(ApiError.badGateway().message, "Bad Gateway");
    assert.equal(ApiError.serviceUnavailable().statusCode, 503);
    assert.equal(ApiError.serviceUnavailable().message, "Service Unavailable");
    assert.equal(ApiError.gatewayTimeout().statusCode, 504);
    assert.equal(ApiError.gatewayTimeout().message, "Upstream gateway timed out");
  });

  it("classifies retryability and retry-after hints by status", () => {
    assert.equal(ApiError.timeout().isRetryable, true);
    assert.equal(ApiError.tooManyRequests("slow").isRetryable, true);
    assert.equal(ApiError.internal("boom").isRetryable, true);
    assert.equal(ApiError.badGateway().isRetryable, true);
    assert.equal(ApiError.badRequest("no").isRetryable, false);
    assert.equal(ApiError.notFound("no").isRetryable, false);

    assert.equal(ApiError.tooManyRequests("slow").retryAfterSeconds, 30);
    assert.equal(ApiError.timeout().retryAfterSeconds, 5);
    assert.equal(ApiError.gatewayTimeout().retryAfterSeconds, 5);
    assert.equal(ApiError.badGateway().retryAfterSeconds, 10);
    assert.equal(ApiError.serviceUnavailable().retryAfterSeconds, 10);
    assert.equal(ApiError.internal("boom").retryAfterSeconds, null);
    assert.equal(ApiError.badRequest("no").retryAfterSeconds, null);
  });

  it("recognizes validation errors and status range boundaries", () => {
    assert.equal(ApiError.badRequest("bad").isValidationError, true);
    assert.equal(ApiError.unprocessableEntity("bad").isValidationError, true);
    assert.equal(ApiError.notFound("missing").isValidationError, false);

    assert.equal(new ApiError(399, "low").isClientError, false);
    assert.equal(new ApiError(400, "client").isClientError, true);
    assert.equal(new ApiError(499, "client").isClientError, true);
    assert.equal(new ApiError(500, "server").isClientError, false);
    assert.equal(new ApiError(499, "client").isServerError, false);
    assert.equal(new ApiError(500, "server").isServerError, true);
    assert.equal(new ApiError(599, "server").isServerError, true);
    assert.equal(new ApiError(600, "high").isServerError, false);
  });

  it("preserves non-operational flags and serializes JSON-safe fields", () => {
    const error = new ApiError(503, "Down", false);
    assert.equal(error.isOperational, false);
    assert.equal(error.name, "ApiError");
    assert.ok(error instanceof Error);
    assert.deepEqual(error.toJSON(), {
      name: "ApiError",
      statusCode: 503,
      message: "Down",
    });
  });
});
