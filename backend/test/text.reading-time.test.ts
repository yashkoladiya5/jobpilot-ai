import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readingTimeMinutes } from "../src/utils/text";

describe("readingTimeMinutes", () => {
  it("returns 0 for blank text", () => {
    assert.equal(readingTimeMinutes(""), 0);
    assert.equal(readingTimeMinutes("   \n\t "), 0);
  });

  it("reads any non-empty text as at least one minute", () => {
    assert.equal(readingTimeMinutes("Hi"), 1);
  });

  it("estimates whole minutes at the default 200 wpm", () => {
    const twoHundredWords = Array.from({ length: 200 }, (_, i) => `w${i}`).join(" ");
    assert.equal(readingTimeMinutes(twoHundredWords), 1);
    const fiveHundredWords = Array.from({ length: 500 }, (_, i) => `w${i}`).join(" ");
    assert.equal(readingTimeMinutes(fiveHundredWords), 3);
  });

  it("honors a custom reading rate", () => {
    const fourHundredWords = Array.from({ length: 400 }, (_, i) => `w${i}`).join(" ");
    assert.equal(readingTimeMinutes(fourHundredWords, 100), 4);
  });

  it("falls back to 200 wpm for an invalid rate", () => {
    const fourHundredWords = Array.from({ length: 400 }, (_, i) => `w${i}`).join(" ");
    assert.equal(readingTimeMinutes(fourHundredWords, 0), 2);
    assert.equal(readingTimeMinutes(fourHundredWords, Number.NaN), 2);
  });
});