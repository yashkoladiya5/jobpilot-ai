import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { NextFunction, Request, Response } from "express";
import { MulterError } from "multer";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { errorHandler } from "../src/middleware/errorHandler";
import { ApiError } from "../src/utils/ApiError";

class FakeResponse {
  headersSent = false;
  statusCode = 200;
  headers: Record<string, string> = {};
  body: unknown = null;

  setHeader(name: string, value: string): void {
    this.headers[name.toLowerCase()] = value;
  }

  getHeader(name: string): string | undefined {
    return this.headers[name.toLowerCase()];
  }

  status(code: number): this {
    this.statusCode = code;
    return this;
  }

  json(payload: unknown): this {
    this.body = payload;
    return this;
  }
}

const makeRequest = (options: {
  headers?: Record<string, string>;
  method?: string;
  url?: string;
} = {}) =>
  ({
    method: options.method ?? "POST",
    originalUrl: options.url ?? "/api/jobs?page=1",
    url: options.url ?? "/api/jobs?page=1",
    get: (name: string) =>
      options.headers?.[name.toLowerCase()] ??
      (name.toLowerCase() === "x-request-id"
        ? options.headers?.["x-request-id"]
        : undefined),
  }) as unknown as Request;

interface RunResult {
  response: FakeResponse;
  forwarded: unknown;
}

const run = (
  error: Error,
  request: Request,
): RunResult => {
  const response = new FakeResponse();
  let forwarded: unknown;
  errorHandler(
    error,
    request,
    response as unknown as Response,
    ((err?: unknown) => {
      forwarded = err;
    }) as NextFunction,
  );
  return { response, forwarded };
};

const envelopeOf = (response: FakeResponse) =>
  response.body as {
    success: boolean;
    message: string;
    errors: unknown;
    meta: unknown;
    requestId?: string;
  };

