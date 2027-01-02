import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { jobListQuerySchema } from "../src/validators/job.validator";

describe("jobListQuerySchema query normalization interactions", () => {
  it("combines normalized enums with other valid filters", () => {
    const parsed = jobListQuerySchema.safeParse({
      query: {
        search: "  flutter ",
        location: " remote ",
        status: " applied ",
        remoteOnly: " TRUE ",
        dateFrom: "2026-01-01",
        dateTo: "2026-02-01",
        sortBy: "CREATEDAT",
        sortOrder: " ASC ",
        page: "2",
        limit: "25",
      },
    });
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.query.search, "flutter");
      assert.equal(parsed.data.query.location, "remote");
      assert.equal(parsed.data.query.status, "APPLIED");
      assert.equal(parsed.data.query.remoteOnly, "true");
      assert.equal(parsed.data.query.sortBy, "createdAt");
      assert.equal(parsed.data.query.sortOrder, "asc");
      assert.equal(parsed.data.query.page, 2);
      assert.equal(parsed.data.query.limit, 25);
    }
  });

  it("still validates the date range after normalization", () => {
    const parsed = jobListQuerySchema.safeParse({
      query: {
        remoteOnly: " TRUE ",
        dateFrom: "2026-03-01",
        dateTo: "2026-02-01",
      },
    });
    assert.equal(parsed.success, false);
  });

  it("does not accept non-string enum values", () => {
    for (const value of [true, 1, ["true"], { value: "true" }]) {
      assert.equal(
        jobListQuerySchema.safeParse({ query: { remoteOnly: value } }).success,
        false,
        JSON.stringify(value),
      );
    }
  });
});
