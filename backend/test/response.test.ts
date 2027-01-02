import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Response } from "express";
import { created, ok, sendSuccess } from "../src/utils/response";
import { CachePresets } from "../src/utils/cache";

interface SentResponse {
  status: number;
  body: Record<string, unknown> | undefined;
}

/**
 * Minimal Express `Response` double. `sendSuccess` funnels through
 * `res.status(code).json(body)` and, when `noStore` is set, through the cache
 * helpers that call `setHeader`/`getHeader`, so the double records headers and
 * the last status/body instead of touching a real socket.
 */
const makeRes = () => {
  const headers: Record<string, string> = {};
  const sent: SentResponse = { status: 0, body: undefined };
  const res = {
    setHeader: (name: string, value: string) => {
      headers[name.toLowerCase()] = value;
    },
    getHeader: (name: string) => headers[name.toLowerCase()],
    status: (code: number) => {
      sent.status = code;
      return {
        json: (body: Record<string, unknown>) => {
          sent.body = body;
        },
      };
    },
  };
  return { headers, sent, res: res as unknown as Response };
};

describe("Success response envelope", () => {
  it("sendSuccess writes the success/message/data contract", () => {
    const ctx = makeRes();
    sendSuccess(ctx.res, 200, "Jobs loaded", { items: [] });
    assert.equal(ctx.sent.status, 200);
    assert.deepEqual(ctx.sent.body, {
      success: true,
      message: "Jobs loaded",
      data: { items: [] },
    });
  });

  it("attaches meta only when it is provided", () => {
    const withMeta = makeRes();
    sendSuccess(withMeta.res, 200, "Page", [], { meta: { total: 3 } });
    assert.deepEqual(withMeta.sent.body?.meta, { total: 3 });

    const withoutMeta = makeRes();
    sendSuccess(withoutMeta.res, 200, "Page", []);
    assert.ok(withoutMeta.sent.body !== undefined);
    assert.ok(
      !Object.prototype.hasOwnProperty.call(withoutMeta.sent.body, "meta"),
    );
  });

  it("ok responds 200 and created responds 201", () => {
    const a = makeRes();
    ok(a.res, "Done", null);
    assert.equal(a.sent.status, 200);

    const b = makeRes();
    created(b.res, "Job created", { id: "abc" });
    assert.equal(b.sent.status, 201);
    assert.deepEqual(b.sent.body?.data, { id: "abc" });
  });

  it("applies no-store cache headers only when requested", () => {
    const privateRes = makeRes();
    sendSuccess(privateRes.res, 200, "Private data", {}, { noStore: true });
    assert.equal(privateRes.headers["cache-control"], CachePresets.noStore);
    assert.equal(privateRes.headers["pragma"], "no-cache");
    assert.equal(privateRes.headers["expires"], "0");

    const plainRes = makeRes();
    sendSuccess(plainRes.res, 200, "Plain", {});
    assert.equal(plainRes.headers["cache-control"], undefined);
  });

  it("keeps the envelope shape stable across status codes", () => {
    const ctx = makeRes();
    sendSuccess(
      ctx.res,
      201,
      "Created",
      { id: 1 },
      { meta: { source: "test" } },
    );
    assert.equal(ctx.sent.status, 201);
    assert.equal(ctx.sent.body?.success, true);
    assert.deepEqual(ctx.sent.body?.meta, { source: "test" });
  });
});
describe("Success response cache options", () => {
  it("applies no-store headers through ok and created helpers", () => {
    const okRes = makeRes();
    ok(okRes.res, "Private", { id: "u1" }, { noStore: true });
    assert.equal(okRes.sent.status, 200);
    assert.equal(okRes.headers["cache-control"], CachePresets.noStore);
    assert.equal(okRes.headers["pragma"], "no-cache");
    assert.equal(okRes.headers["expires"], "0");
    assert.match(okRes.headers["vary"] ?? "", /Authorization/);

    const createdRes = makeRes();
    created(createdRes.res, "Created", { id: "r1" }, { noStore: true });
    assert.equal(createdRes.sent.status, 201);
    assert.equal(createdRes.headers["cache-control"], CachePresets.noStore);
  });

  it("preserves existing Vary tokens without duplicating Authorization", () => {
    const ctx = makeRes();
    ctx.headers["vary"] = "Accept-Encoding, authorization";
    sendSuccess(ctx.res, 200, "Private", {}, { noStore: true });
    assert.equal(ctx.headers["vary"], "Accept-Encoding, authorization");
  });

  it("includes an explicit null meta value", () => {
    const ctx = makeRes();
    sendSuccess(ctx.res, 200, "Null meta", {}, { meta: null });
    assert.equal(
      Object.prototype.hasOwnProperty.call(ctx.sent.body, "meta"),
      true,
    );
    assert.equal(ctx.sent.body?.meta, null);
  });

  it("replaces invalid status codes with 200 instead of throwing", () => {
    for (const bad of [0, 99, 600, 200.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      const ctx = makeRes();
      sendSuccess(ctx.res, bad, "Safe", { ok: true });
      assert.equal(ctx.sent.status, 200, `statusCode=${String(bad)}`);
      assert.equal(ctx.sent.body?.success, true);
    }
  });
});
