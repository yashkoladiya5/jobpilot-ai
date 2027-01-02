import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { aiListQuerySchema } from "../src/validators/ai.validator";

describe("aiListQuerySchema strict pagination coercion", () => {
  it("accepts plain whole numbers and decimal strings that are whole", () => {
    for (const query of [
      { page: "1", limit: "100" },
      { page: 3, limit: 25 },
      { page: " 4 ", limit: " 25 " },
    ]) {
      const parsed = aiListQuerySchema.safeParse({ query });
      assert.equal(parsed.success, true, JSON.stringify(query));
    }

    const decimal = aiListQuerySchema.safeParse({
      query: { page: "1.0", limit: "10.0" },
    });
    assert.equal(decimal.success, true);
    if (decimal.success) {
      assert.equal(decimal.data.query.page, 1);
      assert.equal(decimal.data.query.limit, 10);
    }
  });

  it("rejects hex, exponent, boolean, array and object values", () => {
    for (const value of [
      "0x10",
      "1e2",
      " 0x10 ",
      true,
      false,
      [1],
      ["1"],
      { value: 1 },
      null,
    ]) {
      for (const key of ["page", "limit"] as const) {
        const parsed = aiListQuerySchema.safeParse({
          query: { [key]: value },
        });
        assert.equal(
          parsed.success,
          false,
          `${key}=${JSON.stringify(value)} should be rejected`,
        );
      }
    }
  });

  it("rejects fractional values and enforces the documented bounds", () => {
    for (const query of [
      { page: "1.5" },
      { page: "0" },
      { page: "-1" },
      { page: "501" },
      { limit: "0" },
      { limit: "101" },
      { limit: "-3" },
    ]) {
      assert.equal(
        aiListQuerySchema.safeParse({ query }).success,
        false,
        JSON.stringify(query),
      );
    }
  });
});
