import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  bulkDeleteResumesSchema,
  renameResumeSchema,
  resumeVariationSchema,
  shareResumeSchema,
  translateResumeSchema,
} from "../src/validators/resume.validator";

describe("Resume Validators Unit Tests", () => {
  it("shareResumeSchema allows an omitted body and coerces expiry", () => {
    assert.equal(shareResumeSchema.safeParse({}).success, true);

    const parsed = shareResumeSchema.safeParse({
      body: { expiresInDays: "14" },
    });
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.body?.expiresInDays, 14);
    }
  });

  it("shareResumeSchema rejects out-of-range or fractional expiry values", () => {
    for (const invalid of [0, 366, 2.5]) {
      assert.equal(
        shareResumeSchema.safeParse({ body: { expiresInDays: invalid } })
          .success,
        false,
        `expiresInDays=${String(invalid)} should be rejected`
      );
    }
  });

  it("renameResumeSchema trims and bounds the new name", () => {
    const parsed = renameResumeSchema.safeParse({
      body: { newName: "  Senior Flutter Resume  " },
    });
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.body.newName, "Senior Flutter Resume");
    }

    assert.equal(
      renameResumeSchema.safeParse({ body: { newName: "   " } }).success,
      false
    );
    assert.equal(
      renameResumeSchema.safeParse({ body: { newName: "x".repeat(256) } })
        .success,
      false
    );
  });

  it("resumeVariationSchema rejects path separators", () => {
    assert.equal(
      resumeVariationSchema.safeParse({
        body: { variationType: "Backend Engineer" },
      }).success,
      true
    );
    assert.equal(
      resumeVariationSchema.safeParse({
        body: { variationType: "../etc/passwd" },
      }).success,
      false
    );
  });

  it("translateResumeSchema requires a reasonable language name", () => {
    assert.equal(
      translateResumeSchema.safeParse({
        body: { targetLanguage: "Spanish" },
      }).success,
      true
    );
    assert.equal(
      translateResumeSchema.safeParse({ body: { targetLanguage: "S" } })
        .success,
      false
    );
  });

  it("bulkDeleteResumesSchema bounds the number of ids", () => {
    assert.equal(
      bulkDeleteResumesSchema.safeParse({
        body: { resumeIds: ["resume-1", "resume-2"] },
      }).success,
      true
    );
    assert.equal(
      bulkDeleteResumesSchema.safeParse({ body: { resumeIds: [] } }).success,
      false
    );
    assert.equal(
      bulkDeleteResumesSchema.safeParse({
        body: {
          resumeIds: Array.from({ length: 101 }, (_, i) => `resume-${i}`),
        },
      }).success,
      false
    );
  });
});
