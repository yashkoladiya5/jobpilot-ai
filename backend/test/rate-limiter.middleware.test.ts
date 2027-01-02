import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { authLimiter, RATE_LIMITS } from "../src/middleware/rateLimiter";
import { CachePresets } from "../src/utils/cache";

/**
 * Minimal Express response stand-in. express-rate-limit v7 listens for
 * "finish" to decide whether a request counted against skipSuccessfulRequests
 * quotas, so the fake must be an EventEmitter that emits it.
 */
class FakeResponse extends EventEmitter {
  statusCode = 200;
  headers: Record<string, string> = {};
  body: unknown = null;

  setHeader(name: string, value: string): void {
    this.headers[name.toLowerCase()] = value;
  }

  status(code: number): this {
    this.statusCode = code;
    return this;
  }

  json(payload: unknown): this {
    this.body = payload;
    this.emit("finish");
    return this;
  }
}

const makeRequest = (options: {
  method?: string;
  ip?: string;
  user?: { id?: string };
  path?: string;
} = {}) =>
  ({
    method: options.method ?? "POST",
    ip: options.ip ?? "127.0.0.1",
    user: options.user,
    path: options.path ?? "/api/auth/login",
    socket: { remoteAddress: options.ip ?? "127.0.0.1" },
    headers: {},
  }) as never;

/**
 * express-rate-limit v8 runs its decision inside an async middleware, so
 * next()/handler fire in a microtask. One setImmediate turn drains the
 * entire await chain (and any pending decrement) before assertions run.
 */
const flush = (): Promise<void> =>
  new Promise((resolve) => setImmediate(resolve));

/** Runs one request through the limiter and reports whether it passed. */
const runRequest = async (
  request: never,
  response: FakeResponse,
): Promise<boolean> => {
  let nextCalled = false;
  // The fake stands in for express.Response; only the methods the limiter
  // actually calls are implemented.
  authLimiter(request, response as never, () => {
    nextCalled = true;
  });
  await flush();
  return nextCalled;
};

/** Simulates a failed (counted) login attempt from one IP. */
const sendFailedAuth = async (ip: string): Promise<void> => {
  const response = new FakeResponse();
  response.statusCode = 401;
  await runRequest(makeRequest({ ip }), response);
  response.emit("finish");
  await flush();
};

/** Simulates a successful login attempt that must not consume quota. */
const sendSuccessfulAuth = async (ip: string): Promise<void> => {
  const response = new FakeResponse();
  response.statusCode = 200;
  await runRequest(makeRequest({ ip }), response);
  response.emit("finish");
  await flush();
};

