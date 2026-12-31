import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildPageMeta, pageWindow, totalPages } from "../src/utils/pagination";

describe("Pagination fractional and boundary guards", () => {
  it("never returns a zero limit for a fractional maxLimit below one", () => {
    const window = pageWindow(1, 10, 0.5);
    assert.equal(window.limit, 10);
    assert.equal(window.take, 10);
    assert.equal(window.page, 1);
    assert.equal(window.skip, 0);
  });

  it("floors fractional maxLimit, page and limit inputs", () => {
    assert.deepEqual(pageWindow(2.9, 10.9), {
      page: 2,
      limit: 10,
      skip: 10,
      take: 10,
    });
    assert.deepEqual(pageWindow(1, 100, 50.9), {
      page: 1,
      limit: 50,
      skip: 0,
      take: 50,
    });
    assert.deepEqual(pageWindow(1, 100, 1.9), {
      page: 1,
      limit: 1,
      skip: 0,
      take: 1,
    });
  });

  it("treats non-positive and non-finite maxLimit as the default cap", () => {
    for (const maxLimit of [0, -5, Number.NaN, Number.POSITIVE_INFINITY]) {
      const window = pageWindow(1, 500, maxLimit);
      assert.equal(window.limit, 100);
      assert.equal(window.take, 100);
    }
  });

  it("floors fractional totals and limits when counting pages", () => {
    assert.equal(totalPages(10.1, 10), 1);
    assert.equal(totalPages(10, 2.9), 5);
    assert.equal(totalPages(5, 0.5), 1);
    assert.equal(totalPages(0.9, 10), 1);
    assert.equal(totalPages(21, 10), 3);
  });

  it("keeps buildPageMeta flags consistent with floored totals", () => {
    const meta = buildPageMeta(1, 10, 10.1);
    assert.equal(meta.total, 10);
    assert.equal(meta.totalPages, 1);
    assert.equal(meta.hasNext, false);
  });
});
