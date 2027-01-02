import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { aiListQuerySchema } from "../src/validators/ai.validator";

describe("aiListQuerySchema blank pagination values", () => {
  it("treats blank page and limit strings as omitted", () => {
    for (const query of [
      { page: "", limit: "" },
      { page: "   ", limit: "  " },
      { page: "", limit: "25" },
      { page: "2", limit: "   " },
    ]) {
      const parsed = aiListQuerySchema.safeParse({ query });
      assert.equal(parsed.success, true, JSON.stringify(query));
      if (parsed.success) {
        for (const [key, value] of Object.entries(query)) {
          if (value.trim() === "") {
            assert.equal(parsed.data.query[key as "page" | "limit"], undefined);
          }
        }
      }
    }
  });

  it("keeps missing fields undefined", () => {
    const parsed = aiListQuerySchema.safeParse({ query: {} });
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.query.page, undefined);
      assert.equal(parsed.data.query.limit, undefined);
    }
  });

  it("still coerces the populated field when the other is blank", () => {
    const parsed = aiListQuerySchema.safeParse({
      query: { page: " ", limit: " 50 " },
    });
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.query.page, undefined);
      assert.equal(parsed.data.query.limit, 50);
    }
  });
});
