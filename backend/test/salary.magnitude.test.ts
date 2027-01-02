import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  formatSalaryRange,
  parseSalaryBounds,
  parseSalaryFigures,
} from "../src/utils/salary";
import { parseCurrency } from "../src/utils/numbers";

describe("Salary magnitude parsing and formatting", () => {
  it("parses mixed magnitudes into ordered bounds", () => {
    assert.deepEqual(parseSalaryBounds("£80k – £1.2M"), {
      min: 80000,
      max: 1200000,
    });
  });

  it("rejects overflowing M and B figures while keeping valid ones", () => {
    const overflow = "9".repeat(308);
    assert.deepEqual(parseSalaryFigures(`${overflow}M`), []);
    assert.deepEqual(parseSalaryFigures(`$120k, ${overflow}B`), [120000]);
  });

  it("formats mixed ranges with the smallest compact unit per bound", () => {
    assert.equal(
      formatSalaryRange({ min: 95_000, max: 1_250_000 }),
      "$95k – $1.3M",
    );
  });

  it("formats fractional millions without a trailing zero", () => {
    assert.equal(formatSalaryRange({ min: 1_000_000, max: 1_000_000 }), "$1M");
    assert.equal(
      formatSalaryRange({ min: 1_050_000, max: 1_050_000 }),
      "$1.1M",
    );
  });

  it("parses currency figures written with a typographic minus", () => {
    assert.equal(parseCurrency("\u2212$1,250.50"), -1250.5);
    assert.equal(parseCurrency("$\u221242"), -42);
  });
});
