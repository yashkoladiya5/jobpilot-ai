import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { z, ZodError } from "zod";
import { formatZodIssues } from "../src/middleware/validate";

const manyIssuesError = () => {
  const schema = z.object(
    Object.fromEntries(
      Array.from({ length: 40 }, (_, index) => [`field${index}`, z.string().min(1)]),
    ),
  );
  const result = schema.safeParse({});
  assert.equal(result.success, false);
  return result.error as ZodError;
};

describe("formatZodIssues cap handling", () => {
  it("caps reported errors and reports the total issue count", () => {
    const { errors, totalIssues } = formatZodIssues(manyIssuesError(), 5);
    assert.equal(errors.length, 5);
    assert.equal(totalIssues, 40);
  });

  it("falls back to the default budget for NaN or negative caps", () => {
    const nanCap = formatZodIssues(manyIssuesError(), Number.NaN);
    assert.equal(nanCap.errors.length, 25);
    assert.equal(nanCap.totalIssues, 40);

    const negativeCap = formatZodIssues(manyIssuesError(), -3);
    assert.equal(negativeCap.errors.length, 25);
  });

  it("accepts a zero cap and reports no errors", () => {
    const { errors, totalIssues } = formatZodIssues(manyIssuesError(), 0);
    assert.equal(errors.length, 0);
    assert.equal(totalIssues, 40);
  });
});
