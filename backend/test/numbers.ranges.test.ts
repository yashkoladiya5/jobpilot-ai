import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseRange, toOrdinal } from "../src/utils/numbers";

describe("Number parsing and formatting helpers", () => {
  it("parseRange reads ordered bounds from common range formats", () => {
    assert.deepEqual(parseRange("10-20"), { min: 10, max: 20 });
    assert.deepEqual(parseRange("20 - 10"), { min: 10, max: 20 });
    assert.deepEqual(parseRange("-5 – 5"), { min: -5, max: 5 });
    assert.deepEqual(parseRange("1.5 to 2.5"), { min: 1.5, max: 2.5 });
  });

  it("parseRange rejects incomplete or non-string input", () => {
    assert.equal(parseRange("10"), null);
    assert.equal(parseRange("abc-5"), null);
    assert.equal(parseRange("10-"), null);
    assert.equal(parseRange(123), null);
    assert.equal(parseRange(null), null);
  });

  it("toOrdinal attaches the correct English suffix", () => {
    assert.equal(toOrdinal(1), "1st");
    assert.equal(toOrdinal(2), "2nd");
    assert.equal(toOrdinal(3), "3rd");
    assert.equal(toOrdinal(4), "4th");
    assert.equal(toOrdinal(11), "11th");
    assert.equal(toOrdinal(12), "12th");
    assert.equal(toOrdinal(13), "13th");
    assert.equal(toOrdinal(21), "21st");
    assert.equal(toOrdinal(111), "111th");
    assert.equal(toOrdinal(-1), "-1st");
    assert.equal(toOrdinal(1.9), "1st");
    assert.equal(toOrdinal(Number.NaN), "");
  });
});
