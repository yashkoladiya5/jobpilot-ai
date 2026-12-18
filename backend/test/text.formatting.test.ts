import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { normalizeText, slugify, toTitleCase, truncateText } from "../src/utils/text";

describe("Text formatting helpers", () => {
  it("slugify lowercases, strips accents, and collapses separators", () => {
    assert.equal(slugify("Hello, World!"), "hello-world");
    assert.equal(slugify("  Café au lait  "), "cafe-au-lait");
    assert.equal(slugify("--a--b--"), "a-b");
    assert.equal(slugify(""), "");
  });

  it("slugify respects maxLength without leaving a trailing dash", () => {
    assert.equal(slugify("a b c d", 5), "a-b-c");
    assert.equal(slugify("hello world", 0), "hello-world");
    assert.equal(slugify("hello world", Number.NaN), "hello-world");
  });

  it("toTitleCase keeps minor words lowercase except first and last", () => {
    assert.equal(toTitleCase("the quick brown fox"), "The Quick Brown Fox");
    assert.equal(toTitleCase("a tale of two cities"), "A Tale of Two Cities");
    assert.equal(toTitleCase("what are you looking for"), "What Are You Looking For");
    assert.equal(toTitleCase("full-stack developer"), "Full-Stack Developer");
    assert.equal(toTitleCase("  spaced   out  "), "Spaced Out");
  });

  it("truncateText counts code points and includes the suffix in the limit", () => {
    assert.equal(truncateText("hello world", 5), "hell…");
    assert.equal(truncateText("hello", 5), "hello");
    assert.equal(truncateText("😀😀😀", 2), "😀…");
    assert.equal(truncateText("hello", 0), "");
    assert.equal(truncateText("hello", 1), "h");
    assert.equal(truncateText("hello", 3, "---"), "hel");
  });

  it("normalizeText strips zero-width characters and collapses whitespace", () => {
    assert.equal(normalizeText("  Hello\u00a0\u200b   World  "), "Hello World");
    assert.equal(normalizeText("Cafe\u0301"), "Café");
  });
});
