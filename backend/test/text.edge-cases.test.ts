import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  normalizeText,
  splitSentences,
  stripHtml,
  termFrequency,
  toTitleCase,
  truncateText,
  truncateWords,
} from "../src/utils/text";

describe("Text edge cases for sanitization and boundaries", () => {
  it("stripHtml drops unclosed script and style blocks instead of leaking their bodies", () => {
    assert.equal(stripHtml("<p>Hello</p><script>alert('xss')"), "Hello");
    assert.equal(stripHtml("Intro<style>.x { color: red }"), "Intro");
    assert.equal(
      stripHtml("<script type='text/javascript'>evil()</script>safe"),
      "safe",
    );
  });

  it("stripHtml leaves invalid surrogate numeric references untouched", () => {
    assert.equal(stripHtml("&#55296;"), "&#55296;");
    assert.equal(stripHtml("&#xD800;"), "&#xD800;");
    assert.equal(stripHtml("&#xDFFF;"), "&#xDFFF;");
    // Astral-plane references remain decodable.
    assert.equal(stripHtml("&#x1F600;"), "😀");
    assert.equal(stripHtml("&#128512;"), "😀");
  });

  it("stripHtml decodes nested entities only once", () => {
    assert.equal(stripHtml("&amp;lt;"), "&lt;");
    assert.equal(stripHtml("Tom &amp; Jerry"), "Tom & Jerry");
  });

  it("splitSentences keeps abbreviations such as Dr. and e.g. inside one sentence", () => {
    assert.deepEqual(
      splitSentences("Dr. Smith works here. He leads e.g. platform work."),
      ["Dr. Smith works here.", "He leads e.g. platform work."],
    );
    assert.deepEqual(splitSentences(""), []);
    assert.deepEqual(splitSentences("   "), []);
  });

  it("termFrequency clamps negative and non-finite limits to zero results", () => {
    assert.deepEqual(termFrequency("react react node", -1), []);
    assert.deepEqual(termFrequency("react react node", Number.NaN), []);
    assert.deepEqual(termFrequency("react react node", Number.POSITIVE_INFINITY), []);
  });

  it("termFrequency handles short two-letter skills and trailing punctuation", () => {
    assert.deepEqual(termFrequency("Go go C# c# node.", 10), [
      { term: "c#", count: 2 },
      { term: "go", count: 2 },
      { term: "node", count: 1 },
    ]);
  });

  it("toTitleCase capitalizes after slashes and keeps last minor words capitalized", () => {
    assert.equal(toTitleCase("ios/android engineer"), "Ios/Android Engineer");
    assert.equal(toTitleCase("what it is for"), "What It Is For");
    assert.equal(toTitleCase(""), "");
  });

  it("truncateText guards non-finite limits and suffix shorter than the budget", () => {
    assert.equal(truncateText("hello", Number.NaN), "");
    assert.equal(truncateText("hello", Number.POSITIVE_INFINITY), "");
    assert.equal(truncateText("hello world", 6, ".."), "hell..");
    assert.equal(truncateText("😀😀", 3, "😀😀"), "😀😀");
  });

  it("truncateWords treats non-finite and fractional budgets consistently", () => {
    assert.equal(truncateWords("one two three", Number.POSITIVE_INFINITY), "");
    assert.equal(truncateWords("one two three", 2.9), "one two…");
    assert.equal(truncateWords("one two three", 10, "!"), "one two three");
  });

  it("normalizeText handles compatibility characters and C1 controls", () => {
    assert.equal(normalizeText("a\u0085b\u0007c"), "abc");
    assert.equal(normalizeText("\ufeff\u200bhello\u200d"), "hello");
  });
});
