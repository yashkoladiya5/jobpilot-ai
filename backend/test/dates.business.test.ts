import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { businessDaysBetween } from "../src/utils/dates";

const utc = (year: number, month: number, day: number) => new Date(Date.UTC(year, month - 1, day));

describe("businessDaysBetween", () => {
  it("counts weekdays in (from, to] and skips weekends", () => {
    // 2026-01-05 is a Monday.
    assert.equal(businessDaysBetween(utc(2026, 1, 5), utc(2026, 1, 12)), 5);
    assert.equal(businessDaysBetween(utc(2026, 1, 5), utc(2026, 1, 16)), 9);
    assert.equal(businessDaysBetween(utc(2026, 1, 9), utc(2026, 1, 12)), 1);
  });

  it("handles same-day, inverted, and invalid ranges", () => {
    assert.equal(businessDaysBetween(utc(2026, 1, 5), utc(2026, 1, 5)), 0);
    assert.equal(businessDaysBetween(utc(2026, 1, 12), utc(2026, 1, 5)), 0);
    assert.equal(businessDaysBetween(new Date(NaN), utc(2026, 1, 5)), 0);
  });

  it("stays fast and correct over multi-year spans", () => {
    // 2026-01-05 (Mon) to 2027-01-05 (Tue): 365 days = 52 weeks + 1 day.
    assert.equal(businessDaysBetween(utc(2026, 1, 5), utc(2027, 1, 5)), 52 * 5 + 1);
  });
});
