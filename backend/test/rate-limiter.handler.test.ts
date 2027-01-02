import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { apiLimiter, RATE_LIMITS } from "../src/middleware/rateLimiter";
import { CachePresets } from "../src/utils/cache";

class FakeResponse extends EventEmitter {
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
    this.emit("finish");
    return this;
  }
}

const flush = (): Promise<void> =>
  new Promise((resolve) => setImmediate(resolve));

const run = async (
  ip: string,
  response: FakeResponse,
): Promise<boolean> => {
  let passed = false;
  apiLimiter(
    {
      method: "GET",
      ip,
      path: "/api/jobs",
      socket: { remoteAddress: ip },
      headers: {},
    } as never,
    response as never,
    () => {
      passed = true;
    },
  );
  await flush();
  return passed;
};

describe("Rate limit rejection envelope", () => {
  it("sends no-store, Vary and Retry-After headers on a 429", async () => {
    const ip = "10.1.0.1";
    for (let i = 0; i < RATE_LIMITS.api.max; i++) {
      const response = new FakeResponse();
      response.statusCode = 200;
      await run(ip, response);
    }

    const limited = new FakeResponse();
    const passed = await run(ip, limited);

    assert.equal(passed, false);
    assert.equal(limited.statusCode, 429);
    assert.equal(limited.headers["cache-control"], CachePresets.noStore);
    assert.equal(limited.headers["pragma"], "no-cache");
    assert.equal(limited.headers["expires"], "0");
    assert.match(limited.headers["vary"] ?? "", /Authorization/);
    assert.equal(
      limited.headers["retry-after"],
      String(Math.ceil(RATE_LIMITS.api.windowMs / 1000)),
    );
    assert.deepEqual(limited.body, {
      success: false,
      message: RATE_LIMITS.api.message,
      errors: null,
      meta: null,
      data: null,
    });
  });
});
