import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { normalizeWhitespace, stripControlChars } from "../src/utils/text";

describe("Text normalization helpers", () => {
  it("normalizeWhitespace collapses every whitespace run and trims", () => {
    assert.equal(normalizeWhitespace("  hello   world  "), "hello world");
    assert.equal(normalizeWhitespace("a\u00a0\u00a0b"), "a b");
    assert.equal(normalizeWhitespace("line1\n\tline2"), "line1 line2");
    assert.equal(normalizeWhitespace("   "), "");
  });

  it("stripControlChars removes C0/C1 controls but keeps tab and newlines", () => {
    assert.equal(stripControlChars("a\u0000b\u0007c"), "abc");
    assert.equal(stripControlChars("a\u007fb\u0085c"), "abc");
    assert.equal(stripControlChars("keep\ttab\nand\rbreaks"), "keep\ttab\nand\rbreaks");
    assert.equal(stripControlChars("clean"), "clean");
  });
});