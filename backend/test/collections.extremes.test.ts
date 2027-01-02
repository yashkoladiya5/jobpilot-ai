import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { maxBy, minBy, sumBy, uniqueBy } from "../src/utils/collections";

describe("Collection extremes and dedupe helpers", () => {
  it("maxBy returns the highest scoring item or undefined", () => {
    const rows = [{ name: "a", score: 1 }, { name: "b", score: 9 }, { name: "c", score: 5 }];
    assert.equal(maxBy(rows, (row) => row.score)?.name, "b");
    assert.equal(maxBy([], (row: { score: number }) => row.score), undefined);
    assert.equal(
      maxBy([{ score: Number.NaN }, { score: 2 }], (row) => row.score)?.score,
      2
    );
  });

  it("minBy returns the lowest finite scoring item or undefined", () => {
    const rows = [{ name: "a", score: 5 }, { name: "b", score: -2 }, { name: "c", score: 0 }];
    assert.equal(minBy(rows, (row) => row.score)?.name, "b");
    assert.equal(minBy([], (row: { score: number }) => row.score), undefined);
    assert.equal(
      minBy([{ score: Number.NaN }, { score: 3 }], (row) => row.score)?.score,
      3
    );
  });

  it("sumBy adds finite mapped values only", () => {
    const rows = [{ amount: 10 }, { amount: Number.NaN }, { amount: 2.5 }];
    assert.equal(sumBy(rows, (row) => row.amount), 12.5);
    assert.equal(sumBy([], (row: { amount: number }) => row.amount), 0);
  });

  it("uniqueBy keeps the first occurrence of each key in order", () => {
    const rows = [
      { id: "1", label: "first" },
      { id: "2", label: "second" },
      { id: "1", label: "duplicate" },
    ];
    assert.deepEqual(
      uniqueBy(rows, (row) => row.id),
      [
        { id: "1", label: "first" },
        { id: "2", label: "second" },
      ]
    );
    assert.deepEqual(uniqueBy([], (row: { id: string }) => row.id), []);
  });

  it("maxBy and minBy keep the first item on tied scores", () => {
    const rows = [
      { name: "first", score: 5 },
      { name: "second", score: 5 },
    ];
    assert.equal(maxBy(rows, (row) => row.score)?.name, "first");
    assert.equal(minBy(rows, (row) => row.score)?.name, "first");
  });

  it("sumBy ignores infinite values as well as NaN", () => {
    const rows = [{ amount: 4 }, { amount: Number.POSITIVE_INFINITY }, { amount: 1 }];
    assert.equal(sumBy(rows, (row) => row.amount), 5);
  });
});