import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  chunk,
  countBy,
  findFirst,
  groupBy,
  indexBy,
  maxBy,
  minBy,
  paginate,
  partition,
  stableSort,
  stringList,
  sumBy,
  topBy,
  uniqueBy,
} from "../src/utils/collections";
import { errorEnvelope, paginatedEnvelope, successEnvelope } from "../src/utils/envelope";

describe("Collection edge cases", () => {
  it("countBy and groupBy treat prototype-named keys as own keys", () => {
    const items = ["__proto__", "constructor", "__proto__", "toString"];
    const counts = countBy(items, (item) => item);
    assert.equal(counts["__proto__"], 2);
    assert.equal(counts.constructor, 1);
    assert.equal(counts.toString, 1);

    const grouped = groupBy(items, (item) => item);
    assert.deepEqual(grouped["__proto__"], ["__proto__", "__proto__"]);
    assert.deepEqual(grouped.constructor, ["constructor"]);
    assert.equal(Object.prototype.hasOwnProperty.call(grouped, "__proto__"), true);
  });

  it("indexBy keeps the first item for duplicate keys and supports __proto__", () => {
    const result = indexBy(
      [
        { key: "dup", value: 1 },
        { key: "dup", value: 2 },
        { key: "__proto__", value: 3 },
      ],
      (item) => item.key,
    );
    assert.deepEqual(result.dup, { key: "dup", value: 1 });
    assert.deepEqual(result["__proto__"], { key: "__proto__", value: 3 });
  });

  it("stableSort treats non-finite comparator results as ties by input order", () => {
    const rows = [
      { id: "a", score: Number.NaN },
      { id: "b", score: 9 },
      { id: "c", score: Number.POSITIVE_INFINITY },
    ];
    const sorted = stableSort(rows, () => Number.NaN);
    assert.deepEqual(sorted.map((row) => row.id), ["a", "b", "c"]);
  });

  it("topBy filters non-finite scores, keeps ties in input order and clamps counts", () => {
    const items = [
      { id: "a", score: 5 },
      { id: "b", score: Number.NaN },
      { id: "c", score: 5 },
      { id: "d", score: 9 },
      { id: "e", score: Number.POSITIVE_INFINITY },
    ];
    assert.deepEqual(
      topBy(items, (item) => item.score, 3).map((item) => item.id),
      ["d", "a", "c"],
    );
    assert.deepEqual(topBy(items, (item) => item.score, 0), []);
    assert.deepEqual(topBy(items, (item) => item.score, Number.NaN), []);
    assert.equal(topBy(items, (item) => item.score, 10).length, 3);
  });

  it("maxBy and minBy ignore non-finite values and return undefined when none remain", () => {
    const rows = [
      { id: "a", score: Number.NaN },
      { id: "b", score: Number.POSITIVE_INFINITY },
    ];
    assert.equal(maxBy(rows, (row) => row.score), undefined);
    assert.equal(minBy(rows, (row) => row.score), undefined);
    assert.deepEqual(findFirst([1, 2, 3], (n) => n > 1), 2);
    assert.equal(findFirst([1, 2, 3], (n) => n > 5), undefined);
  });

  it("stringList drops non-string elements and non-arrays", () => {
    assert.deepEqual(stringList(["a", 1, null, "b"]), ["a", "b"]);
    assert.deepEqual(stringList("not an array"), []);
    assert.deepEqual(stringList(undefined), []);
  });

  it("chunk and paginate guard zero, negative, fractional and overflowed sizes", () => {
    assert.deepEqual(chunk([1, 2, 3, 4, 5], 0), [[1], [2], [3], [4], [5]]);
    assert.deepEqual(chunk([1, 2, 3, 4, 5], Number.NaN), [[1], [2], [3], [4], [5]]);
    assert.deepEqual(chunk([1, 2, 3, 4, 5], 2.9), [[1, 2], [3, 4], [5]]);
    assert.deepEqual(paginate([1, 2, 3], 2, 2), [3]);
    assert.deepEqual(paginate([1, 2, 3], Number.NaN, 2), [1, 2]);
    assert.deepEqual(paginate([1, 2, 3], 1, Number.NaN), [1, 2, 3]);
    assert.deepEqual(paginate([1, 2, 3], 1e308, 20), []);
  });

  it("partition, uniqueBy and sumBy preserve behavior on mixed inputs", () => {
    assert.deepEqual(
      partition([1, 2, 3, 4], (n) => n % 2 === 0),
      [
        [2, 4],
        [1, 3],
      ],
    );
    assert.deepEqual(uniqueBy(["a", "A", "b"], (s) => s), ["a", "A", "b"]);
    assert.deepEqual(uniqueBy(["a", "A", "b"], (s) => s.toLowerCase()), ["a", "b"]);
    assert.equal(sumBy([1, Number.NaN, 3, Number.POSITIVE_INFINITY], (n) => n), 4);
  });
});

describe("Envelope edge cases", () => {
  it("successEnvelope and errorEnvelope preserve optional fields", () => {
    assert.deepEqual(successEnvelope({ id: 1 }, "Created"), {
      success: true,
      message: "Created",
      data: { id: 1 },
      errors: null,
    });
    assert.deepEqual(errorEnvelope("Boom", ["bad"], { trace: 1 }, "req-1"), {
      success: false,
      message: "Boom",
      errors: ["bad"],
      meta: { trace: 1 },
      data: null,
      requestId: "req-1",
    });
    assert.deepEqual(errorEnvelope("Boom"), {
      success: false,
      message: "Boom",
      errors: null,
      meta: null,
      data: null,
    });
  });

  it("paginatedEnvelope normalizes invalid pagination fields", () => {
    const result = paginatedEnvelope(["a", "b"], {
      page: 0,
      limit: Number.NaN,
      total: -5,
    });
    assert.deepEqual(result.data, {
      items: ["a", "b"],
      pagination: { page: 1, limit: 1, total: 0, totalPages: 1 },
    });
    const rounded = paginatedEnvelope([], { page: 2.9, limit: 10.9, total: 25.9 });
    assert.deepEqual(rounded.data?.pagination, {
      page: 2,
      limit: 10,
      total: 25,
      totalPages: 3,
    });
  });
});
