import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import {
  RATE_LIMITS,
  aiLimiter,
  uploadLimiter,
} from "../src/middleware/rateLimiter";
import { CachePresets } from "../src/utils/cache";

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

const flush = (): Promise<void> =>
  new Promise((resolve) => setImmediate(resolve));

const makeRequest = (options: { ip?: string; user?: { id?: string }; path?: string }) =>
  ({
    method: "POST",
    ip: options.ip ?? "127.0.0.1",
    user: options.user,
    path: options.path ?? "/api/upload",
    socket: { remoteAddress: options.ip ?? "127.0.0.1" },
    headers: {},
  }) as never;

const runRequest = async (
  limiter: typeof uploadLimiter,
  request: never,
  response: FakeResponse,
): Promise<boolean> => {
  let nextCalled = false;
  limiter(request, response as never, () => {
    nextCalled = true;
  });
  await flush();
  return nextCalled;
};

describe("Non-auth rate limiters count successful responses", () => {
  it("exhausts the upload quota even when every response is a success", async () => {
    const ip = "10.5.0.1";
    for (let i = 0; i < RATE_LIMITS.upload.max; i += 1) {
      const response = new FakeResponse();
      response.statusCode = 200;
      const passed = await runRequest(uploadLimiter, makeRequest({ ip }), response);
      assert.equal(passed, true);
      response.emit("finish");
      await flush();
    }

    const blocked = new FakeResponse();
    const passed = await runRequest(uploadLimiter, makeRequest({ ip }), blocked);
    assert.equal(passed, false);
    assert.equal(blocked.statusCode, 429);
    assert.equal(blocked.headers["cache-control"], CachePresets.noStore);
    assert.deepEqual(blocked.body, {
      success: false,
      message: RATE_LIMITS.upload.message,
      errors: null,
      meta: null,
      data: null,
    });
    assert.ok(
      Object.keys(blocked.headers).some((name) => name.includes("ratelimit-limit")),
      "standard rate-limit headers should be present",
    );
  });

  it("namespaces user ids so an IP-shaped id cannot share an IP bucket", async () => {
    const shared = "203.0.113.5";
    for (let i = 0; i < RATE_LIMITS.ai.max; i += 1) {
      const response = new FakeResponse();
      response.statusCode = 200;
      await runRequest(aiLimiter, makeRequest({ ip: shared, user: { id: shared } }), response);
      response.emit("finish");
      await flush();
    }

    const userBlocked = new FakeResponse();
    assert.equal(
      await runRequest(
        aiLimiter,
        makeRequest({ ip: shared, user: { id: shared } }),
        userBlocked,
      ),
      false,
    );
    assert.equal(userBlocked.statusCode, 429);
    assert.equal(userBlocked.headers["cache-control"], CachePresets.noStore);

    const ipAllowed = new FakeResponse();
    assert.equal(
      await runRequest(aiLimiter, makeRequest({ ip: shared }), ipAllowed),
      true,
    );
  });
});
