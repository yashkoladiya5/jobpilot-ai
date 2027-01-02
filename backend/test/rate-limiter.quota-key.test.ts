import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { authLimiter, RATE_LIMITS } from "../src/middleware/rateLimiter";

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
  ip?: string | undefined;
  user?: { id?: unknown } | undefined;
}) =>
  ({
    method: "POST",
    ip: options.ip,
    user: options.user,
    path: "/api/auth/login",
    socket: { remoteAddress: options.ip },
    headers: {},
  }) as never;

const flush = (): Promise<void> =>
  new Promise((resolve) => setImmediate(resolve));

const runRequest = async (
  request: never,
  response: FakeResponse,
): Promise<boolean> => {
  let nextCalled = false;
  authLimiter(request, response as never, () => {
    nextCalled = true;
  });
  await flush();
  return nextCalled;
};

const sendFailed = async (request: never): Promise<void> => {
  const response = new FakeResponse();
  response.statusCode = 401;
  await runRequest(request, response);
  response.emit("finish");
  await flush();
};

describe("Rate limiter quota key normalization", () => {
  it("shares a bucket across whitespace-padded and canonical IPs", async () => {
    for (let i = 0; i < RATE_LIMITS.auth.max; i++) {
      await sendFailed(makeRequest({ ip: " 10.0.0.77 " }));
    }

    const response = new FakeResponse();
    assert.equal(
      await runRequest(makeRequest({ ip: "10.0.0.77" }), response),
      false,
      "padded and trimmed IPs must share one quota",
    );
  });

  it("groups IPv6 addresses by their normalized subnet", async () => {
    for (let i = 0; i < RATE_LIMITS.auth.max; i++) {
      await sendFailed(makeRequest({ ip: "2001:db8:1234:5600::1" }));
    }

    const sameSubnet = new FakeResponse();
    assert.equal(
      await runRequest(
        makeRequest({ ip: "2001:db8:1234:56ff::2" }),
        sameSubnet,
      ),
      false,
      "addresses in the same /56 must share the quota",
    );

    const otherSubnet = new FakeResponse();
    assert.equal(
      await runRequest(
        makeRequest({ ip: "2001:db8:1234:5700::1" }),
        otherSubnet,
      ),
      true,
      "a different /56 must keep its own quota",
    );
  });

  it("falls back to the IP bucket for non-string user ids", async () => {
    for (let i = 0; i < RATE_LIMITS.auth.max; i++) {
      await sendFailed(makeRequest({ ip: "10.0.0.88", user: { id: 42 } }));
    }

    const anonymous = new FakeResponse();
    assert.equal(
      await runRequest(makeRequest({ ip: "10.0.0.88" }), anonymous),
      false,
    );
  });

  it("bounds oversized user ids before using them as quota keys", async () => {
    const prefix = "u".repeat(128);
    for (let i = 0; i < RATE_LIMITS.auth.max; i++) {
      await sendFailed(
        makeRequest({ ip: "10.0.0.99", user: { id: `${prefix}-one` } }),
      );
    }

    const colliding = new FakeResponse();
    assert.equal(
      await runRequest(
        makeRequest({ ip: "10.0.0.99", user: { id: `${prefix}-two` } }),
        colliding,
      ),
      false,
      "ids sharing the bounded prefix share the quota bucket",
    );
  });
});
