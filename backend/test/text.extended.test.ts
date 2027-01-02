import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { termFrequency } from "../src/utils/text";
import {
  toSingleLinePreview,
  isBlank,
  firstNonBlank,
  initialsFromName,
} from "../src/utils/text";

describe("Text extended helpers", () => {
  it("toSingleLinePreview collapses whitespace and returns blank for empty", () => {
    assert.equal(toSingleLinePreview(""), "");
    assert.equal(
      toSingleLinePreview("  hello   world  "),
      "hello world",
    );
  });

  it("toSingleLinePreview truncates on word boundaries with an ellipsis", () => {
    const preview = toSingleLinePreview("one two three four five", 12);
    assert.ok(preview.endsWith("…"));
    assert.ok(preview.length <= 12);
    assert.ok(!preview.includes("four"));
  });

  it("toSingleLinePreview never splits surrogate pairs", () => {
    const preview = toSingleLinePreview("😀😀😀😀", 3);
    assert.equal(preview, "😀😀…");
    assert.equal(Array.from(preview).length, 3);
  });

  it("toSingleLinePreview falls back to a 140-char default for bad lengths", () => {
    const long = "word ".repeat(100).trim();
    const preview = toSingleLinePreview(long, -5);
    assert.ok(preview.length <= 140);
  });

  it("isBlank flags empty and whitespace-only strings", () => {
    assert.equal(isBlank(""), true);
    assert.equal(isBlank("   "), true);
    assert.equal(isBlank(null), true);
    assert.equal(isBlank("x"), false);
  });

  it("firstNonBlank returns the first usable trimmed value", () => {
    assert.equal(firstNonBlank(null, "  ", "hello   ", "world"), "hello");
    assert.equal(firstNonBlank("", null), "");
  });

  it("initialsFromName falls back when the name has no letters or numbers", () => {
    assert.equal(initialsFromName("Ada Lovelace"), "AL");
    assert.equal(initialsFromName("grace"), "G");
    assert.equal(initialsFromName("---"), "?");
    assert.equal(initialsFromName("..."), "?");
    assert.equal(initialsFromName("😀"), "?");
    assert.equal(initialsFromName("42"), "4");
    assert.equal(initialsFromName("😀 Ada"), "A");
    assert.equal(initialsFromName("Ada 2"), "A2");
    assert.equal(initialsFromName(42), "?");
  });

  it("termFrequency counts two-character language and tool names", () => {
    assert.deepEqual(termFrequency("Go, Go, AI, ML, go", 10), [
      { term: "go", count: 3 },
      { term: "ai", count: 1 },
      { term: "ml", count: 1 },
    ]);
  });
});
