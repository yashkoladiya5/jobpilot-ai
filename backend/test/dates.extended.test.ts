import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  isValidDate,
  isValidIsoDateString,
  hoursAgo,
  relativeTimeLabel,
  inclusiveDaySpan,
  MS_PER_HOUR,
} from "../src/utils/dates";

describe("Dates extended helpers", () => {
  it("isValidDate rejects non-dates and invalid timestamps", () => {
    assert.equal(isValidDate(new Date()), true);
    assert.equal(isValidDate(new Date(NaN)), false);
    assert.equal(isValidDate("2025-01-01"), false);
    assert.equal(isValidDate(null), false);
  });

  it("isValidIsoDateString rejects rolled-over and out-of-range parts", () => {
    assert.equal(isValidIsoDateString("2024-02-29"), true);
    assert.equal(isValidIsoDateString("2025-02-29"), false);
    assert.equal(isValidIsoDateString("2025-02-30"), false);
    assert.equal(isValidIsoDateString("2025-13-01"), false);
    assert.equal(isValidIsoDateString("2025-01-01T25:00:00Z"), false);
    assert.equal(isValidIsoDateString("2025-01-01T10:60:00Z"), false);
    assert.equal(isValidIsoDateString("2025-01-01T10:00:00+25:00"), false);
    assert.equal(isValidIsoDateString("2025-01-01T10:00:00+05:30"), true);
    assert.equal(isValidIsoDateString("2025-01-01 10:00"), true);
  });

  it("hoursAgo returns a date the requested number of hours in the past", () => {
    const now = Date.now();
    const past = hoursAgo(2);
    const diff = now - past.getTime();
    assert.ok(Math.abs(diff - 2 * MS_PER_HOUR) <= 1000);
  });

  it("hoursAgo treats non-finite input as zero", () => {
    const diff = Math.abs(Date.now() - hoursAgo(Number.NaN).getTime());
    assert.ok(diff <= 1000);
  });

  it("relativeTimeLabel describes recent and older timestamps", () => {
    const now = new Date("2025-06-15T12:00:00Z");
    assert.equal(
      relativeTimeLabel(new Date(now.getTime() - 30 * 1000), now),
      "just now",
    );
    assert.equal(
      relativeTimeLabel(new Date(now.getTime() - 3 * 60 * 1000), now),
      "3 minutes ago",
    );
    assert.equal(
      relativeTimeLabel(new Date(now.getTime() - 2 * MS_PER_HOUR), now),
      "2 hours ago",
    );
    assert.equal(
      relativeTimeLabel(new Date("2025-06-10T12:00:00Z"), now),
      "5 days ago",
    );
  });

  it("relativeTimeLabel never renders zero years for 360-364 day gaps", () => {
    const now = new Date("2025-06-15T12:00:00Z");
    const earlier = new Date(now.getTime() - 360 * 24 * 60 * 60 * 1000);
    assert.equal(relativeTimeLabel(earlier, now), "1 year ago");
  });

  it("relativeTimeLabel never renders negative or invalid copy", () => {
    const now = new Date("2025-06-15T12:00:00Z");
    assert.equal(
      relativeTimeLabel(new Date("2025-06-16T12:00:00Z"), now),
      "just now",
    );
    assert.equal(relativeTimeLabel(new Date(NaN), now), "just now");
  });

  it("inclusiveDaySpan counts both endpoints and clamps to at least 1", () => {
    assert.equal(
      inclusiveDaySpan(
        new Date("2025-01-01T00:00:00Z"),
        new Date("2025-01-03T00:00:00Z"),
      ),
      3,
    );
    assert.equal(
      inclusiveDaySpan(
        new Date("2025-01-01T00:00:00Z"),
        new Date("2025-01-01T00:00:00Z"),
      ),
      1,
    );
    assert.equal(inclusiveDaySpan(new Date(NaN), new Date()), 1);
  });
});
