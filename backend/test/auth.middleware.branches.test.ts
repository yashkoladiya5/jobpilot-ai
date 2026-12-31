import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import type { NextFunction, Request, Response } from "express";
import {
  AUTH_TOKEN_VERSION,
  authenticate,
  extractBearerToken,
  inspectToken,
  isTokenExpiringSoon,
  optionalAuthenticate,
  tokenSecondsRemaining,
} from "../src/middleware/auth";
import { config } from "../src/config";
import { ApiError } from "../src/utils/ApiError";

class FakeResponse {
  headers: Record<string, string> = {};

  setHeader(name: string, value: string): void {
    this.headers[name.toLowerCase()] = value;
  }
}

const runAuthenticate = (authorization?: string) => {
  const req = (
    authorization === undefined ? { headers: {} } : { headers: { authorization } }
  ) as unknown as Request;
  const res = new FakeResponse();
  let error: unknown;
  let nextCalled = false;
  authenticate(req, res as unknown as Response, ((err?: unknown) => {
    nextCalled = true;
    error = err;
  }) as NextFunction);
  return {
    nextCalled,
    error,
    user: (req as { user?: { id: string } }).user,
    headers: res.headers,
  };
};

describe("Bearer token edge branches", () => {
  it("rejects control characters inside credentials and extra header segments", () => {
    assert.equal(extractBearerToken("Bearer abc\u0001def"), null);
    assert.equal(extractBearerToken("Bearer abc\u007fdef"), null);
    assert.equal(extractBearerToken("Bearer abc def"), null);

    const result = runAuthenticate("Bearer abc def");
    assert.ok(result.error instanceof ApiError);
    assert.equal((result.error as ApiError).statusCode, 401);
    assert.match(String((result.error as ApiError).message), /Token is missing/);
  });

  it("rejects truly expired tokens and non-versioned payload contracts", () => {
    const expired = jwt.sign(
      { userId: "user-1", ver: AUTH_TOKEN_VERSION },
      config.jwtSecret,
      { expiresIn: -60 },
    );
    const expiredResult = runAuthenticate(`Bearer ${expired}`);
    assert.ok(expiredResult.error instanceof ApiError);
    assert.equal((expiredResult.error as ApiError).statusCode, 401);
    assert.match(String((expiredResult.error as ApiError).message), /Invalid or expired token/);

    const wrongVersion = jwt.sign(
      { userId: "user-1", ver: null },
      config.jwtSecret,
      { expiresIn: "1h" },
    );
    assert.match(
      String((runAuthenticate(`Bearer ${wrongVersion}`).error as ApiError).message),
      /Unsupported token version/,
    );

    const numericId = jwt.sign(
      { userId: 42, ver: AUTH_TOKEN_VERSION },
      config.jwtSecret,
      { expiresIn: "1h" },
    );
    assert.match(
      String((runAuthenticate(`Bearer ${numericId}`).error as ApiError).message),
      /missing the user id/,
    );
  });

  it("keeps optional authentication anonymous for control-bearing credentials", () => {
    const req = { headers: { authorization: "Bearer abc\u0001def" } } as unknown as Request;
    let nextCalled = false;
    optionalAuthenticate(
      req,
      new FakeResponse() as unknown as Response,
      (() => {
        nextCalled = true;
      }) as NextFunction,
    );
    assert.equal(nextCalled, true);
    assert.equal((req as { user?: { id: string } }).user, undefined);
  });
});

describe("Token helper non-numeric and decoded branches", () => {
  it("rejects string claim values for exp in lifetime helpers", () => {
    assert.equal(isTokenExpiringSoon("123" as unknown as number), false);
    assert.equal(tokenSecondsRemaining("123" as unknown as number), null);
    assert.equal(isTokenExpiringSoon(true as unknown as number), false);
  });

  it("returns the decoded payload for an expired token without marking it valid", () => {
    const expired = jwt.sign(
      { userId: "user-1", ver: AUTH_TOKEN_VERSION },
      config.jwtSecret,
      { expiresIn: -30 },
    );
    const inspected = inspectToken(expired);
    assert.equal(inspected.isValid, false);
    assert.equal(inspected.expired, true);
    assert.equal((inspected.decoded as jwt.JwtPayload).userId, "user-1");
  });
});
