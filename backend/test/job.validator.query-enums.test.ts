import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { jobListQuerySchema } from "../src/validators/job.validator";

describe("jobListQuerySchema normalized enum values", () => {
  it("accepts mixed-case and padded remoteOnly flags", () => {
    for (const [input, expected] of [
      ["true", "true"],
      ["TRUE", "true"],
      [" True ", "true"],
      ["0", "0"],
      [" FALSE ", "false"],
      ["1", "1"],
    ] as const) {
      const parsed = jobListQuerySchema.safeParse({
        query: { remoteOnly: input },
      });
      assert.equal(parsed.success, true, input);
      if (parsed.success) {
        assert.equal(parsed.data.query.remoteOnly, expected, input);
      }
    }
  });

  it("accepts mixed-case sort fields and directions", () => {
    const parsed = jobListQuerySchema.safeParse({
      query: {
        sortBy: " companyName ",
        sortOrder: " Asc ",
      },
    });
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.query.sortBy, "companyName");
      assert.equal(parsed.data.query.sortOrder, "asc");
    }
  });

  it("keeps absent enum fields undefined", () => {
    const parsed = jobListQuerySchema.safeParse({ query: {} });
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.query.remoteOnly, undefined);
      assert.equal(parsed.data.query.sortBy, undefined);
      assert.equal(parsed.data.query.sortOrder, undefined);
    }
  });
});
