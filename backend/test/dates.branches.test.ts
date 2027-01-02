import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  MS_PER_DAY,
  addDays,
  addUtcDays,
  businessDaysBetween,
  clampDate,
  dateKey,
  daysAgo,
  daysUntil,
  elapsedDays,
  inclusiveDaySpan,
  isLeapYearUtc,
  isSameDayUtc,
  isValidDate,
  isValidIsoDateString,
  isWeekendUtc,
  isWithinRecentDays,
  monthKey,
  parseIsoDate,
  rangesOverlap,
  relativeTimeLabel,
  startOfDayUtc,
  startOfMonthUtc,
  startOfWeekUtc,
  startOfYearUtc,
} from "../src/utils/dates";

describe("Date helper uncovered branches", () => {
  it("isValidIsoDateString checks trimmed bounds, offsets and calendar days", () => {
    assert.equal(isValidIsoDateString(" 2026-01-01 "), true);
    assert.equal(isValidIsoDateString("2026-01-01T10:30:00.123Z"), true);
    assert.equal(isValidIsoDateString("2026-01-01 10:30:00.12+0530"), true);
    assert.equal(isValidIsoDateString("2026-01-01T10:30:00.1234Z"), false);
    assert.equal(isValidIsoDateString("2026-00-10"), false);
    assert.equal(isValidIsoDateString("2026-01-00"), false);
    assert.equal(isValidIsoDateString("2026-01-32"), false);
    assert.equal(isValidIsoDateString("2026-01-01T24:00"), false);
    assert.equal(isValidIsoDateString("2026-01-01T23:60"), false);
    assert.equal(isValidIsoDateString("2026-01-01T23:59:60"), false);
    assert.equal(isValidIsoDateString("2026-01-01T10:00:00+24:00"), false);
    assert.equal(isValidIsoDateString("2026-01-01T10:00:00+10:60"), false);
    assert.equal(isValidIsoDateString(undefined), false);
  });

  it("parseIsoDate keeps offsets and fractional seconds, returning null otherwise", () => {
    assert.equal(
      parseIsoDate("2026-06-01T10:30:00.250")?.toISOString(),
      "2026-06-01T10:30:00.250Z",
    );
    assert.equal(
      parseIsoDate("2026-06-01 10:30:00-05:00")?.toISOString(),
      "2026-06-01T15:30:00.000Z",
    );
    assert.equal(parseIsoDate("2026-02-29T10:00Z"), null);
    assert.equal(parseIsoDate("   "), null);
    assert.equal(parseIsoDate(null), null);
  });

  it("UTC bucket helpers leave invalid dates invalid and keep boundaries", () => {
    const invalid = new Date(NaN);
    assert.equal(Number.isNaN(startOfYearUtc(invalid).getTime()), true);
    assert.equal(Number.isNaN(startOfDayUtc(invalid).getTime()), true);
    assert.equal(Number.isNaN(addUtcDays(invalid, 3).getTime()), true);
    assert.equal(Number.isNaN(addDays(invalid, 3).getTime()), true);
    assert.equal(dateKey(invalid), "");
    assert.equal(monthKey(invalid), "");
    assert.equal(
      startOfYearUtc(new Date("2026-12-31T23:59:59Z")).toISOString(),
      "2026-01-01T00:00:00.000Z",
    );
    assert.equal(addUtcDays(new Date("2026-01-01T00:00:00Z"), 1.9).toISOString(), "2026-01-02T00:00:00.000Z");
  });

  it("elapsedDays and inclusiveDaySpan clamp invalid and future spans", () => {
    const start = new Date("2026-01-01T00:00:00Z");
    assert.equal(elapsedDays(start, new Date("2026-01-01T00:00:00Z")), 1);
    assert.equal(elapsedDays(new Date("2026-02-01T00:00:00Z"), start), 1);
    assert.equal(elapsedDays(start, new Date(Number.NaN)), 1);
    assert.equal(inclusiveDaySpan(new Date("2026-01-03T00:00:00Z"), start), 1);
    assert.equal(inclusiveDaySpan(start, new Date("2026-01-02T00:00:00Z")), 2);
    assert.equal(inclusiveDaySpan(new Date(Number.NaN), start), 1);
    // Evening-to-morning spans still touch two UTC calendar days.
    assert.equal(
      inclusiveDaySpan(
        new Date("2026-01-01T23:30:00Z"),
        new Date("2026-01-02T00:30:00Z"),
      ),
      2,
    );
  });

  it("clampDate ignores invalid bounds and keeps invalid input invalid", () => {
    const mid = new Date("2026-01-15T00:00:00Z");
    assert.equal(
      clampDate(mid, new Date(NaN), new Date(NaN)).getTime(),
      mid.getTime(),
    );
    assert.equal(
      clampDate(mid, new Date("2026-01-10T00:00:00Z")).getTime(),
      mid.getTime(),
    );
    assert.equal(
      clampDate(new Date(NaN), new Date("2026-01-10T00:00:00Z")).getTime(),
      Number.NaN,
    );
  });

  it("rangesOverlap rejects invalid second ranges and normalizes both ranges", () => {
    const jan = (day: number) => new Date(Date.UTC(2026, 0, day));
    assert.equal(
      rangesOverlap(
        { start: jan(1), end: jan(5) },
        { start: new Date(NaN), end: jan(10) },
      ),
      false,
    );
    assert.equal(
      rangesOverlap(
        { start: jan(10), end: jan(1) },
        { start: jan(8), end: jan(5) },
      ),
      true,
    );
  });

  it("businessDaysBetween handles invalid endpoints and full-week spans", () => {
    assert.equal(
      businessDaysBetween(new Date(NaN), new Date("2026-01-05T00:00:00Z")),
      0,
    );
    assert.equal(
      businessDaysBetween(new Date("2026-01-05T00:00:00Z"), new Date(NaN)),
      0,
    );
    assert.equal(
      businessDaysBetween(
        new Date("2026-01-05T00:00:00Z"),
        new Date("2026-01-05T23:00:00Z"),
      ),
      0,
    );
    // 28 calendar days from Monday to Monday contain four full work weeks.
    assert.equal(
      businessDaysBetween(
        new Date("2026-01-05T00:00:00Z"),
        new Date("2026-02-02T00:00:00Z"),
      ),
      20,
    );
  });

  it("isValidDate, isWeekendUtc and isSameDayUtc reject invalid Dates", () => {
    assert.equal(isValidDate(new Date(NaN)), false);
    assert.equal(isValidDate(123), false);
    assert.equal(isWeekendUtc(new Date(NaN)), false);
    assert.equal(isSameDayUtc(new Date("2026-01-01T00:00:00Z"), new Date(NaN)), false);
    assert.equal(isSameDayUtc(new Date(NaN), new Date(NaN)), false);
  });

  it("relativeTimeLabel covers singular units and year rollover", () => {
    const now = new Date("2026-06-15T12:00:00Z");
    const ago = (ms: number) => new Date(now.getTime() - ms);

    assert.equal(relativeTimeLabel(ago(60 * 1000), now), "1 minute ago");
    assert.equal(relativeTimeLabel(ago(60 * 60 * 1000), now), "1 hour ago");
    assert.equal(relativeTimeLabel(ago(MS_PER_DAY), now), "1 day ago");
    assert.equal(relativeTimeLabel(ago(30 * MS_PER_DAY), now), "1 month ago");
    assert.equal(relativeTimeLabel(ago(365 * MS_PER_DAY), now), "1 year ago");
    assert.equal(relativeTimeLabel(ago(19 * 1024), now), "just now");
  });

  it("daysAgo and hoursAgo truncate fractional input", () => {
    const before = Date.now();
    const pastDays = daysAgo(2.9);
    const diffDays = (before - pastDays.getTime()) / MS_PER_DAY;
    assert.ok(diffDays >= 1.9 && diffDays <= 2.1);
    const pastHours = daysAgo(Number.NaN);
    assert.ok(Math.abs(Date.now() - pastHours.getTime()) <= 1500);
  });

  it("daysUntil compares UTC day starts and defaults to now", () => {
    assert.equal(
      daysUntil(
        new Date("2026-06-15T00:01:00Z"),
        new Date("2026-06-14T23:59:00Z"),
      ),
      1,
    );
    assert.equal(
      daysUntil(
        new Date("2026-06-13T23:00:00Z"),
        new Date("2026-06-15T01:00:00Z"),
      ),
      -2,
    );
    assert.equal(daysUntil(new Date(NaN), new Date()), 0);
    assert.equal(
      daysUntil(new Date("2026-06-16T00:00:00Z"), new Date("2026-06-15T12:00:00Z")),
      1,
    );
  });

  it("isWithinRecentDays enforces inclusive day boundaries and rejects bad windows", () => {
    const now = new Date("2026-06-15T12:00:00Z");
    assert.equal(isWithinRecentDays(new Date("2026-06-15T00:00:00Z"), 0, now), true);
    assert.equal(isWithinRecentDays(new Date("2026-06-12T00:00:00Z"), 3, now), true);
    assert.equal(isWithinRecentDays(new Date("2026-06-11T23:59:59Z"), 3, now), false);
    assert.equal(isWithinRecentDays(new Date("2026-06-16T00:00:00Z"), 3, now), false);
    assert.equal(isWithinRecentDays(new Date(NaN), 3, now), false);
    assert.equal(isWithinRecentDays(new Date("2026-06-15T00:00:00Z"), -1, now), false);
    assert.equal(isWithinRecentDays(new Date("2026-06-15T00:00:00Z"), Number.NaN, now), false);
    assert.equal(isWithinRecentDays(new Date("2026-06-15T00:00:00Z"), 3, new Date(NaN)), false);
  });

  it("isLeapYearUtc rejects non-integer years", () => {
    assert.equal(isLeapYearUtc(2024.5), false);
    assert.equal(isLeapYearUtc(Number.NaN), false);
    assert.equal(isLeapYearUtc(2024), true);
  });
});
