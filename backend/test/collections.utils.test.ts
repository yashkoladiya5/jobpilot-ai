import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { countBy, groupBy, stringList } from "../src/utils/collections";

describe("Collections Utilities Unit Tests", () => {
  it("countBy aggregates elements into frequency record based on key function", () => {
    const list = [
      { status: "APPLIED" },
      { status: "INTERVIEW" },
      { status: "APPLIED" },
      { status: "OFFER" },
    ];
    const grouped = countBy(list, (item) => item.status);
    assert.deepEqual(grouped, {
      APPLIED: 2,
      INTERVIEW: 1,
      OFFER: 1,
    });
  });

  it("stringList filters arrays preserving only string values", () => {
    assert.deepEqual(stringList(["TypeScript", 123, "Flutter", null, undefined, true]), [
      "TypeScript",
      "Flutter",
    ]);
  });

  it("stringList handles non-array inputs cleanly by returning empty array", () => {
    assert.deepEqual(stringList(null), []);
    assert.deepEqual(stringList(undefined), []);
    assert.deepEqual(stringList("not an array"), []);
    assert.deepEqual(stringList({ foo: "bar" }), []);
  });

  it("groupBy buckets items by key while preserving order", () => {
    const items = [
      { id: 1, group: "a" },
      { id: 2, group: "b" },
      { id: 3, group: "a" },
    ];
    const result = groupBy(items, (item) => item.group);
    assert.deepEqual(result["a"].map((i) => i.id), [1, 3]);
    assert.deepEqual(result["b"].map((i) => i.id), [2]);
  });
});

describe("Collections indexBy helper", () => {
  it("indexes by key and keeps the first duplicate", async () => {
    const { indexBy } = await import("../src/utils/collections");
    const indexed = indexBy(
      [
        { id: "a", value: 1 },
        { id: "b", value: 2 },
        { id: "a", value: 3 },
      ],
      (item) => item.id,
    );
    assert.equal(indexed.a.value, 1);
    assert.equal(indexed.b.value, 2);
  });

  it("treats prototype-like keys as own entries", async () => {
    const { indexBy } = await import("../src/utils/collections");
    const indexed = indexBy(
      [
        { id: "__proto__", value: 1 },
        { id: "constructor", value: 2 },
        { id: "toString", value: 3 },
      ],
      (item) => item.id,
    );
    assert.equal(Object.prototype.hasOwnProperty.call(indexed, "__proto__"), true);
    const entries = indexed as Record<string, { value: number }>;
    assert.equal(entries["__proto__"].value, 1);
    assert.equal(entries["constructor"].value, 2);
    assert.equal(entries["toString"].value, 3);
    assert.equal(Object.getPrototypeOf(indexed), Object.prototype);
  });

  it("topBy keeps a single tied item when the limit is one", async () => {
    const { topBy } = await import("../src/utils/collections");
    const rows = [
      { id: "first", score: 10 },
      { id: "second", score: 10 },
    ];
    assert.deepEqual(topBy(rows, (row) => row.score, 1), [rows[0]]);
    assert.deepEqual(topBy([], (row: { score: number }) => row.score, 3), []);
  });
});
