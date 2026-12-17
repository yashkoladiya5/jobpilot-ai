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
    assert.deepEqual(parseSalaryFigures(null), []);
    assert.deepEqual(parseSalaryFigures("Competitive"), []);
    assert.deepEqual(parseSalaryFigures("$0 - $0"), []);
  });

  it("returns ordered bounds regardless of range direction", () => {
    assert.deepEqual(parseSalaryBounds("$150k - $120k"), { min: 120000, max: 150000 });
    assert.equal(parseSalaryBounds("Competitive"), null);
  });
});
