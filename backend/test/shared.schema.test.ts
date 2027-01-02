import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  dedupedStrings,
  idSchema,
  optionalLabelSchema,
  scoreSchema,
} from "../src/services/ai/schemas/shared";

describe("Shared AI Schema Helpers", () => {
  it("dedupedStrings trims, drops blanks, and dedupes case-insensitively", () => {
    const parsed = dedupedStrings(1, 40, 10).parse([
      " React ",
      "react",
      "Node",
      "",
      "   ",
    ]);
    assert.deepEqual(parsed, ["React", "Node"]);
  });

  it("scoreSchema enforces the 0-100 range", () => {
    assert.equal(scoreSchema.parse(82), 82);
    assert.equal(scoreSchema.safeParse(101).success, false);
    assert.equal(scoreSchema.safeParse(-1).success, false);
  });

  it("idSchema rejects blank identifiers", () => {
    assert.equal(idSchema.safeParse("  ").success, false);
    assert.equal(idSchema.parse(" abc "), "abc");
  });

  it("optionalLabelSchema collapses blank labels to undefined", () => {
    assert.equal(optionalLabelSchema.parse("  "), undefined);
    assert.equal(optionalLabelSchema.parse("  Senior "), "Senior");
  });
});
