import { describe, it } from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import type { NextFunction, Request, Response } from "express";
import { optionalAuthenticate } from "../src/middleware/auth";
import { config } from "../src/config";

const runOptional = (authorization?: string) => {
  const req = (
    authorization === undefined ? { headers: {} } : { headers: { authorization } }
  ) as unknown as Request;
  let error: unknown;
  let nextCalled = false;
  optionalAuthenticate(
    req,
    {} as Response,
    ((err?: unknown) => {
      nextCalled = true;
      error = err;
    }) as NextFunction,
  );
  return {
    nextCalled,
    error,
    user: (req as { user?: { id: string } }).user,
  };
};

describe("optionalAuthenticate additional branches", () => {
  it("trims surrounding whitespace from the user id claim", () => {
    const token = jwt.sign(
      { userId: "  user-7  ", ver: 1 },
      config.jwtSecret,
      { expiresIn: "1h" },
    );
    const result = runOptional(`Bearer ${token}`);
    assert.equal(result.nextCalled, true);
    assert.equal(result.error, undefined);
    assert.deepEqual(result.user, { id: "user-7" });
  });

  it("treats non-numeric or string token versions as anonymous", () => {
    for (const ver of ["1", 0, null]) {
      const token = jwt.sign(
        { userId: "user-7", ver },
        config.jwtSecret,
        { expiresIn: "1h" },
      );
      assert.equal(runOptional(`Bearer ${token}`).user, undefined);
    }
  });

  it("ignores numeric user ids and tokens over the bearer length limit", () => {
    const numericId = jwt.sign(
      { userId: 123, ver: 1 },
      config.jwtSecret,
      { expiresIn: "1h" },
    );
    assert.equal(runOptional(`Bearer ${numericId}`).user, undefined);

    const oversized = `Bearer ${"a".repeat(8193)}`;
    const result = runOptional(oversized);
    assert.equal(result.nextCalled, true);
    assert.equal(result.error, undefined);
    assert.equal(result.user, undefined);
  });

  it("continues anonymously for malformed bearer headers", () => {
    for (const header of ["Bearer", "Bearerabc", "Bearer\nabc"]) {
      const result = runOptional(header);
      assert.equal(result.nextCalled, true);
      assert.equal(result.error, undefined);
      assert.equal(result.user, undefined);
    }
  });

  it("records an expiry warning only for near-expiry valid tokens", () => {
    const runWithHeaders = (expiresIn: number) => {
      const headers: Record<string, string> = {};
      const res = {
        setHeader: (name: string, value: string) => {
          headers[name.toLowerCase()] = value;
        },
      } as Response;
      const token = jwt.sign(
        { userId: "user-7", ver: 1 },
        config.jwtSecret,
        { expiresIn },
      );
      const req = {
        headers: { authorization: `Bearer ${token}` },
      } as unknown as Request;
      optionalAuthenticate(req, res, (() => {}) as NextFunction);
      return headers;
    };

    assert.equal(runWithHeaders(600)['x-token-expiring-soon'], "true");
    assert.equal(
      runWithHeaders(3600 + 60)['x-token-expiring-soon'],
      undefined,
    );
  });
});