describe("errorHandler middleware", () => {
  it("delegates to Express when the response already streamed", () => {
    const response = new FakeResponse();
    response.headersSent = true;
    let forwarded: unknown;
    const error = new Error("late failure");
    errorHandler(
      error,
      makeRequest(),
      response as unknown as Response,
      ((err?: unknown) => {
        forwarded = err;
      }) as NextFunction,
    );
    assert.equal(forwarded, error);
    assert.equal(response.body, null);
  });

  it("maps ApiError to its status with the envelope message", () => {
    const result = run(
      ApiError.badRequest("The title is required"),
      makeRequest(),
    );
    assert.equal(result.response.statusCode, 400);
    assert.equal(envelopeOf(result.response).message, "The title is required");
    // A correlation id is always attached, even when none was supplied.
    assert.ok(result.response.headers["x-request-id"]);
    assert.ok(envelopeOf(result.response).requestId);
    // Error envelopes are never cacheable by shared proxies.
    assert.match(result.response.headers["cache-control"] ?? "", /no-store/);
    assert.equal(result.response.headers["vary"], "Authorization");
  });

  it("forwards Retry-After when the ApiError carries one", () => {
    // 429s get the conservative 30-second back-off from retryAfterSeconds.
    const error = ApiError.tooManyRequests("Slow down");
    const result = run(error, makeRequest());
    assert.equal(result.response.statusCode, 429);
    assert.equal(result.response.headers["retry-after"], "30");
  });

  it("reuses a valid incoming request id", () => {
    const result = run(
      ApiError.notFound("Missing"),
      makeRequest({ headers: { "x-request-id": "req-abc.123" } }),
    );
    assert.equal(result.response.headers["x-request-id"], "req-abc.123");
    assert.equal(envelopeOf(result.response).requestId, "req-abc.123");
  });

  it("rejects an invalid incoming request id and mints a new one", () => {
    const result = run(
      ApiError.notFound("Missing"),
      makeRequest({ headers: { "x-request-id": "../etc/passwd" } }),
    );
    const id = result.response.headers["x-request-id"];
    assert.ok(id);
    assert.notEqual(id, "../etc/passwd");
    assert.match(id!, /^[A-Za-z0-9._:-]{36}$/);
  });

  it("formats Zod validation errors as a 400 envelope", () => {
    const parse = z
      .object({ name: z.string().min(1) })
      .safeParse({ name: 123 });
    const result = run(parse.error!, makeRequest());
    assert.equal(result.response.statusCode, 400);
    const envelope = envelopeOf(result.response);
    assert.equal(envelope.success, false);
    assert.match(envelope.message, /Validation failed/);
    assert.ok(Array.isArray(envelope.errors));
  });

  it("treats parser-tagged malformed JSON as 400 but other SyntaxErrors as 500", () => {
    const parseError = Object.assign(new SyntaxError("bad json"), {
      type: "entity.parse.failed",
    });
    const clientResult = run(parseError, makeRequest());
    assert.equal(clientResult.response.statusCode, 400);
    assert.match(
      envelopeOf(clientResult.response).message,
      /Invalid JSON format/,
    );

    const codeError = new SyntaxError("bug in application code");
    const serverResult = run(codeError, makeRequest());
    assert.equal(serverResult.response.statusCode, 500);
    assert.equal(
      envelopeOf(serverResult.response).message,
      "Internal Server Error",
    );
  });

  it("maps Prisma known request errors to client-facing statuses", () => {
    const uniqueViolation = new Prisma.PrismaClientKnownRequestError(
      "Unique constraint failed",
      { code: "P2002", clientVersion: "test" },
    );
    const result = run(uniqueViolation, makeRequest());
    assert.equal(result.response.statusCode, 409);
    assert.match(
      envelopeOf(result.response).message,
      /already exists/,
    );
  });

  it("maps upload size errors to 413 with the configured limit", () => {
    const result = run(
      new MulterError("LIMIT_FILE_SIZE", "resume"),
      makeRequest(),
    );
    assert.equal(result.response.statusCode, 413);
    assert.match(envelopeOf(result.response).message, /File too large/);
  });

  it("maps oversized request bodies to 413", () => {
    const error = Object.assign(new Error("request entity too large"), {
      type: "entity.too.large",
    });
    const result = run(error, makeRequest());
    assert.equal(result.response.statusCode, 413);
    assert.match(
      envelopeOf(result.response).message,
      /Request body is too large/,
    );
  });

  it("maps JWT errors to 401", () => {
    const expired = new Error("jwt expired");
    expired.name = "TokenExpiredError";
    const result = run(expired, makeRequest());
    assert.equal(result.response.statusCode, 401);
    assert.match(
      envelopeOf(result.response).message,
      /expired/,
    );

    const malformed = new Error("jwt malformed");
    malformed.name = "JsonWebTokenError";
    const malformedResult = run(malformed, makeRequest());
    assert.equal(malformedResult.response.statusCode, 401);
  });

  it("falls through unknown errors to a generic 500", () => {
    const result = run(new Error("boom"), makeRequest());
    assert.equal(result.response.statusCode, 500);
    const envelope = envelopeOf(result.response);
    assert.equal(envelope.message, "Internal Server Error");
    // Internal details must never leak to the client.
    assert.ok(!JSON.stringify(envelope).includes("boom"));
  });

  it("maps dependency network failures to a retryable 503", () => {
    const socketError = Object.assign(
      new Error("connect ECONNREFUSED 127.0.0.1:5432"),
      { code: "ECONNREFUSED" },
    );
    const result = run(socketError, makeRequest());
    assert.equal(result.response.statusCode, 503);
    assert.equal(result.response.headers["retry-after"], "10");

    const envelope = envelopeOf(result.response);
    assert.equal(
      envelope.message,
      "A dependent service is unreachable. Please try again shortly.",
    );
    // The raw socket address must never reach the client.
    assert.ok(!JSON.stringify(envelope).includes("ECONNREFUSED"));
    assert.ok(!JSON.stringify(envelope).includes("5432"));
  });

  it("treats errors without a known network code as generic failures", () => {
    // An unrecognized code is not evidence of a network outage.
    const unknownCode = Object.assign(new Error("db blew up"), {
      code: "P2024",
    });
    const result = run(unknownCode, makeRequest());
    assert.equal(result.response.statusCode, 500);
    assert.equal(envelopeOf(result.response).message, "Internal Server Error");
  });
});
describe("errorHandler middleware additional mappings", () => {
  it("maps every Prisma known code with a mapping and falls back on unknown codes", () => {
    const missing = new Prisma.PrismaClientKnownRequestError("Missing row", {
      code: "P2025",
      clientVersion: "test",
    });
    const missingResult = run(missing, makeRequest());
    assert.equal(missingResult.response.statusCode, 404);
    assert.match(envelopeOf(missingResult.response).message, /does not exist/);

    const unknown = new Prisma.PrismaClientKnownRequestError("Unknown code", {
      code: "P9999",
      clientVersion: "test",
    });
    const unknownResult = run(unknown, makeRequest());
    assert.equal(unknownResult.response.statusCode, 500);
    assert.equal(envelopeOf(unknownResult.response).message, "Internal Server Error");
  });

  it("adds a Retry-After hint when Prisma reports temporary unavailability", () => {
    const poolTimeout = new Prisma.PrismaClientKnownRequestError(
      "Timed out fetching a connection",
      { code: "P2024", clientVersion: "test" },
    );
    const result = run(poolTimeout, makeRequest());
    assert.equal(result.response.statusCode, 503);
    assert.equal(result.response.headers["retry-after"], "10");
    assert.match(envelopeOf(result.response).message, /temporarily unavailable/i);
  });

  it("maps malformed URI and named validation errors to 400", () => {
    const uri = new URIError("URI malformed");
    const uriResult = run(uri, makeRequest());
    assert.equal(uriResult.response.statusCode, 400);
    assert.match(envelopeOf(uriResult.response).message, /malformed/);

    const validation = new Error("schema mismatch");
    validation.name = "ValidationError";
    const validationResult = run(validation, makeRequest());
    assert.equal(validationResult.response.statusCode, 400);
    assert.equal(envelopeOf(validationResult.response).message, "Validation failed.");
  });

  it("maps non-size Multer errors with field-specific messages", () => {
    const unexpected = new MulterError("LIMIT_UNEXPECTED_FILE", "avatar");
    const unexpectedResult = run(unexpected, makeRequest());
    assert.equal(unexpectedResult.response.statusCode, 400);
    assert.match(envelopeOf(unexpectedResult.response).message, /avatar/);

    const tooMany = new MulterError("LIMIT_FILE_COUNT");
    const tooManyResult = run(tooMany, makeRequest());
    assert.equal(tooManyResult.response.statusCode, 400);
    assert.match(envelopeOf(tooManyResult.response).message, /Too many files/);

    const fieldValue = new MulterError("LIMIT_FIELD_VALUE");
    const fieldValueResult = run(fieldValue, makeRequest());
    assert.equal(fieldValueResult.response.statusCode, 413);
  });

  it("maps not-before JWT claims to 401", () => {
    const notBefore = new Error("jwt not active");
    notBefore.name = "NotBeforeError";
    const result = run(notBefore, makeRequest());
    assert.equal(result.response.statusCode, 401);
    assert.match(envelopeOf(result.response).message, /Invalid or malformed/);
  });
});

