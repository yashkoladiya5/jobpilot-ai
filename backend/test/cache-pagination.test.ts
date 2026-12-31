import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Response } from "express";
import { applyNoStore, applyReferenceCache, applyShortLivedCache, applyCachePreset, CachePresets } from "../src/utils/cache";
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

const makeVaryRes = (existingVary?: string) => {
  const headers: Record<string, string> = {};
  if (existingVary !== undefined) headers["vary"] = existingVary;
  return {
    headers,
    res: {
      setHeader: (name: string, value: string) => {
        headers[name.toLowerCase()] = value;
      },
      getHeader: (name: string) => headers[name.toLowerCase()],
    } as unknown as Response,
  };
};

describe("Cache Vary protection", () => {
  it("marks private payloads as varying by Authorization", () => {
    const a = makeVaryRes();
    applyNoStore(a.res);
    assert.equal(a.headers["vary"], "Authorization");

    const b = makeVaryRes();
    applyShortLivedCache(b.res);
    assert.equal(b.headers["vary"], "Authorization");
  });

  it("does not add Authorization Vary to public reference data", () => {
    const res = makeVaryRes();
    applyReferenceCache(res.res);
    assert.equal(res.headers["vary"], undefined);
  });

  it("appends to an existing Vary header without dropping tokens", () => {
    const res = makeVaryRes("Accept-Encoding");
    applyNoStore(res.res);
    assert.equal(res.headers["vary"], "Accept-Encoding, Authorization");
  });

  it("never duplicates the Authorization token regardless of casing", () => {
    const res = makeVaryRes("authorization");
    applyNoStore(res.res);
    applyNoStore(res.res);
    assert.equal(res.headers["vary"], "authorization");
  });
});

describe("applyCachePreset", () => {
  it("applies the named preset with its companion headers", () => {
    const { headers, res } = makeRes();
    applyCachePreset(res, "noStore");
    assert.equal(headers["cache-control"], CachePresets.noStore);
    assert.equal(headers["pragma"], "no-cache");
    assert.equal(headers["expires"], "0");
    assert.equal(headers["vary"], "Authorization");
  });

  it("reference preset skips the Pragma/Expires/Vary companions", () => {
    const { headers, res } = makeRes();
    applyCachePreset(res, "reference");
    assert.equal(headers["cache-control"], CachePresets.reference);
    assert.equal(headers["pragma"], undefined);
    assert.equal(headers["expires"], undefined);
    assert.equal(headers["vary"], undefined);
  });

  it("short-lived preset keeps private caching without Pragma", () => {
    const { headers, res } = makeRes();
    applyCachePreset(res, "shortLived");
    assert.equal(headers["cache-control"], CachePresets.shortLived);
    assert.equal(headers["pragma"], undefined);
    assert.equal(headers["vary"], "Authorization");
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

describe("Cache Vary header robustness", () => {
  it("merges array-valued Vary headers without dropping tokens", () => {
    const headers: Record<string, string | string[]> = {
      vary: ["Accept-Encoding", "Origin"],
    };
    const res = {
      setHeader: (name: string, value: string) => {
        headers[name.toLowerCase()] = value;
      },
      getHeader: (name: string) => headers[name.toLowerCase()],
    } as unknown as Response;

    applyNoStore(res);
    assert.equal(headers["vary"], "Accept-Encoding, Origin, Authorization");
  });

  it("preserves a wildcard Vary header instead of appending a token", () => {
    const res = makeVaryRes("*");
    applyNoStore(res.res);
    assert.equal(res.headers["vary"], "*");

    const spaced = makeVaryRes("Accept-Encoding, *");
    applyNoStore(spaced.res);
    assert.equal(spaced.headers["vary"], "*");
  });

  it("normalizes empty Vary tokens and skips missing getHeader", () => {
    const res = makeVaryRes(" , , ");
    applyNoStore(res.res);
    assert.equal(res.headers["vary"], "Authorization");

    const headers: Record<string, string> = {};
    const minimal = {
      setHeader: (name: string, value: string) => {
        headers[name.toLowerCase()] = value;
      },
    } as unknown as Response;
    applyNoStore(minimal);
    assert.equal(headers["vary"], "Authorization");
  });
});
