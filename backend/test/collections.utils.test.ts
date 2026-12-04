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
