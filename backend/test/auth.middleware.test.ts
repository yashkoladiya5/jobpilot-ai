import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import type { NextFunction, Request, Response } from "express";
import {
  AUTH_TOKEN_VERSION,
  authenticate,
  extractBearerToken,
  generateToken,
  getUserId,
  inspectToken,
  isTokenExpiringSoon,
  optionalAuthenticate,
  tokenSecondsRemaining,
} from "../src/middleware/auth";
import { config } from "../src/config";
import { ApiError } from "../src/utils/ApiError";

const makeRequest = (headers: Record<string, string> = {}) =>
  ({ headers }) as unknown as Request;

class FakeResponse {
  headers: Record<string, string> = {};

  setHeader(name: string, value: string): void {
    this.headers[name.toLowerCase()] = value;
  }
}

/** Runs `authenticate` and reports the error passed to next(), if any. */
const runAuthenticate = (
  header: string | undefined,
): { error: unknown; user?: { id: string }; response: FakeResponse } => {
  const req = header === undefined ? makeRequest() : makeRequest({ authorization: header });
  const res = new FakeResponse();
  let error: unknown;
  (authenticate as (req: Request, res: Response, next: NextFunction) => void)(
    req,
    res as unknown as Response,
    (err?: unknown) => {
      error = err;
    },
  );
  return {
    error,
    user: (req as { user?: { id: string } }).user,
    response: res,
  };
};

describe("Bearer token extraction", () => {
  it("reads a well-formed bearer credential", () => {
    assert.equal(extractBearerToken("Bearer abc123"), "abc123");
    assert.equal(extractBearerToken("bearer abc123"), "abc123");
  });

  it("rejects other schemes, blanks, spaces, and oversized credentials", () => {
    assert.equal(extractBearerToken(undefined), null);
    assert.equal(extractBearerToken("Basic abc123"), null);
    assert.equal(extractBearerToken("Bearer    "), null);
    assert.equal(extractBearerToken("Bearer abc 123"), null);
    assert.equal(extractBearerToken(`Bearer ${"a".repeat(8193)}`), null);
  });

  it("accepts the maximum token length and varied bearer whitespace", () => {
    const maxToken = "a".repeat(8192);
    assert.equal(extractBearerToken(`Bearer ${maxToken}`), maxToken);
    assert.equal(extractBearerToken(`BeArEr   ${maxToken}`), maxToken);
    assert.equal(extractBearerToken("Bearer\tabc123"), "abc123");
    assert.equal(extractBearerToken("Bearer"), null);
  });
});

describe("Token lifetime helpers", () => {
  it("flags tokens inside the one-hour warning window", () => {
    const now = 1_000_000;
    assert.equal(isTokenExpiringSoon(now + 30 * 60, now), true);
    assert.equal(isTokenExpiringSoon(now + 2 * 60 * 60, now), false);
    assert.equal(isTokenExpiringSoon(undefined, now), false);
  });

  it("reports remaining seconds and null for expired or missing exp", () => {
    const future = Math.floor(Date.now() / 1000) + 600;
    assert.ok((tokenSecondsRemaining(future) ?? 0) > 0);
    assert.equal(tokenSecondsRemaining(Math.floor(Date.now() / 1000) - 10), null);
    assert.equal(tokenSecondsRemaining(undefined), null);
  });

  it("treats the warning window boundary exactly and ignores non-finite values", () => {
    const now = 2_000_000;
    assert.equal(isTokenExpiringSoon(now + 3600, now), false);
    assert.equal(isTokenExpiringSoon(now + 3599, now), true);
    assert.equal(isTokenExpiringSoon(Number.NaN, now), false);
    assert.equal(isTokenExpiringSoon(Number.POSITIVE_INFINITY, now), false);
    assert.equal(tokenSecondsRemaining(Number.NaN), null);
    assert.equal(tokenSecondsRemaining(Number.POSITIVE_INFINITY), null);
    const nowSeconds = Date.now() / 1000;
    assert.equal(tokenSecondsRemaining(nowSeconds + 10.9) !== null, true);
  });
});

