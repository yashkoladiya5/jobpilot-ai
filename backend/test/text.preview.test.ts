import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  containsAnyTerm,
  stripHtml,
  toSingleLinePreview,
  truncateWords,
} from "../src/utils/text";

describe("Text preview and HTML helpers", () => {
  it("truncateWords keeps whole words and appends the suffix only when cut", () => {
    assert.equal(truncateWords("one two three four", 2), "one two…");
    assert.equal(truncateWords("one two", 5), "one two");
    assert.equal(truncateWords("one two", 0), "");
    assert.equal(truncateWords("one two", -1), "");
    assert.equal(truncateWords("one two", Number.NaN), "");
    assert.equal(truncateWords("a b c", 1, "..."), "a...");
  });

  it("toSingleLinePreview collapses whitespace and trims at a word boundary", () => {
    assert.equal(
      toSingleLinePreview("Hello   world\n\nfrom   JobPilot", 140),
      "Hello world from JobPilot",
    );
    assert.equal(toSingleLinePreview("alpha beta gamma delta", 12), "alpha beta…");
    assert.equal(toSingleLinePreview("abcdefghijklmnop", 10), "abcdefghi…");
    assert.equal(toSingleLinePreview("", 10), "");
  });

  it("stripHtml drops tags, script bodies, and decodes entities", () => {
    assert.equal(stripHtml("<p>Hello <b>world</b></p>"), "Hello world");
    assert.equal(stripHtml("<script>alert(1)</script>Hi"), "Hi");
    assert.equal(stripHtml("A &amp; B &lt;tag&gt; &quot;x&quot; &#39;y&#39;"), "A & B <tag> \"x\" 'y'");
    assert.equal(stripHtml("a&nbsp;&nbsp;b"), "a b");
  });

  it("stripHtml decodes numeric character references", () => {
    assert.equal(stripHtml("It&#8217;s a great role"), "It’s a great role");
    assert.equal(stripHtml("&#x2014; dash"), "— dash");
    assert.equal(stripHtml("&#xZZ;"), "&#xZZ;");
    assert.equal(stripHtml("&#999999999;"), "&#999999999;");
  });

  it("containsAnyTerm is case-insensitive and ignores blank terms", () => {
    assert.equal(containsAnyTerm("Senior TypeScript Developer", ["python", "typescript"]), true);
    assert.equal(containsAnyTerm("Senior TypeScript Developer", ["python", "go"]), false);
    assert.equal(containsAnyTerm("", ["x"]), false);
    assert.equal(containsAnyTerm("hello", ["  ", ""]), false);
  });
});
