import { describe, it } from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import type { NextFunction, Request, Response } from "express";
import {
  AUTH_TOKEN_VERSION,
  authenticate,
  extractBearerToken,
  optionalAuthenticate,
} from "../src/middleware/auth";
import { config } from "../src/config";
import { ApiError } from "../src/utils/ApiError";

class FakeResponse {
  headers: Record<string, string> = {};

  setHeader(name: string, value: string): void {
    this.headers[name.toLowerCase()] = value;
  }
}

const makeRequest = (authorization?: string) =>
  ({
    headers: authorization === undefined ? {} : { authorization },
  }) as unknown as Request;

const runAuthenticate = (authorization: string | undefined) => {
  const req = makeRequest(authorization);
  const res = new FakeResponse();
  let error: unknown;
  let nextArgs: unknown[] | undefined;
  authenticate(
    req,
    res as unknown as Response,
    ((...args: unknown[]) => {
      nextArgs = args;
      error = args[0];
    }) as NextFunction,
  );
  return {
    error,
    nextArgs,
    user: (req as { user?: { id: string } }).user,
    headers: res.headers,
  };
};

describe("Bearer header parsing edge cases", () => {
  it("rejects CR, LF, and other whitespace between scheme and credential", () => {
    assert.equal(extractBearerToken("Bearer\nabc123"), null);
    assert.equal(extractBearerToken("Bearer\r\nabc123"), null);
    assert.equal(extractBearerToken("Bearer \nabc123"), null);
    assert.equal(extractBearerToken("Bearer\v abc123"), null);
    assert.equal(extractBearerToken("Bearerabc123"), null);
    assert.equal(extractBearerToken(" Bearer abc123"), null);
  });

  it("rejects non-string headers and credentials with embedded separators", () => {
    assert.equal(extractBearerToken(null as unknown as string), null);
    assert.equal(extractBearerToken(42 as unknown as string), null);
    assert.equal(extractBearerToken("Bearer abc\t123"), null);
    assert.equal(extractBearerToken("Bearer abc\n123"), null);
  });

  it("still accepts tab-separated schemes and trims trailing spaces", () => {
    assert.equal(extractBearerToken("Bearer\tabc123"), "abc123");
    assert.equal(extractBearerToken("bearer \t abc123  "), "abc123");
  });

  it("treats injected separators as an invalid authorization header", () => {
    const result = runAuthenticate("Bearer\nabc123");
    assert.ok(result.error instanceof ApiError);
    assert.equal((result.error as ApiError).statusCode, 401);
    assert.match(
      String((result.error as ApiError).message),
      /Missing or invalid authorization header/,
    );
    assert.equal(result.user, undefined);
  });

  it("keeps optional authentication anonymous for newline-bearing headers", () => {
    const req = makeRequest("Bearer\nabc123");
    let error: unknown;
    let nextCalled = false;
    optionalAuthenticate(
      req,
      new FakeResponse() as unknown as Response,
      ((err?: unknown) => {
        nextCalled = true;
        error = err;
      }) as NextFunction,
    );
    assert.equal(nextCalled, true);
    assert.equal(error, undefined);
    assert.equal((req as { user?: { id: string } }).user, undefined);
  });
});

describe("authenticate near-expiry boundary", () => {
  it("accepts a token just inside clock tolerance and flags it as expiring", () => {
    const justExpired = jwt.sign(
      { userId: "user-1", ver: AUTH_TOKEN_VERSION },
      config.jwtSecret,
      { expiresIn: -2 },
    );
    const result = runAuthenticate(`Bearer ${justExpired}`);
    assert.equal(result.error, undefined);
    assert.deepEqual(result.user, { id: "user-1" });
    assert.equal(result.headers["x-token-expiring-soon"], "true");
  });

  it("does not flag a token whose lifetime exceeds the warning window", () => {
    const token = jwt.sign(
      { userId: "user-1", ver: AUTH_TOKEN_VERSION },
      config.jwtSecret,
      { expiresIn: 3600 + 120 },
    );
    const result = runAuthenticate(`Bearer ${token}`);
    assert.equal(result.error, undefined);
    assert.equal(result.headers["x-token-expiring-soon"], undefined);
  });

  it("mirrors the near-expiry warning header on optional authentication", () => {
    const token = jwt.sign(
      { userId: "user-1", ver: AUTH_TOKEN_VERSION },
      config.jwtSecret,
      { expiresIn: 600 },
    );
    const req = makeRequest(`Bearer ${token}`);
    const res = new FakeResponse();
    let nextCalled = false;
    optionalAuthenticate(
      req,
      res as unknown as Response,
      (() => {
        nextCalled = true;
      }) as NextFunction,
    );
    assert.equal(nextCalled, true);
    assert.equal(res.headers["x-token-expiring-soon"], "true");
    assert.deepEqual((req as { user?: { id: string } }).user, { id: "user-1" });
  });

  it("tolerates a minimal response double without setHeader", () => {
    const token = jwt.sign(
      { userId: "user-1", ver: AUTH_TOKEN_VERSION },
      config.jwtSecret,
      { expiresIn: 600 },
    );
    const req = makeRequest(`Bearer ${token}`);
    let nextCalled = false;
    optionalAuthenticate(
      req,
      {} as unknown as Response,
      (() => {
        nextCalled = true;
      }) as NextFunction,
    );
    assert.equal(nextCalled, true);
    assert.deepEqual((req as { user?: { id: string } }).user, { id: "user-1" });
  });
});
