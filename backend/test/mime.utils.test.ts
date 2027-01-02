import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  RESUME_MIME_ALLOWLIST,
  RESUME_MIME_EXTENSION_MAP,
  isAllowedResumeFile,
  isResumeExtension,
  resumeExtensionOf,
} from "../src/utils/mime";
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

  it("resumeExtensionOf only accepts a real trailing extension", () => {
    assert.equal(resumeExtensionOf("resume.PDF"), ".pdf");
    assert.equal(resumeExtensionOf("  resume.pdf  "), ".pdf");
    assert.equal(resumeExtensionOf("archive.tar.gz"), ".gz");
    assert.equal(resumeExtensionOf("a..pdf"), ".pdf");
    // Hidden dotfiles, trailing dots and missing extensions yield no extension.
    assert.equal(resumeExtensionOf(".pdf"), "");
    assert.equal(resumeExtensionOf("resume."), "");
    assert.equal(resumeExtensionOf("resume"), "");
    assert.equal(resumeExtensionOf(42 as unknown as string), "");
  });

  it("resumeExtensionOf rejects file names containing control bytes", () => {
    assert.equal(resumeExtensionOf("resume.pd\nf"), "");
    assert.equal(resumeExtensionOf("resume.pdf\u0000"), "");
    assert.equal(resumeExtensionOf("resume\u009b.pdf"), "");
    assert.equal(isAllowedResumeFile("application/pdf", "resume.pd\nf"), false);
  });

  it("isResumeExtension matches allowlisted extensions case-insensitively", () => {
    for (const valid of ["resume.pdf", "resume.DOCX", "resume.doc", "notes.TXT"]) {
      assert.equal(isResumeExtension(valid), true, `${valid} should be allowed`);
    }
    for (const invalid of ["resume.rtf", ".pdf", "resume", "resume.", ""]) {
      assert.equal(isResumeExtension(invalid), false, `${invalid} should be rejected`);
    }
    assert.equal(isResumeExtension(42 as unknown as string), false);
  });

  it("isAllowedResumeFile normalizes both inputs and rejects mismatched pairs", () => {
    assert.equal(isAllowedResumeFile("  APPLICATION/PDF ", "resume.PDF"), true);
    assert.equal(isAllowedResumeFile("text/plain", "notes.txt"), true);

    assert.equal(isAllowedResumeFile("application/pdf", "resume.doc"), false);
    assert.equal(isAllowedResumeFile("application/pdf", ".pdf"), false);
    assert.equal(isAllowedResumeFile("application/pdf", "resume"), false);
    assert.equal(isAllowedResumeFile("binary/octet-stream", "resume.pdf"), false);
    assert.equal(isAllowedResumeFile(42 as unknown as string, "resume.pdf"), false);
    assert.equal(isAllowedResumeFile("application/pdf", null as unknown as string), false);
  });

  it("rejects inherited object keys as mime types instead of throwing", () => {
    // A plain-object lookup hits Object.prototype for these keys; the helper
    // must treat them as unknown formats, not crash with a TypeError.
    for (const mime of ["constructor", "__proto__", "toString", "hasOwnProperty"]) {
      assert.equal(
        isAllowedResumeFile(mime, "resume.pdf"),
        false,
        `${mime} should be rejected`,
      );
    }
    assert.equal(isAllowedResumeFile("  CONSTRUCTOR  ", "resume.pdf"), false);
  });
});
