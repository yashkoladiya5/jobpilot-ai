import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  dedupedStrings,
  idSchema,
  optionalLabelSchema,
  scoreSchema,
} from "../src/services/ai/schemas/shared";

describe("Shared AI schema edge cases", () => {
  it("dedupedStrings applies the item cap after case-insensitive dedupe", () => {
    const schema = dedupedStrings(1, 40, 2);
    assert.deepEqual(schema.parse(["React", "react", "REACT"]), ["React"]);
    assert.deepEqual(schema.parse(["React", "react", "Node"]), ["React", "Node"]);
    assert.equal(schema.safeParse(["React", "Node", "Go"]).success, false);
  });

  it("dedupedStrings trims before enforcing min and max lengths", () => {
    const schema = dedupedStrings(3, 6, 5);
    assert.deepEqual(schema.parse(["  abc  ", " abcdef "]), ["abc", "abcdef"]);
    assert.equal(schema.safeParse(["  ab  "]).success, false);
    assert.equal(schema.safeParse(["  abcdefg  "]).success, false);
    assert.equal(schema.safeParse([123]).success, false);
  });

  it("dedupedStrings drops blank entries before applying min length", () => {
    const schema = dedupedStrings(3, 12, 5);
    assert.deepEqual(schema.parse(["", "  ", "  lead ", "growth"]), ["lead", "growth"]);
    assert.deepEqual(schema.parse(["   ", ""]), []);
    assert.equal(schema.safeParse(["", 42]).success, false);
  });

  it("dedupedStrings preserves the first spelling and original order", () => {
    const schema = dedupedStrings(1, 20, 5);
    assert.deepEqual(schema.parse(["TypeScript", "node", "typescript", "NODE"]), [
      "TypeScript",
      "node",
    ]);
  });

  it("scoreSchema rejects non-finite and out-of-range numbers", () => {
    assert.equal(scoreSchema.safeParse(0).success, true);
    assert.equal(scoreSchema.safeParse(100).success, true);
    assert.equal(scoreSchema.safeParse(Number.NaN).success, false);
    assert.equal(scoreSchema.safeParse(Number.POSITIVE_INFINITY).success, false);
    assert.equal(scoreSchema.safeParse(100.01).success, false);
  });

  it("idSchema trims, bounds and rejects blank identifiers", () => {
    assert.equal(idSchema.parse("  abc_123  "), "abc_123");
    assert.equal(idSchema.safeParse("x".repeat(129)).success, false);
    assert.equal(idSchema.safeParse(undefined).success, false);
  });

  it("optionalLabelSchema trims labels, allows absence and rejects oversized values", () => {
    assert.equal(optionalLabelSchema.parse(undefined), undefined);
    assert.equal(optionalLabelSchema.parse("   "), undefined);
    assert.equal(optionalLabelSchema.parse("  Staff Engineer "), "Staff Engineer");
    assert.equal(optionalLabelSchema.safeParse("x".repeat(121)).success, false);
  });
});
