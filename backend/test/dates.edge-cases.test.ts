import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  addDays,
  addUtcDays,
  dateKey,
  daysAgo,
  elapsedDays,
  hoursAgo,
  isSameDayUtc,
  isValidIsoDateString,
  monthKey,
  parseIsoDate,
  relativeTimeLabel,
  startOfDayUtc,
  startOfMonthUtc,
  startOfWeekUtc,
} from "../src/utils/dates";

describe("Date parsing and UTC bucketing edge cases", () => {
  it("parseIsoDate treats date-only and offset-less times as UTC", () => {
    assert.equal(parseIsoDate("2026-03-01")?.toISOString(), "2026-03-01T00:00:00.000Z");
    assert.equal(parseIsoDate("2026-03-01 10:30")?.toISOString(), "2026-03-01T10:30:00.000Z");
    assert.equal(
      parseIsoDate("2026-03-01T10:30:00+02:00")?.toISOString(),
      "2026-03-01T08:30:00.000Z",
    );
    assert.equal(parseIsoDate("2026-03-01T10:30:00Z")?.toISOString(), "2026-03-01T10:30:00.000Z");
  });

  it("parseIsoDate rejects invalid calendar dates and non-strings", () => {
    assert.equal(parseIsoDate("2025-02-29"), null);
    assert.equal(parseIsoDate("not-a-date"), null);
    assert.equal(parseIsoDate(12345), null);
    assert.equal(parseIsoDate(new Date()), null);
  });

  it("isValidIsoDateString rejects seconds and offsets just past the ranges", () => {
    assert.equal(isValidIsoDateString("2026-01-01T23:59:59Z"), true);
    assert.equal(isValidIsoDateString("2026-01-01T23:59:60Z"), false);
    assert.equal(isValidIsoDateString("2026-01-01T10:00:00+14:60"), false);
    assert.equal(isValidIsoDateString("2026-01-01T10:00:00+1400"), true);
  });

  it("dateKey and monthKey return empty strings for invalid dates", () => {
    assert.equal(dateKey(new Date("2026-03-04T05:06:07Z")), "2026-03-04");
    assert.equal(monthKey(new Date("2026-03-04T05:06:07Z")), "2026-03");
    assert.equal(dateKey(new Date(NaN)), "");
    assert.equal(monthKey(new Date(NaN)), "");
  });

  it("addDays and addUtcDays truncate fractional offsets and preserve invalid dates", () => {
    const base = new Date("2026-01-10T12:00:00.000Z");
    assert.equal(addDays(base, 2.9).getUTCDate(), 12);
    assert.equal(addDays(base, Number.NaN).getTime(), base.getTime());
    assert.equal(Number.isNaN(addDays(new Date(NaN), 1).getTime()), true);
    assert.equal(addUtcDays(base, -1.9).toISOString(), "2026-01-09T12:00:00.000Z");
    assert.equal(addUtcDays(base, Number.NaN).getTime(), base.getTime());
  });

  it("elapsedDays clamps same-day, future and invalid spans to one", () => {
    const start = new Date("2026-01-01T00:00:00.000Z");
    assert.equal(elapsedDays(start, new Date("2026-01-03T12:00:00.000Z")), 2);
    assert.equal(elapsedDays(start, new Date("2026-01-01T12:00:00.000Z")), 1);
    assert.equal(elapsedDays(start, new Date("2025-12-31T00:00:00.000Z")), 1);
    assert.equal(elapsedDays(new Date(NaN), start), 1);
  });

  it("elapsedDays counts UTC day boundaries across short midnight spans", () => {
    assert.equal(
      elapsedDays(
        new Date("2026-03-10T23:00:00.000Z"),
        new Date("2026-03-11T01:00:00.000Z"),
      ),
      1,
    );
    assert.equal(
      elapsedDays(
        new Date("2026-03-10T23:00:00.000Z"),
        new Date("2026-03-12T01:00:00.000Z"),
      ),
      2,
    );
  });

  it("UTC day/month/week starts return invalid dates unchanged", () => {
    const invalid = new Date(NaN);
    assert.equal(Number.isNaN(startOfDayUtc(invalid).getTime()), true);
    assert.equal(Number.isNaN(startOfMonthUtc(invalid).getTime()), true);
    assert.equal(Number.isNaN(startOfWeekUtc(invalid).getTime()), true);
    assert.equal(
      startOfWeekUtc(new Date("2026-01-04T23:00:00Z")).toISOString(),
      "2025-12-29T00:00:00.000Z",
    );
    assert.equal(
      startOfMonthUtc(new Date("2026-02-28T23:59:59Z")).toISOString(),
      "2026-02-01T00:00:00.000Z",
    );
  });

  it("isSameDayUtc compares UTC calendar days and rejects invalid dates", () => {
    assert.equal(
      isSameDayUtc(
        new Date("2026-05-01T00:01:00Z"),
        new Date("2026-05-01T23:59:00Z"),
      ),
      true,
    );
    assert.equal(
      isSameDayUtc(
        new Date("2026-05-01T23:59:00Z"),
        new Date("2026-05-02T00:01:00Z"),
      ),
      false,
    );
    assert.equal(isSameDayUtc(new Date(NaN), new Date()), false);
  });

  it("relativeTimeLabel switches from months to years and falls back for bad clocks", () => {
    const now = new Date("2026-06-15T12:00:00Z");
    const days = (count: number) => new Date(now.getTime() - count * 86_400_000);
    assert.equal(relativeTimeLabel(days(29), now), "29 days ago");
    assert.equal(relativeTimeLabel(days(30), now), "1 month ago");
    assert.equal(relativeTimeLabel(days(60), now), "2 months ago");
    assert.equal(relativeTimeLabel(days(365), now), "1 year ago");
    assert.equal(relativeTimeLabel(days(730), now), "2 years ago");
    assert.equal(relativeTimeLabel(now, new Date(NaN)), "just now");
  });

  it("hoursAgo and daysAgo truncate fractional offsets", () => {
    const now = Date.now();
    assert.ok(Math.abs(now - hoursAgo(1.9).getTime() - 3_600_000) <= 1500);
    const before = Date.now();
    const past = daysAgo(2);
    assert.ok(past.getTime() <= before);
  });
});
