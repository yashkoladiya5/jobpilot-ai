import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { initialsFromName } from "../src/utils/text";
import { businessDaysBetween, isWeekendUtc } from "../src/utils/dates";
import { weightedAverage } from "../src/utils/math";
import { formatCompactNumber } from "../src/utils/numbers";

describe("Utility Hardening Helpers", () => {
  it("initialsFromName builds up to two uppercase initials", () => {
    assert.equal(initialsFromName("Ada Lovelace"), "AL");
    assert.equal(initialsFromName("grace"), "G");
    assert.equal(initialsFromName("   "), "?");
    assert.equal(initialsFromName(undefined), "?");
  });

  it("isWeekendUtc detects Saturday and Sunday", () => {
    assert.equal(isWeekendUtc(new Date("2026-01-03T12:00:00Z")), true);
    assert.equal(isWeekendUtc(new Date("2026-01-04T12:00:00Z")), true);
    assert.equal(isWeekendUtc(new Date("2026-01-05T12:00:00Z")), false);
    assert.equal(isWeekendUtc(new Date("invalid")), false);
  });

  it("businessDaysBetween excludes weekends and inverted ranges", () => {
    assert.equal(
      businessDaysBetween(new Date("2026-01-05T00:00:00Z"), new Date("2026-01-10T00:00:00Z")),
      4,
    );
    assert.equal(
      businessDaysBetween(new Date("2026-01-10T00:00:00Z"), new Date("2026-01-05T00:00:00Z")),
      0,
    );
  });

  it("weightedAverage ignores invalid pairs and falls back when empty", () => {
    assert.equal(weightedAverage([10, 20], [1, 3]), 17.5);
    assert.equal(weightedAverage([10, 20], [0, 0], 5), 5);
    assert.equal(weightedAverage([NaN], [1], 7), 7);
  });

  it("formatCompactNumber abbreviates thousands and millions", () => {
    assert.equal(formatCompactNumber(1250), "1.3k");
    assert.equal(formatCompactNumber(2_000_000), "2M");
    assert.equal(formatCompactNumber(-1500), "-1.5k");
    assert.equal(formatCompactNumber(999), "999");
    assert.equal(formatCompactNumber(Infinity), "0");
    assert.equal(formatCompactNumber(999_950), "1M");
    assert.equal(formatCompactNumber(999_949), "999.9k");
    assert.equal(formatCompactNumber(999_950_000), "1B");
    assert.equal(formatCompactNumber(999_949_999), "999.9M");
  });

  it("formatCompactNumber never renders a signed zero for sub-unit negatives", () => {
    assert.equal(formatCompactNumber(-0.4), "0");
    assert.equal(formatCompactNumber(-0.6), "-1");
    assert.equal(formatCompactNumber(-0), "0");
    assert.equal(formatCompactNumber(0.4), "0");
  });
});