describe("Token generation and inspection", () => {
  it("signs tokens carrying the user id and contract version", () => {
    const token = generateToken(" user-1 ");
    const decoded = jwt.verify(token, config.jwtSecret) as jwt.JwtPayload;
    assert.equal(decoded.userId, "user-1");
    assert.equal(decoded.ver, AUTH_TOKEN_VERSION);
  });

  it("refuses to sign a blank user id", () => {
    assert.throws(() => generateToken("   "), (error: unknown) => {
      assert.ok(error instanceof ApiError);
      assert.equal((error as ApiError).statusCode, 500);
      return true;
    });
  });

  it("inspects valid, expired, and forged tokens without throwing", () => {
    const valid = inspectToken(generateToken("user-1"));
    assert.equal(valid.isValid, true);
    assert.equal(valid.expired, false);

    const expired = inspectToken(
      jwt.sign({ userId: "user-1" }, config.jwtSecret, { expiresIn: -10 }),
    );
    assert.equal(expired.isValid, false);
    assert.equal(expired.expired, true);

    const forged = inspectToken(
      jwt.sign({ userId: "user-1" }, "a-different-secret", { expiresIn: "1h" }),
    );
    assert.equal(forged.isValid, false);
    assert.equal(forged.expired, false);
  });

  it("applies the same clock tolerance as the authenticate middleware", () => {
    const justExpired = jwt.sign(
      { userId: "user-1", ver: AUTH_TOKEN_VERSION },
      config.jwtSecret,
      { expiresIn: -2 },
    );
    const inspected = inspectToken(justExpired);
    assert.equal(inspected.isValid, true);
    assert.equal(inspected.expired, false);

    const result = runAuthenticate(`Bearer ${justExpired}`);
    assert.equal(result.error, undefined);
    assert.deepEqual(result.user, { id: "user-1" });
  });
});

describe("authenticate middleware", () => {
  it("rejects missing or malformed authorization headers", () => {
    assert.match(
      String((runAuthenticate(undefined).error as ApiError).message),
      /Missing or invalid authorization header/,
    );
    assert.match(
      String((runAuthenticate("Basic abc").error as ApiError).message),
      /Missing or invalid authorization header/,
    );
    assert.match(
      String((runAuthenticate("Bearer ").error as ApiError).message),
      /Token is missing/,
    );
  });

  it("attaches the user and calls next for a valid token", () => {
    const result = runAuthenticate(`Bearer ${generateToken("user-1")}`);
    assert.equal(result.error, undefined);
    assert.deepEqual(result.user, { id: "user-1" });
  });

  it("rejects tokens signed with another secret", () => {
    const forged = jwt.sign({ userId: "user-1" }, "wrong-secret", {
      expiresIn: "1h",
    });
    const result = runAuthenticate(`Bearer ${forged}`);
    assert.match(String((result.error as ApiError).message), /Invalid or expired token/);
    assert.equal(result.user, undefined);
  });

  it("rejects a signed token without an expiry claim", () => {
    const noExpiry = jwt.sign({ userId: "user-1" }, config.jwtSecret);
    const result = runAuthenticate(`Bearer ${noExpiry}`);
    assert.match(String((result.error as ApiError).message), /no expiry/);
  });

  it("rejects tokens from a future contract version but accepts legacy ones", () => {
    const futureVersion = jwt.sign(
      { userId: "user-1", ver: AUTH_TOKEN_VERSION + 1 },
      config.jwtSecret,
      { expiresIn: "1h" },
    );
    assert.match(
      String((runAuthenticate(`Bearer ${futureVersion}`).error as ApiError).message),
      /Unsupported token version/,
    );

    const legacy = jwt.sign({ userId: "user-1" }, config.jwtSecret, {
      expiresIn: "1h",
    });
    const result = runAuthenticate(`Bearer ${legacy}`);
    assert.equal(result.error, undefined);
    assert.deepEqual(result.user, { id: "user-1" });
  });

  it("rejects string payloads and blank user ids", () => {
    const stringPayload = jwt.sign("just-a-string", config.jwtSecret);
    assert.match(
      String((runAuthenticate(`Bearer ${stringPayload}`).error as ApiError).message),
      /malformed/,
    );

    const blankId = jwt.sign({ userId: "   ", ver: AUTH_TOKEN_VERSION }, config.jwtSecret, {
      expiresIn: "1h",
    });
    assert.match(
      String((runAuthenticate(`Bearer ${blankId}`).error as ApiError).message),
      /missing the user id/,
    );
  });

  it("flags near-expiry tokens with the warning header", () => {
    const soon = jwt.sign(
      { userId: "user-1", ver: AUTH_TOKEN_VERSION },
      config.jwtSecret,
      { expiresIn: "30m" },
    );
    const soonResult = runAuthenticate(`Bearer ${soon}`);
    assert.equal(soonResult.error, undefined);
    assert.equal(soonResult.response.headers["x-token-expiring-soon"], "true");

    const later = jwt.sign(
      { userId: "user-1", ver: AUTH_TOKEN_VERSION },
      config.jwtSecret,
      { expiresIn: "2h" },
    );
    const laterResult = runAuthenticate(`Bearer ${later}`);
    assert.equal(laterResult.error, undefined);
    assert.equal(laterResult.response.headers["x-token-expiring-soon"], undefined);
  });
});

