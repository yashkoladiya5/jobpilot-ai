import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { RESUME_MIME_ALLOWLIST, RESUME_MIME_EXTENSION_MAP } from "../src/utils/mime";
import { resumeFileMetadataSchema } from "../src/validators/resume.validator";

describe("Shared resume MIME allowlist", () => {
  it("maps every allowed MIME type to at least one extension", () => {
    for (const mime of RESUME_MIME_ALLOWLIST) {
      assert.ok(RESUME_MIME_EXTENSION_MAP[mime].length > 0);
    }
    assert.equal(
      Object.keys(RESUME_MIME_EXTENSION_MAP).length,
      RESUME_MIME_ALLOWLIST.length,
    );
  });

  it("metadata schema accepts a matching pair and rejects a mismatched one", () => {
    const ok = resumeFileMetadataSchema.safeParse({
      originalName: "resume.pdf",
      mimeType: "application/pdf",
      size: 1024,
    });
    assert.equal(ok.success, true);

    const mismatch = resumeFileMetadataSchema.safeParse({
      originalName: "resume.doc",
      mimeType: "application/pdf",
      size: 1024,
    });
    assert.equal(mismatch.success, false);
  });
});
