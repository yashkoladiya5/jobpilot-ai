import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { dedupedStrings } from "../src/services/ai/schemas/shared";

describe("AI schema blank-item normalization", () => {
  it("drops whitespace-only entries without dropping the whole payload", () => {
    const schema = dedupedStrings(2, 20, 10);
    assert.deepEqual(
      schema.parse(["  ", "\t", "TypeScript", "", "node"]),
      ["TypeScript", "node"],
    );
  });

  it("still applies maxItems after blanks are dropped", () => {
    const schema = dedupedStrings(1, 20, 2);
    assert.deepEqual(schema.parse(["", "a", " ", "A", "b"]), ["a", "b"]);
    assert.equal(schema.safeParse(["", "a", "b", "c"]).success, false);
  });

  it("rejects non-string entries even when blanks are present", () => {
    const schema = dedupedStrings(1, 20, 5);
    assert.equal(schema.safeParse(["", 7, "ok"]).success, false);
    assert.equal(schema.safeParse([null, "ok"]).success, false);
    assert.equal(schema.safeParse([{}, "ok"]).success, false);
  });

  it("returns an empty list when every entry is blank", () => {
    const schema = dedupedStrings(5, 20, 5);
    assert.deepEqual(schema.parse(["", "   ", "\n"]), []);
  });
});
