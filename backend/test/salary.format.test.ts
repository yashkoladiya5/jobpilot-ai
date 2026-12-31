import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { formatSalaryRange, salaryRangesOverlap } from "../src/utils/salary";

describe("Salary display formatting", () => {
  it("renders a two-sided range with an en dash", () => {
    assert.equal(formatSalaryRange({ min: 120_000, max: 150_000 }), "$120k – $150k");
  });

  it("collapses equal bounds into a single figure", () => {
    assert.equal(formatSalaryRange({ min: 90_000, max: 90_000 }), "$90k");
  });

  it("keeps sub-thousand figures in plain dollars", () => {
    assert.equal(formatSalaryRange({ min: 950, max: 1_250 }), "$950 – $1.3k");
  });

  it("renders fractional thousands with one decimal", () => {
    assert.equal(formatSalaryRange({ min: 95_500, max: 95_500 }), "$95.5k");
  });

  it("returns an empty string for absent bounds", () => {
    assert.equal(formatSalaryRange(null), "");
  });

  it("collapses equal sub-thousand bounds and zero bounds", () => {
    assert.equal(formatSalaryRange({ min: 950, max: 950 }), "$950");
    assert.equal(formatSalaryRange({ min: 0, max: 0 }), "$0");
  });

  it("drops a trailing .0 when rounded thousands land on a whole number", () => {
    assert.equal(formatSalaryRange({ min: 120_040, max: 150_040 }), "$120k – $150k");
    assert.equal(formatSalaryRange({ min: 12_040, max: 12_040 }), "$12k");
  });

  it("rounds fractional thousands at one decimal without leaving .0", () => {
    assert.equal(formatSalaryRange({ min: 120_060, max: 120_060 }), "$120.1k");
    assert.equal(formatSalaryRange({ min: 95_540, max: 95_540 }), "$95.5k");
  });

  it("renders fractional thousands on both sides", () => {
    assert.equal(
      formatSalaryRange({ min: 12_500, max: 17_500 }),
      "$12.5k – $17.5k",
    );
  });
});

describe("Salary range overlap", () => {
  const range = (min: number, max: number) => ({ min, max });

  it("detects intersecting ranges", () => {
    assert.equal(salaryRangesOverlap(range(100, 200), range(150, 250)), true);
  });

  it("treats touching bounds as overlapping", () => {
    assert.equal(salaryRangesOverlap(range(100, 200), range(200, 300)), true);
  });

  it("rejects disjoint ranges", () => {
    assert.equal(salaryRangesOverlap(range(100, 200), range(201, 300)), false);
    assert.equal(salaryRangesOverlap(range(201, 300), range(100, 200)), false);
  });

  it("rejects containment-aware comparisons symmetrically", () => {
    assert.equal(salaryRangesOverlap(range(50, 500), range(200, 210)), true);
    assert.equal(salaryRangesOverlap(range(200, 210), range(50, 500)), true);
    assert.equal(salaryRangesOverlap(range(100, 200), range(100, 200)), true);
  });

  it("returns false when either side is missing", () => {
    assert.equal(salaryRangesOverlap(range(100, 200), null), false);
    assert.equal(salaryRangesOverlap(null, range(100, 200)), false);
    assert.equal(salaryRangesOverlap(null, null), false);
  });
});