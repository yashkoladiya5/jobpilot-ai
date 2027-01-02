import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  averageSentenceLength,
  containsAnyTerm,
  countWords,
  firstNonBlank,
  initialsFromName,
  isBlank,
  normalizeText,
  normalizeWhitespace,
  pluralize,
  readingTimeMinutes,
  slugify,
  splitSentences,
  stripControlChars,
  stripHtml,
  termFrequency,
  toSingleLinePreview,
  toTitleCase,
  truncateText,
  truncateWords,
} from "../src/utils/text";

describe("Text helper uncovered branches", () => {
  it("countWords treats zero-width separators as word breaks and blanks as zero", () => {
    assert.equal(countWords(""), 0);
    assert.equal(countWords("   "), 0);
    assert.equal(countWords("alpha\u200bbeta\u200cgamma\ufeffdelta"), 4);
    assert.equal(countWords("one\ttwo\nthree"), 3);
  });

  it("splitSentences handles multiple curated abbreviations and punctuation runs", () => {
    assert.deepEqual(
      splitSentences("Mr. Jones met Dr. Lee. They discussed St. Louis vs. Chicago!"),
      ["Mr. Jones met Dr. Lee.", "They discussed St. Louis vs. Chicago!"],
    );
    assert.deepEqual(splitSentences("One.   Two?  Three!"), ["One.", "Two?", "Three!"]);
  });

  it("termFrequency trims edge punctuation, skips numbers and orders ties alphabetically", () => {
    const result = termFrequency(
      "Node.js, node.js. --- 2024 the alpha2 gamma gamma beta-2 beta-2",
    );
    assert.deepEqual(result, [
      { term: "beta-2", count: 2 },
      { term: "gamma", count: 2 },
      { term: "node.js", count: 2 },
      { term: "alpha2", count: 1 },
    ]);
  });

  it("termFrequency ignores punctuation-only tokens and fractional limits floor", () => {
    assert.deepEqual(termFrequency("!!! ... ---", 10), []);
    assert.deepEqual(termFrequency("alpha alpha beta", 1.9), [{ term: "alpha", count: 2 }]);
  });

  it("termFrequency trims wrapping punctuation but preserves trailing plus and hash", () => {
    assert.deepEqual(
      termFrequency("+++react ... (c#) ---f# c++", 10),
      [
        { term: "c#", count: 1 },
        { term: "c++", count: 1 },
        { term: "f#", count: 1 },
        { term: "react", count: 1 },
      ],
    );
  });

  it("truncateWords returns an empty string for whitespace-only input", () => {
    assert.equal(truncateWords("   \t\n ", 5), "");
    assert.equal(truncateWords("   ", 0), "");
  });

  it("averageSentenceLength returns zero for blank input and rounds to one decimal", () => {
    assert.equal(averageSentenceLength("   "), 0);
    assert.equal(averageSentenceLength("One two. Three four six."), 2.5);
    assert.equal(averageSentenceLength("One two three"), 3);
  });

  it("truncateWords and truncateText fall back for empty and negative budgets", () => {
    assert.equal(truncateWords("", 5), "");
    assert.equal(truncateText("", 5), "");
    assert.equal(truncateText("hello", -3), "");
    assert.equal(truncateText("hello", 3.9, ""), "hel");
    assert.equal(truncateWords("one two", 5, "!"), "one two");
  });

  it("normalization helpers preserve line breaks while collapsing unicode spaces and controls", () => {
    assert.equal(normalizeWhitespace("\u00a0 a\t b \u00a0"), "a b");
    // Carry return is a line break and is intentionally kept.
    assert.equal(stripControlChars("a\u0000b\u000bc\u000cd\u000de\u001ff\u007fg\t\n"), "abcd\refg\t\n");
    assert.equal(normalizeText("Cafe\u0301\u200b"), "Café");
  });

  it("slugify handles non-finite, fractional limits and punctuation-only input", () => {
    assert.equal(slugify("!!! ???"), "");
    assert.equal(slugify("a b c d", 4.9), "a-b");
    assert.equal(slugify("a b c d", -5), "a-b-c-d");
    assert.equal(slugify("Café Déjà Vu"), "cafe-deja-vu");
  });

  it("toTitleCase handles first/last minor words and slash-separated parts", () => {
    assert.equal(toTitleCase("of mice and men"), "Of Mice and Men");
    assert.equal(toTitleCase("standing on the edge of"), "Standing on the Edge Of");
    assert.equal(toTitleCase("front-end/back-end"), "Front-End/Back-End");
    assert.equal(toTitleCase("   "), "");
  });

  it("stripHtml decodes every named entity and rejects invalid numeric references", () => {
    assert.equal(
      stripHtml(
        "A&ndash;B&mdash;C&hellip;&lsquo;q&rsquo;&ldquo;d&rdquo;&copy;&reg;&trade;&apos;&lt;&gt;&quot;",
      ),
      "A–B—C…‘q’“d”©®™'<>\"",
    );
    // Negative, out-of-range, and lone-surrogate references stay as written.
    assert.equal(stripHtml("&#-1;"), "&#-1;");
    assert.equal(stripHtml("&#1114112;"), "&#1114112;");
    assert.equal(stripHtml("&#xD83D;"), "&#xD83D;");
    assert.equal(stripHtml("<SCRIPT>x()</SCRIPT><p>ok</p>"), "ok");
  });

  it("containsAnyTerm trims terms and ignores prototype-ish strings safely", () => {
    assert.equal(containsAnyTerm("We use TypeScript", ["  typescript  "]), true);
    assert.equal(containsAnyTerm("javascript", ["java script"]), false);
    assert.equal(containsAnyTerm("anything", [""]), false);
  });

  it("toSingleLinePreview hard-clips when no late word boundary exists", () => {
    assert.equal(toSingleLinePreview("a bbbbbbbbbbbbbbb", 8), "a bbbbb…");
    assert.equal(toSingleLinePreview("hello", 1), "…");
    assert.equal(toSingleLinePreview("hello", 4.9), "hel…");
  });

  it("isBlank and firstNonBlank cover missing values and unicode whitespace", () => {
    assert.equal(isBlank(undefined), true);
    assert.equal(isBlank("\u00a0\t"), true);
    assert.equal(isBlank("a"), false);
    assert.equal(firstNonBlank(undefined, null, " \t ", "  ok  "), "ok");
    assert.equal(firstNonBlank(undefined, null), "");
  });

  it("initialsFromName extracts letters from mixed unicode parts", () => {
    assert.equal(initialsFromName("Ada Byron Lovelace"), "AL");
    assert.equal(initialsFromName("😀Ada Émile"), "AÉ");
    assert.equal(initialsFromName("Élodie Ünal"), "ÉÜ");
    assert.equal(initialsFromName(""), "?");
    assert.equal(initialsFromName(undefined), "?");
  });

  it("pluralize handles zero, negatives and custom plural forms", () => {
    assert.equal(pluralize(0, "application"), "0 applications");
    assert.equal(pluralize(-1, "application"), "-1 applications");
    assert.equal(pluralize(2, "person", "people"), "2 people");
    assert.equal(pluralize(1, "person", "people"), "1 person");
  });

  it("readingTimeMinutes handles non-finite rates and minimum one minute", () => {
    assert.equal(readingTimeMinutes(""), 0);
    assert.equal(readingTimeMinutes("word"), 1);
    assert.equal(readingTimeMinutes("word", 0), 1);
    assert.equal(readingTimeMinutes("word", Number.NaN), 1);
    assert.equal(readingTimeMinutes("one two three four", 2), 2);
  });
});
