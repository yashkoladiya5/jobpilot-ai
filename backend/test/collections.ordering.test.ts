import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { paginate, partition, stableSort } from "../src/utils/collections";

describe("Collection paging and ordering helpers", () => {
  it("paginate slices 1-based pages and guards bad inputs", () => {
    const items = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    assert.deepEqual(paginate(items, 2, 3), [4, 5, 6]);
    assert.deepEqual(paginate(items, 0, 3), [1, 2, 3]);
    assert.deepEqual(paginate(items, 99, 3), []);
    assert.deepEqual(paginate([1, 2, 3], 2, 2), [3]);
    assert.equal(paginate(items, Number.NaN, Number.NaN).length, 10);
  });

  it("partition splits items by predicate while preserving order", () => {
    const [evens, odds] = partition([1, 2, 3, 4, 5], (n) => n % 2 === 0);
    assert.deepEqual(evens, [2, 4]);
    assert.deepEqual(odds, [1, 3, 5]);
  });

  it("stableSort breaks ties by original index and treats NaN as a tie", () => {
    const rows = [
      { key: 2, id: "a" },
      { key: 1, id: "b" },
      { key: 2, id: "c" },
    ];
    const sorted = stableSort(rows, (x, y) => x.key - y.key);
    assert.deepEqual(sorted.map((row) => row.id), ["b", "a", "c"]);

    const tied = stableSort(rows, () => Number.NaN);
    assert.deepEqual(tied.map((row) => row.id), ["a", "b", "c"]);
  });

  it("stableSort treats non-finite comparator results as ties", () => {
    const rows = [{ id: "a" }, { id: "b" }, { id: "c" }];
    const sorted = stableSort(rows, () => Number.POSITIVE_INFINITY);
    assert.deepEqual(sorted.map((row) => row.id), ["a", "b", "c"]);

    const descending = stableSort(rows, () => -Infinity);
    assert.deepEqual(descending.map((row) => row.id), ["a", "b", "c"]);
  });

  it("partition evaluates the predicate once per item", () => {
    let calls = 0;
    const [even] = partition([2, 3, 4], (n) => {
      calls += 1;
      return n % 2 === 0;
    });
    assert.deepEqual(even, [2, 4]);
    assert.equal(calls, 3);
  });
});
