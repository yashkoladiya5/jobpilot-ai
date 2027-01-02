import { describe, it } from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import {
  AUTH_TOKEN_VERSION,
  generateToken,
  inspectToken,
  isTokenExpiringSoon,
  tokenSecondsRemaining,
} from "../src/middleware/auth";
import { config } from "../src/config";
import { ApiError } from "../src/utils/ApiError";

describe("Token lifetime and generation guards", () => {
  it("flags already-expired timestamps as inside the warning window", () => {
    const now = 3_000_000;
    assert.equal(isTokenExpiringSoon(now - 10, now), true);
    assert.equal(isTokenExpiringSoon(now, now), true);
    assert.equal(isTokenExpiringSoon(now + 3600, now), false);
  });

  it("computes remaining seconds deterministically at whole-second edges", () => {
    const originalNow = Date.now;
    Date.now = () => 1_000_000;
    try {
      assert.equal(tokenSecondsRemaining(1001), 1);
      assert.equal(tokenSecondsRemaining(1000), null);
      assert.equal(tokenSecondsRemaining(1000.9), null);
      assert.equal(tokenSecondsRemaining(1001.9), 1);
    } finally {
      Date.now = originalNow;
    }
  });

  it("rejects non-string user ids when signing a token", () => {
    for (const value of [null, undefined, 42, { id: "user-1" }]) {
      assert.throws(
        () => generateToken(value as unknown as string),
        (error: unknown) => {
          assert.ok(error instanceof ApiError);
          assert.equal(error.statusCode, 500);
          return true;
        },
      );
    }
  });

  it("signs tokens with an expiry claim and trims the id", () => {
    const token = generateToken("  user-9  ");
    const decoded = jwt.verify(token, config.jwtSecret) as jwt.JwtPayload;
    assert.equal(decoded.userId, "user-9");
    assert.equal(decoded.ver, AUTH_TOKEN_VERSION);
    assert.equal(typeof decoded.exp, "number");
  });

  it("inspects non-string and empty tokens without throwing", () => {
    for (const value of [null, undefined, 42, {}]) {
      const result = inspectToken(value as unknown as string);
      assert.equal(result.decoded, null);
      assert.equal(result.isValid, false);
      assert.equal(result.expired, false);
    }

    const empty = inspectToken("");
    assert.equal(empty.isValid, false);
    assert.equal(empty.expired, false);
  });

  it("rejects whitespace-bearing and oversized tokens before verification", () => {
    for (const token of [
      "header.payload.sig trailing",
      "header\npayload.sig",
      "a".repeat(8193),
    ]) {
      const result = inspectToken(token);
      assert.equal(result.decoded, null);
      assert.equal(result.isValid, false);
      assert.equal(result.expired, false);
    }
  });

  it("wraps signing failures caused by a malformed expiry config", () => {
    const original = config.jwtExpiresIn;
    try {
      config.jwtExpiresIn = "not-a-duration";
      assert.throws(
        () => generateToken("user-1"),
        (error: unknown) => {
          assert.ok(error instanceof ApiError);
          assert.equal(error.statusCode, 500);
          assert.match(error.message, /Failed to issue authentication token/);
          return true;
        },
      );
    } finally {
      config.jwtExpiresIn = original;
    }
  });
});
