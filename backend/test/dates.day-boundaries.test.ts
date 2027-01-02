import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { elapsedDays, inclusiveDaySpan } from "../src/utils/dates";

describe("UTC day boundary span helpers", () => {
  it("counts inclusive calendar days regardless of time of day", () => {
    const early = new Date("2026-07-04T00:00:01Z");
    const late = new Date("2026-07-05T23:59:59Z");
    assert.equal(inclusiveDaySpan(early, late), 2);
    assert.equal(elapsedDays(early, late), 1);
  });

  it("normalizes inverted ranges to the minimum span", () => {
    const later = new Date("2026-07-10T12:00:00Z");
    const earlier = new Date("2026-07-08T12:00:00Z");
    assert.equal(inclusiveDaySpan(later, earlier), 1);
    assert.equal(elapsedDays(later, earlier), 1);
  });

  it("clamps invalid dates and non-finite timestamps to one day", () => {
    const valid = new Date("2026-07-10T12:00:00Z");
    for (const invalid of [new Date(NaN), new Date(Infinity), new Date(-Infinity)]) {
      assert.equal(inclusiveDaySpan(valid, invalid), 1);
      assert.equal(elapsedDays(valid, invalid), 1);
    }
  });

  it("stays exact across year boundaries and leap days", () => {
    assert.equal(
      inclusiveDaySpan(
        new Date("2027-12-31T23:00:00Z"),
        new Date("2028-01-01T01:00:00Z"),
      ),
      2,
    );
    assert.equal(
      elapsedDays(
        new Date("2028-02-28T12:00:00Z"),
        new Date("2028-03-01T12:00:00Z"),
      ),
      2,
    );
  });
});
