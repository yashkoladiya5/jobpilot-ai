import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildPageMeta } from "../src/utils/pagination";
import { paginatedEnvelope } from "../src/utils/envelope";

describe("buildPageMeta", () => {
  it("reports navigation flags for a middle page", () => {
    const meta = buildPageMeta(2, 10, 35);
    assert.deepEqual(meta, {
      page: 2,
      limit: 10,
      total: 35,
      totalPages: 4,
      hasPrevious: true,
      hasNext: true,
    });
  });

  it("clears hasNext on the last page", () => {
    const meta = buildPageMeta(4, 10, 35);
    assert.equal(meta.hasNext, false);
    assert.equal(meta.hasPrevious, true);
  });

  it("clears hasPrevious on the first page", () => {
    const meta = buildPageMeta(1, 10, 35);
    assert.equal(meta.hasPrevious, false);
    assert.equal(meta.hasNext, true);
  });

  it("sanitizes a zero or negative page to page 1", () => {
    const meta = buildPageMeta(0, 10, 35);
    assert.equal(meta.page, 1);
    assert.equal(meta.hasPrevious, false);
  });

  it("clamps the limit to maxLimit and reports the clamped value", () => {
    const meta = buildPageMeta(1, 5_000, 35, 100);
    assert.equal(meta.limit, 100);
    assert.equal(meta.totalPages, 1);
  });

  it("reports an empty result set as one page with zero total", () => {
    const meta = buildPageMeta(1, 20, 0);
    assert.equal(meta.total, 0);
    assert.equal(meta.totalPages, 1);
    assert.equal(meta.hasNext, false);
    assert.equal(meta.hasPrevious, false);
  });

  it("agrees with paginatedEnvelope on empty and fractional totals", () => {
    const emptyMeta = buildPageMeta(1, 10, 0);
    const emptyEnvelope = paginatedEnvelope([], { page: 1, limit: 10, total: 0 });
    assert.equal(
      emptyEnvelope.data?.pagination.totalPages,
      emptyMeta.totalPages,
    );

    const fractionalMeta = buildPageMeta(1, 10, 25.9);
    const fractionalEnvelope = paginatedEnvelope([], {
      page: 1,
      limit: 10,
      total: 25.9,
    });
    assert.equal(fractionalMeta.total, 25);
    assert.equal(
      fractionalEnvelope.data?.pagination.totalPages,
      fractionalMeta.totalPages,
    );
  });
});