describe("Auth rate limiter middleware", () => {
  it("blocks the request after the quota is exhausted", async () => {
    const ip = "10.0.0.1";
    // Ten failed attempts fill the auth quota (max = 10).
    for (let i = 0; i < RATE_LIMITS.auth.max; i++) {
      await sendFailedAuth(ip);
    }

    const response = new FakeResponse();
    const passed = await runRequest(makeRequest({ ip }), response);

    assert.equal(passed, false);
    assert.equal(response.statusCode, 429);
    assert.deepEqual(response.body, {
      success: false,
      message: RATE_LIMITS.auth.message,
      errors: null,
      meta: null,
      data: null,
    });
    // A 429 must never be cached by an intermediary.
    assert.equal(response.headers["cache-control"], CachePresets.noStore);
    assert.equal(response.headers["pragma"], "no-cache");
    assert.equal(response.headers["expires"], "0");
    assert.equal(
      response.headers["retry-after"],
      String(Math.ceil(RATE_LIMITS.auth.windowMs / 1000)),
    );
  });

  it("never consumes quota for CORS preflight requests", async () => {
    const ip = "10.0.0.2";
    // A burst of preflights must not eat into the user's real quota.
    for (let i = 0; i < RATE_LIMITS.auth.max * 3; i++) {
      const response = new FakeResponse();
      const passed = await runRequest(
        makeRequest({ method: "OPTIONS", ip }),
        response,
      );
      assert.equal(passed, true);
    }

    // The full quota is still available for real requests afterwards.
    for (let i = 0; i < RATE_LIMITS.auth.max; i++) {
      await sendFailedAuth(ip);
    }
    const response = new FakeResponse();
    const passed = await runRequest(makeRequest({ ip }), response);
    assert.equal(
      passed,
      false,
      "quota should exhaust only after real attempts",
    );
  });

  it("keeps per-user quotas separate from IP buckets", async () => {
    // One user exhausts their own bucket...
    const userId = "user-rate-limit-test";
    for (let i = 0; i < RATE_LIMITS.auth.max; i++) {
      const response = new FakeResponse();
      response.statusCode = 401;
      await runRequest(
        makeRequest({ ip: "10.0.0.3", user: { id: userId } }),
        response,
      );
      response.emit("finish");
      await flush();
    }
    const userResponse = new FakeResponse();
    assert.equal(
      await runRequest(
        makeRequest({ ip: "10.0.0.3", user: { id: userId } }),
        userResponse,
      ),
      false,
      "the user's own bucket should be exhausted",
    );

    // ...while an unauthenticated request from the same IP still passes.
    const anonymousResponse = new FakeResponse();
    assert.equal(
      await runRequest(makeRequest({ ip: "10.0.0.3" }), anonymousResponse),
      true,
      "anonymous traffic must not inherit the user's exhausted bucket",
    );
  });

  it("falls back to the IP bucket for blank user ids", async () => {
    const response = new FakeResponse();
    // A whitespace user id must not create a shared empty-user bucket.
    const passed = await runRequest(
      makeRequest({ ip: "10.0.0.4", user: { id: "   " } }),
      response,
    );
    assert.equal(passed, true);
  });

  it("does not count successful responses against the auth quota", async () => {
    const ip = "10.0.0.6";
    for (let i = 0; i < RATE_LIMITS.auth.max * 2; i++) {
      await sendSuccessfulAuth(ip);
    }

    for (let i = 0; i < RATE_LIMITS.auth.max; i++) {
      await sendFailedAuth(ip);
    }
    const response = new FakeResponse();
    assert.equal(await runRequest(makeRequest({ ip }), response), false);
  });

  it("shares a quota across whitespace-padded variants of the same user id", async () => {
    const ip = "10.0.0.7";
    for (let i = 0; i < RATE_LIMITS.auth.max; i++) {
      const response = new FakeResponse();
      response.statusCode = 401;
      await runRequest(
        makeRequest({ ip, user: { id: ` ${"user-trim"} ` } }),
        response,
      );
      response.emit("finish");
      await flush();
    }

    const response = new FakeResponse();
    assert.equal(
      await runRequest(
        makeRequest({ ip, user: { id: "user-trim" } }),
        response,
      ),
      false,
    );
  });

  it("never consumes quota for health probe requests", async () => {
    const ip = "10.0.0.5";
    // A burst of load-balancer health checks must not exhaust the quota.
    for (let i = 0; i < RATE_LIMITS.auth.max * 3; i++) {
      const response = new FakeResponse();
      const passed = await runRequest(
        makeRequest({ method: "GET", path: "/health", ip }),
        response,
      );
      assert.equal(passed, true);
    }
    // Readiness probes are skipped for the same reason.
    for (let i = 0; i < RATE_LIMITS.auth.max * 2; i++) {
      const response = new FakeResponse();
      const passed = await runRequest(
        makeRequest({ method: "GET", path: "/ready", ip }),
        response,
      );
      assert.equal(passed, true);
    }

    // The full quota remains available for real auth traffic afterwards.
    for (let i = 0; i < RATE_LIMITS.auth.max; i++) {
      await sendFailedAuth(ip);
    }
    const response = new FakeResponse();
    const passed = await runRequest(makeRequest({ ip }), response);
    assert.equal(passed, false);
  });
});

describe("Auth rate limiter unknown IP handling", () => {
  it("shares one quota bucket for blank and missing IP addresses", async () => {
    for (let i = 0; i < RATE_LIMITS.auth.max; i++) {
      await sendFailedAuth("");
    }

    const blankResponse = new FakeResponse();
    assert.equal(
      await runRequest(makeRequest({ ip: "   " }), blankResponse),
      false,
      "whitespace-only IPs must share the unknown-IP bucket",
    );

    const missingRequest = {
      ...(makeRequest({ ip: "" }) as unknown as Record<string, unknown>),
      ip: undefined,
    };
    const missingResponse = new FakeResponse();
    assert.equal(
      await runRequest(missingRequest as never, missingResponse),
      false,
      "a missing req.ip must not create a separate quota bucket",
    );
  });
});