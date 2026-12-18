import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { pageWindow } from "../src/utils/pagination";
import { parsePagination } from "../src/utils/request";

describe("Pagination overflow guards", () => {
  it("pageWindow clamps an overflowing skip to MAX_SAFE_INTEGER", () => {
    const window = pageWindow(1e308, 100);
    assert.equal(window.skip, Number.MAX_SAFE_INTEGER);
    assert.equal(Number.isFinite(window.skip), true);
    assert.equal(window.limit, 100);
  });

  it("parsePagination clamps an overflowing offset to MAX_SAFE_INTEGER", () => {
    const parsed = parsePagination({ page: "9007199254740991", limit: "100" });
    assert.equal(parsed.page, Number.MAX_SAFE_INTEGER);
    assert.equal(parsed.limit, 100);
    assert.equal(parsed.offset, Number.MAX_SAFE_INTEGER);
  });
});
