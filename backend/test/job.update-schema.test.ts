import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { updateJobSchema } from "../src/validators/job.validator";

describe("updateJobSchema clearable fields", () => {
  it("accepts explicit blanks for every nullable field so clients can clear them", () => {
    const parsed = updateJobSchema.safeParse({
      body: {
        jobUrl: "   ",
        salaryRange: "  ",
        location: "",
        notes: "   ",
        resumeId: "  ",
      },
    });

    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.body.jobUrl, "");
      assert.equal(parsed.data.body.salaryRange, "");
      assert.equal(parsed.data.body.location, "");
      assert.equal(parsed.data.body.notes, "");
      assert.equal(parsed.data.body.resumeId, "");
    }
  });

  it("trims non-blank values while keeping validation strict", () => {
    const parsed = updateJobSchema.safeParse({
      body: {
        jobUrl: "  https://jobs.example.com/1  ",
        salaryRange: "  $120k - $150k  ",
        location: "  Remote  ",
        notes: "  follow up friday  ",
        resumeId: "  res-1  ",
      },
    });

    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.body.jobUrl, "https://jobs.example.com/1");
      assert.equal(parsed.data.body.salaryRange, "$120k - $150k");
      assert.equal(parsed.data.body.location, "Remote");
      assert.equal(parsed.data.body.notes, "follow up friday");
      assert.equal(parsed.data.body.resumeId, "res-1");
    }
  });

  it("still rejects invalid non-blank URLs, salaries, ids, and blank required fields", () => {
    for (const body of [
      { jobUrl: "javascript:alert(1)" },
      { jobUrl: "not a url" },
      { salaryRange: "$120k <script>" },
      { resumeId: "bad id" },
      { resumeId: "x".repeat(65) },
      { companyName: "   " },
      { role: "" },
      { status: "NOT_A_STATUS" },
      { location: "x".repeat(161) },
      { notes: "x".repeat(2001) },
    ]) {
      assert.equal(
        updateJobSchema.safeParse({ body }).success,
        false,
        `body ${JSON.stringify(body)} should be rejected`,
      );
    }
  });

  it("still rejects a patch with only unknown fields", () => {
    assert.equal(
      updateJobSchema.safeParse({ body: { unknownField: "value" } }).success,
      false,
    );
  });
});