describe("getUserId helper", () => {
  it("returns the trimmed authenticated id", () => {
    const req = { user: { id: " user-1 " } } as unknown as Request;
    assert.equal(getUserId(req), "user-1");
  });

  it("throws a 401 when no user is attached", () => {
    assert.throws(() => getUserId(makeRequest()), (error: unknown) => {
      assert.ok(error instanceof ApiError);
      assert.equal((error as ApiError).statusCode, 401);
      return true;
    });
  });

  it("throws a 401 for blank or non-string user ids instead of a TypeError", () => {
    const badRequests = [
      { user: { id: "   " } },
      { user: { id: 42 } },
      { user: { id: { value: "user-1" } } },
      { user: {} },
    ];
    for (const req of badRequests) {
      assert.throws(
        () => getUserId(req as unknown as Request),
        (error: unknown) => {
          assert.ok(error instanceof ApiError);
          assert.equal((error as ApiError).statusCode, 401);
          return true;
        },
      );
    }
  });
});

/** Runs optionalAuthenticate and returns the attached user (if any). */
const runOptionalAuth = (
  header: string | undefined,
): { error: unknown; user?: { id: string } } => {
  const req =
    header === undefined ? makeRequest() : makeRequest({ authorization: header });
  let error: unknown;
  (optionalAuthenticate as (req: Request, res: Response, next: NextFunction) => void)(
    req,
    new FakeResponse() as unknown as Response,
    (err?: unknown) => {
      error = err;
    },
  );
  return { error, user: (req as { user?: { id: string } }).user };
};

describe("optionalAuthenticate middleware", () => {
  it("continues anonymously without a header or with a non-bearer scheme", () => {
    for (const header of [undefined, "Basic abc", "Bearer "]) {
      const result = runOptionalAuth(header);
      assert.equal(result.error, undefined);
      assert.equal(result.user, undefined);
    }
  });

  it("attaches the user for a valid token", () => {
    const result = runOptionalAuth(`Bearer ${generateToken("user-1")}`);
    assert.equal(result.error, undefined);
    assert.deepEqual(result.user, { id: "user-1" });
  });

  it("falls back to anonymous for expired, forged, or mismatched tokens", () => {
    const expired = jwt.sign(
      { userId: "user-1", ver: AUTH_TOKEN_VERSION },
      config.jwtSecret,
      { expiresIn: -10 },
    );
    const forged = jwt.sign({ userId: "user-1" }, "wrong-secret", {
      expiresIn: "1h",
    });
    const futureVersion = jwt.sign(
      { userId: "user-1", ver: AUTH_TOKEN_VERSION + 1 },
      config.jwtSecret,
      { expiresIn: "1h" },
    );
    const noExpiry = jwt.sign({ userId: "user-1" }, config.jwtSecret);
    const blankId = jwt.sign({ userId: "  " }, config.jwtSecret, {
      expiresIn: "1h",
    });

    for (const token of [expired, forged, futureVersion, noExpiry, blankId]) {
      const result = runOptionalAuth(`Bearer ${token}`);
      assert.equal(result.error, undefined, "must never error");
      assert.equal(result.user, undefined);
    }
  });

  it("accepts a legacy token without a version claim", () => {
    const legacy = jwt.sign({ userId: "user-1" }, config.jwtSecret, {
      expiresIn: "1h",
    });
    const result = runOptionalAuth(`Bearer ${legacy}`);
    assert.deepEqual(result.user, { id: "user-1" });
  });

  it("ignores string payloads and mismatched token versions", () => {
    const stringPayload = jwt.sign("anonymous", config.jwtSecret);
    assert.equal(runOptionalAuth(`Bearer ${stringPayload}`).user, undefined);
  });

  it("flags a near-expiry optional token without requiring auth", () => {
    const token = jwt.sign(
      { userId: "user-1", ver: AUTH_TOKEN_VERSION },
      config.jwtSecret,
      { expiresIn: 600 },
    );
    const req = makeRequest({ authorization: `Bearer ${token}` });
    const res = new FakeResponse();
    let error: unknown;
    optionalAuthenticate(
      req,
      res as unknown as Response,
      ((err?: unknown) => {
        error = err;
      }) as NextFunction,
    );
    assert.equal(error, undefined);
    assert.deepEqual((req as { user?: { id: string } }).user, { id: "user-1" });
    assert.equal(res.headers["x-token-expiring-soon"], "true");
  });
});