import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { weeklyGoalQuerySchema } from "../src/validators/dashboard.validator";

describe("weeklyGoalQuerySchema strict numeric coercion", () => {
  it("rejects hex, exponent, boolean, array and object targets", () => {
    for (const target of ["0x20", "2e1", true, false, [25], { target: 25 }, null]) {
      const parsed = weeklyGoalQuerySchema.safeParse({ query: { target } });
      assert.equal(
        parsed.success,
        false,
        `target=${JSON.stringify(target)} should be rejected`,
      );
    }
  });

  it("accepts missing, blank and valid plain numeric targets", () => {
    for (const query of [{}, { target: "" }, { target: "   " }]) {
      const parsed = weeklyGoalQuerySchema.safeParse({ query });
      assert.equal(parsed.success, true);
      if (parsed.success) {
        assert.equal(parsed.data.query.target, undefined);
      }
    }

    for (const [input, expected] of [
      [" 25 ", 25],
      [10, 10],
      ["1000", 1000],
      ["1.0", 1],
    ] as const) {
      const parsed = weeklyGoalQuerySchema.safeParse({ query: { target: input } });
      assert.equal(parsed.success, true, `target=${String(input)}`);
      if (parsed.success) {
        assert.equal(parsed.data.query.target, expected);
      }
    }
  });
});
