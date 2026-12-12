import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Response } from "express";
import { applyNoStore, applyReferenceCache, applyShortLivedCache, CachePresets } from "../src/utils/cache";
import { pageWindow, totalPages } from "../src/utils/pagination";

const makeRes = () => {
  const headers: Record<string, string> = {};
  return {
    headers,
    res: {
      setHeader: (name: string, value: string) => {
        headers[name.toLowerCase()] = value;
      },
    } as unknown as Response,
  };
};

describe("Cache header helpers", () => {
  it("applyNoStore sets cache, pragma and expiry headers", () => {
    const { headers, res } = makeRes();
    applyNoStore(res);
    assert.equal(headers["cache-control"], CachePresets.noStore);
    assert.equal(headers["pragma"], "no-cache");
    assert.equal(headers["expires"], "0");
  });

  it("shared no-store is never marked public", () => {
    assert.ok(!CachePresets.noStore.includes("public"));
  });

  it("short-lived and reference presets set the matching directive", () => {
    const a = makeRes();
    applyShortLivedCache(a.res);
    assert.ok(a.headers["cache-control"].startsWith("private"));
    const b = makeRes();
    applyReferenceCache(b.res);
    assert.ok(b.headers["cache-control"].startsWith("public"));
  });
});

describe("Pagination window", () => {
  it("computes skip/take for a normal page", () => {
    assert.deepEqual(pageWindow(3, 20), { page: 3, limit: 20, skip: 40, take: 20 });
  });

  it("clamps page 0 and negative limits", () => {
    assert.equal(pageWindow(0, -5).page, 1);
    assert.equal(pageWindow(0, -5).limit, 20);
  });

  it("caps the limit at maxLimit", () => {
    assert.equal(pageWindow(1, 10_000, 50).limit, 50);
  });

  it("treats non-finite inputs as defaults", () => {
    const win = pageWindow(Number.NaN, Number.POSITIVE_INFINITY);
    assert.equal(win.page, 1);
    assert.equal(win.take, 20);
  });

  it("totalPages rounds up and floors at 1", () => {
    assert.equal(totalPages(0, 10), 1);
    assert.equal(totalPages(21, 10), 3);
    assert.equal(totalPages(20, 10), 2);
    assert.equal(totalPages(5, 0), 1);
  });
});
