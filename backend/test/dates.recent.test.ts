import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { daysUntil, isWithinRecentDays } from "../src/utils/dates";

const utc = (year: number, month: number, day: number) =>
  new Date(Date.UTC(year, month - 1, day, 12, 0, 0));

describe("daysUntil", () => {
  it("counts whole calendar days forward", () => {
    assert.equal(daysUntil(utc(2026, 12, 20), utc(2026, 12, 10)), 10);
  });

  it("returns negative values for dates in the past", () => {
    assert.equal(daysUntil(utc(2026, 12, 1), utc(2026, 12, 5)), -4);
  });

  it("ignores the time of day", () => {
    const morning = new Date(Date.UTC(2026, 11, 10, 1, 0, 0));
    const evening = new Date(Date.UTC(2026, 11, 11, 23, 59, 0));
    assert.equal(daysUntil(evening, morning), 1);
  });

  it("returns 0 for invalid dates", () => {
    assert.equal(daysUntil(new Date(Number.NaN), utc(2026, 1, 1)), 0);
  });
});

describe("isWithinRecentDays", () => {
  const now = utc(2026, 12, 17);

  it("accepts today", () => {
    assert.equal(isWithinRecentDays(utc(2026, 12, 17), 7, now), true);
  });

  it("accepts the first day of the window", () => {
    assert.equal(isWithinRecentDays(utc(2026, 12, 10), 7, now), true);
  });

  it("rejects a day beyond the window", () => {
    assert.equal(isWithinRecentDays(utc(2026, 12, 9), 7, now), false);
  });

  it("rejects future dates", () => {
    assert.equal(isWithinRecentDays(utc(2026, 12, 18), 7, now), false);
  });

  it("rejects invalid dates and negative windows", () => {
    assert.equal(isWithinRecentDays(new Date(Number.NaN), 7, now), false);
    assert.equal(isWithinRecentDays(utc(2026, 12, 17), -1, now), false);
  });

  it("supports a zero-day window (today only)", () => {
    assert.equal(isWithinRecentDays(utc(2026, 12, 16), 0, now), false);
    assert.equal(isWithinRecentDays(utc(2026, 12, 17), 0, now), true);
  });
});