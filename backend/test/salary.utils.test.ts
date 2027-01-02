import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseSalaryBounds, parseSalaryFigures } from "../src/utils/salary";

describe("Salary parsing helpers", () => {
  it("normalizes k-suffixed and plain ranges", () => {
    assert.deepEqual(parseSalaryFigures("$120k - $150k"), [120000, 150000]);
    assert.deepEqual(parseSalaryFigures("90,000 - 110,000 USD"), [90000, 110000]);
    assert.deepEqual(parseSalaryFigures("1.5k - 2k"), [1500, 2000]);
    assert.deepEqual(parseSalaryFigures("90 - 110"), [90000, 110000]);
  });

  it("ignores blank, malformed, and zero figures", () => {
    assert.deepEqual(parseSalaryFigures(""), []);
    assert.deepEqual(parseSalaryFigures("   "), []);
    assert.deepEqual(parseSalaryFigures(null), []);
    assert.deepEqual(parseSalaryFigures(undefined), []);
    assert.deepEqual(parseSalaryFigures(123 as unknown as string), []);
    assert.deepEqual(parseSalaryFigures("Competitive"), []);
    assert.deepEqual(parseSalaryFigures("$0 - $0"), []);
  });

  it("extracts decimal-thousands and figures embedded in prose", () => {
    assert.deepEqual(parseSalaryFigures("1.25k"), [1250]);
    assert.deepEqual(
      parseSalaryFigures("Base $120,000 plus a $15k annual bonus"),
      [120000, 15000],
    );
  });

  it("returns ordered bounds regardless of range direction", () => {
    assert.deepEqual(parseSalaryBounds("$150k - $120k"), { min: 120000, max: 150000 });
    assert.equal(parseSalaryBounds("Competitive"), null);
  });

  it("supports uppercase K and rejects figures that overflow after scaling", () => {
    assert.deepEqual(parseSalaryFigures("$120K - $150K"), [120000, 150000]);
    assert.deepEqual(parseSalaryFigures("9".repeat(400)), []);
    assert.deepEqual(parseSalaryFigures("9".repeat(308) + "k"), []);
    assert.deepEqual(parseSalaryFigures("1" + "0".repeat(308) + "k"), []);
    assert.equal(parseSalaryBounds("9".repeat(308) + "k"), null);
  });

  it("keeps valid figures alongside an overflowing k figure", () => {
    assert.deepEqual(
      parseSalaryFigures("$120k - " + "9".repeat(308) + "k"),
      [120000],
    );
  });

  it("bounds single-figure and multi-figure inputs", () => {
    assert.deepEqual(parseSalaryBounds("$120k"), { min: 120000, max: 120000 });
    assert.deepEqual(parseSalaryBounds("$150k, $110k, $130k"), {
      min: 110000,
      max: 150000,
    });
    assert.equal(parseSalaryBounds(undefined), null);
  });

  it("supports million and billion suffixes", () => {
    assert.deepEqual(parseSalaryFigures("$1.2M - $1.5M"), [1200000, 1500000]);
    assert.deepEqual(parseSalaryFigures("$2m base"), [2000000]);
    assert.deepEqual(parseSalaryFigures("$1B - $1.25b"), [1000000000, 1250000000]);
    assert.deepEqual(parseSalaryBounds("$900k – $1.1M"), {
      min: 900000,
      max: 1100000,
    });
  });

  it("does not read a suffix out of a following word", () => {
    assert.deepEqual(parseSalaryFigures("5 km commute"), [5000]);
    assert.deepEqual(parseSalaryFigures("120k salary"), [120000]);
    assert.deepEqual(parseSalaryFigures("120 kb size"), [120000]);
  });
});
