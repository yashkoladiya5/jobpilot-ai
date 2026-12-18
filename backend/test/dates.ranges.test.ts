import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  addUtcDays,
  clampDate,
  rangesOverlap,
  startOfYearUtc,
  isLeapYearUtc,
} from "../src/utils/dates";

const jan = (day: number) => new Date(Date.UTC(2026, 0, day));

describe("Date range and clamping helpers", () => {
  it("rangesOverlap treats touching endpoints as overlapping", () => {
    assert.equal(rangesOverlap({ start: jan(1), end: jan(10) }, { start: jan(10), end: jan(20) }), true);
    assert.equal(rangesOverlap({ start: jan(1), end: jan(5) }, { start: jan(6), end: jan(10) }), false);
  });

  it("rangesOverlap normalizes inverted ranges and rejects invalid dates", () => {
    assert.equal(rangesOverlap({ start: jan(10), end: jan(1) }, { start: jan(5), end: jan(6) }), true);
    assert.equal(rangesOverlap({ start: new Date(NaN), end: jan(5) }, { start: jan(1), end: jan(10) }), false);
  });

  it("clampDate bounds values without mutating the input", () => {
    const mid = jan(15);
    assert.equal(clampDate(mid, jan(10), jan(20)).getTime(), mid.getTime());
    assert.equal(clampDate(jan(1), jan(10), jan(20)).getTime(), jan(10).getTime());
    assert.equal(clampDate(jan(25), jan(10), jan(20)).getTime(), jan(20).getTime());
    assert.equal(mid.getTime(), jan(15).getTime());
    assert.equal(Number.isNaN(clampDate(new Date(NaN), jan(10), jan(20)).getTime()), true);
  });

  it("addUtcDays shifts by exact days and preserves invalid dates", () => {
    const start = new Date("2026-03-07T12:00:00.000Z");
    assert.equal(addUtcDays(start, 2).toISOString(), "2026-03-09T12:00:00.000Z");
    assert.equal(addUtcDays(start, -1).toISOString(), "2026-03-06T12:00:00.000Z");
    assert.equal(Number.isNaN(addUtcDays(new Date(NaN), 1).getTime()), true);
  });

  it("isLeapYearUtc and startOfYearUtc follow the UTC calendar", () => {
    assert.equal(isLeapYearUtc(2024), true);
    assert.equal(isLeapYearUtc(1900), false);
    assert.equal(isLeapYearUtc(2000), true);
    assert.equal(isLeapYearUtc(2026), false);
    assert.equal(startOfYearUtc(new Date("2026-07-04T15:30:00.000Z")).toISOString(), "2026-01-01T00:00:00.000Z");
  });
});
