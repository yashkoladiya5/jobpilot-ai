import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { findFirst, chunk, topBy } from "../src/utils/collections";

describe("Collections extended helpers", () => {
  it("findFirst returns the first matching item or undefined", () => {
    const items = [{ id: 1 }, { id: 2 }, { id: 3 }];
    assert.deepEqual(findFirst(items, (i) => i.id === 2), { id: 2 });
    assert.equal(findFirst(items, (i) => i.id === 9), undefined);
  });

  it("chunk splits into fixed-size pages", () => {
    assert.deepEqual(chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
    assert.deepEqual(chunk([], 3), []);
  });

  it("chunk clamps bad sizes to one item per page", () => {
    assert.deepEqual(chunk([1, 2, 3], 0), [[1], [2], [3]]);
    assert.deepEqual(chunk([1, 2, 3], -2), [[1], [2], [3]]);
  });

  it("topBy returns the highest scoring items in descending order", () => {
    const rows = [
      { name: "a", score: 3 },
      { name: "b", score: 9 },
      { name: "c", score: 5 },
    ];
    const top = topBy(rows, (r) => r.score, 2);
    assert.deepEqual(top.map((r) => r.name), ["b", "c"]);
  });

  it("topBy ignores non-finite scores and zero count", () => {
    const rows = [
      { score: Number.NaN },
      { score: 4 },
    ];
    assert.equal(topBy(rows, (r) => r.score, 5).length, 1);
    assert.deepEqual(topBy(rows, (r) => r.score, 0), []);
  });

  it("topBy does not mutate the input array while ordering ties", () => {
    const rows = [
      { name: "a", score: 2 },
      { name: "b", score: 2 },
      { name: "c", score: 3 },
    ];
    const snapshot = rows.map((row) => row.name);
    assert.deepEqual(topBy(rows, (r) => r.score, 3).map((r) => r.name), [
      "c",
      "a",
      "b",
    ]);
    assert.deepEqual(rows.map((row) => row.name), snapshot);
  });
});
