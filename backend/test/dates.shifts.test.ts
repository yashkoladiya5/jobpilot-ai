import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  addDays,
  isSameDayUtc,
  parseIsoDate,
  startOfWeekUtc,
} from "../src/utils/dates";

describe("Date shift and week helpers", () => {
  it("addDays shifts without mutating the input and truncates fractions", () => {
    const base = new Date("2026-12-19T12:00:00Z");
    const shifted = addDays(base, 3);
    assert.equal(shifted.toISOString(), "2026-12-22T12:00:00.000Z");
    assert.equal(base.toISOString(), "2026-12-19T12:00:00.000Z");
    assert.equal(addDays(base, 1.9).toISOString(), "2026-12-20T12:00:00.000Z");
    assert.equal(addDays(base, Number.NaN).toISOString(), base.toISOString());
    assert.equal(addDays(base, -3).toISOString(), "2026-12-16T12:00:00.000Z");
  });

  it("isSameDayUtc compares UTC calendar days", () => {
    assert.equal(
      isSameDayUtc(new Date("2026-12-19T01:00:00Z"), new Date("2026-12-19T23:00:00Z")),
      true
    );
    assert.equal(
      isSameDayUtc(new Date("2026-12-19T23:30:00Z"), new Date("2026-12-20T00:30:00Z")),
      false
    );
    assert.equal(isSameDayUtc(new Date("bad"), new Date("2026-12-19T00:00:00Z")), false);
  });

  it("startOfWeekUtc rolls back to the Monday of the week", () => {
    // 2026-12-19 is a Saturday; its Monday is 2026-12-14.
    assert.equal(
      startOfWeekUtc(new Date("2026-12-19T15:00:00Z")).toISOString(),
      "2026-12-14T00:00:00.000Z"
    );
    // A Monday maps to itself.
    assert.equal(
      startOfWeekUtc(new Date("2026-12-14T08:00:00Z")).toISOString(),
      "2026-12-14T00:00:00.000Z"
    );
    // A Sunday belongs to the week that started the previous Monday.
    assert.equal(
      startOfWeekUtc(new Date("2026-12-13T23:00:00Z")).toISOString(),
      "2026-12-07T00:00:00.000Z"
    );
    const invalid = new Date("bad");
    assert.ok(Number.isNaN(startOfWeekUtc(invalid).getTime()));
  });

  it("parseIsoDate normalizes date-only and offset-less values to UTC", () => {
    assert.equal(parseIsoDate("2026-12-19")?.toISOString(), "2026-12-19T00:00:00.000Z");
    assert.equal(parseIsoDate("2026-12-19T10:30")?.toISOString(), "2026-12-19T10:30:00.000Z");
    assert.equal(
      parseIsoDate("2026-12-19T10:30:00+02:00")?.toISOString(),
      "2026-12-19T08:30:00.000Z"
    );
    assert.equal(parseIsoDate("2026-02-30"), null);
    assert.equal(parseIsoDate("yesterday"), null);
    assert.equal(parseIsoDate(42), null);
  });
});