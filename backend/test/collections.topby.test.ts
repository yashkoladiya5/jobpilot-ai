import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { topBy } from "../src/utils/collections";
import { truncateWords } from "../src/utils/text";

describe("topBy scoring and truncateWords passthrough", () => {
  it("topBy scores each item exactly once", () => {
    const rows = [
      { id: "a", score: 3 },
      { id: "b", score: 9 },
      { id: "c", score: 5 },
      { id: "d", score: 7 },
    ];
    let calls = 0;
    const top = topBy(rows, (row) => {
      calls += 1;
      return row.score;
    }, 2);
    assert.deepEqual(top.map((row) => row.id), ["b", "d"]);
    assert.equal(calls, rows.length);
  });

  it("topBy ignores non-finite scores and empty counts", () => {
    const rows = [
      { id: "a", score: Number.NaN },
      { id: "b", score: 4 },
      { id: "c", score: Number.POSITIVE_INFINITY },
    ];
    assert.deepEqual(topBy(rows, (row) => row.score, 5).map((row) => row.id), ["b"]);
    assert.deepEqual(topBy(rows, (row) => row.score, 0), []);
  });

  it("topBy breaks score ties by original order", () => {
    const rows = [
      { id: "z", score: 5 },
      { id: "y", score: 7 },
      { id: "x", score: 5 },
      { id: "w", score: 7 },
      { id: "v", score: 5 },
    ];
    assert.deepEqual(
      topBy(rows, (row) => row.score, 4).map((row) => row.id),
      ["y", "w", "z", "x"],
    );
  });

  it("topBy ignores negative, NaN, and non-finite limits", () => {
    const rows = [{ id: "a", score: 1 }];
    for (const limit of [-2, Number.NaN, Number.POSITIVE_INFINITY]) {
      assert.deepEqual(topBy(rows, (row) => row.score, limit), []);
    }
  });

  it("truncateWords returns text verbatim when it already fits", () => {
    assert.equal(truncateWords("one  two\nthree", 5), "one  two\nthree");
    assert.equal(truncateWords("one  two three", 2), "one two…");
  });
});