describe("errorHandler middleware remaining edge mappings", () => {
  it("maps Prisma validation errors to 400 and initialization errors to 503", () => {
    const validation = new Prisma.PrismaClientValidationError("bad query", {
      clientVersion: "test",
    });
    const validationResult = run(validation, makeRequest());
    assert.equal(validationResult.response.statusCode, 400);
    assert.equal(envelopeOf(validationResult.response).message, "Invalid request data.");

    const init = new Prisma.PrismaClientInitializationError("db unavailable", "test");
    const initResult = run(init, makeRequest());
    assert.equal(initResult.response.statusCode, 503);
    assert.match(
      envelopeOf(initResult.response).message,
      /temporarily unavailable/,
    );
  });

  it("reports truncation metadata for wide Zod errors", () => {
    const schema = z.object(
      Object.fromEntries(
        Array.from({ length: 30 }, (_, index) => [
          `field${index}`,
          z.string().min(1, `field${index} required`),
        ]),
      ),
    );
    const parse = schema.safeParse({});
    const result = run(parse.error!, makeRequest());
    assert.equal(result.response.statusCode, 400);
    const envelope = envelopeOf(result.response);
    assert.equal((envelope.errors as unknown[]).length, 25);
    assert.deepEqual(envelope.meta, { truncated: true, totalIssues: 30 });
  });

  it("does not emit Retry-After for non-retryable ApiErrors and rejects oversized request ids", () => {
    const notFound = run(ApiError.notFound("Missing"), makeRequest());
    assert.equal(notFound.response.headers["retry-after"], undefined);

    const result = run(
      ApiError.notFound("Missing"),
      makeRequest({ headers: { "x-request-id": "r".repeat(129) } }),
    );
    assert.notEqual(result.response.headers["x-request-id"], "r".repeat(129));
    assert.match(result.response.headers["x-request-id"]!, /^[A-Za-z0-9._:-]{36}$/);
  });

  it("maps uncommon Multer codes with their own message and fallback field name", () => {
    const generic = new MulterError("LIMIT_PART_COUNT");
    const genericResult = run(generic, makeRequest());
    assert.equal(genericResult.response.statusCode, 400);
    assert.equal(envelopeOf(genericResult.response).message, generic.message);

    const missingField = new MulterError("LIMIT_UNEXPECTED_FILE");
    const missingResult = run(missingField, makeRequest());
    assert.equal(missingResult.response.statusCode, 400);
    assert.match(
      envelopeOf(missingResult.response).message,
      /"unknown"/,
    );
  });
});
