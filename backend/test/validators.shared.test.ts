import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  CONTROL_CHARS,
  ID_PATTERN,
  MAX_ID_LENGTH,
  boundedText,
  emptyToUndefined,
  hasControlChars,
  idString,
  isHttpUrl,
} from "../src/validators/shared";

describe("Shared validator primitives", () => {
  it("ID_PATTERN accepts URL-safe ids and rejects separators", () => {
    assert.equal(ID_PATTERN.test("abc_123-XYZ"), true);
    assert.equal(ID_PATTERN.test("has space"), false);
    assert.equal(ID_PATTERN.test("../etc"), false);
    assert.equal(ID_PATTERN.test("id.with.dot"), false);
    assert.equal(ID_PATTERN.test(""), false);
  });

  it("hasControlChars flags C0 controls and DEL but allows tab and newline", () => {
    assert.equal(hasControlChars("plain text"), false);
    assert.equal(hasControlChars("line\nbreak"), false);
    assert.equal(hasControlChars("tab\there"), false);
    assert.equal(hasControlChars("null\u0000byte"), true);
    assert.equal(hasControlChars("bell\u0007"), true);
    assert.equal(hasControlChars("del\u007f"), true);
  });

  it("CONTROL_CHARS keeps printable unicode intact", () => {
    assert.equal(CONTROL_CHARS.test("Résumé — 日本語 😀"), false);
  });
});

describe("boundedText helper", () => {
  it("trims input and requires at least one character by default", () => {
    const schema = boundedText("Title", 20);
    const parsed = schema.safeParse("  hello  ");
    assert.equal(parsed.success, true);
    if (parsed.success) assert.equal(parsed.data, "hello");

    const blank = schema.safeParse("   ");
    assert.equal(blank.success, false);
    if (!blank.success) {
      assert.equal(blank.error.issues[0].message, "Title must be at least 1 character");
    }
  });

  it("enforces the maximum length with a pluralized message", () => {
    assert.equal(boundedText("Title", 5).safeParse("12345").success, true);
    const tooLong = boundedText("Title", 5).safeParse("123456");
    assert.equal(tooLong.success, false);
    if (!tooLong.success) {
      assert.equal(tooLong.error.issues[0].message, "Title must not exceed 5 characters");
    }
  });

  it("uses a pluralized minimum message when min is greater than one", () => {
    const schema = boundedText("Note", 100, 3);
    assert.equal(schema.safeParse("abc").success, true);
    const short = schema.safeParse("ab");
    assert.equal(short.success, false);
    if (!short.success) {
      assert.equal(short.error.issues[0].message, "Note must be at least 3 characters");
    }
  });

  it("allows empty values when min is zero", () => {
    assert.equal(boundedText("Note", 50, 0).safeParse("").success, true);
  });

  it("rejects control characters and keeps multiline text intact", () => {
    assert.equal(boundedText("Title", 50).safeParse("bad\u0000text").success, false);
    assert.equal(boundedText("Title", 50, 1).safeParse("line\nbreak").success, true);
  });
});

describe("Shared validator primitives: blanks, ids, and URLs", () => {
  it("emptyToUndefined maps blank strings to undefined and preserves others", () => {
    assert.equal(emptyToUndefined(""), undefined);
    assert.equal(emptyToUndefined("   "), undefined);
    assert.equal(emptyToUndefined("\t\n"), undefined);
    assert.equal(emptyToUndefined("value"), "value");
    assert.equal(emptyToUndefined(null), null);
    assert.equal(emptyToUndefined(0), 0);
    assert.equal(emptyToUndefined(undefined), undefined);
  });

  it("idString accepts URL-safe ids and rejects separators or oversized input", () => {
    const schema = idString("Resume id");
    assert.equal(schema.safeParse("abc_123-XYZ").success, true);
    // Trims surrounding whitespace before validating.
    assert.equal(schema.safeParse("  abc  ").success, true);
    assert.equal(schema.safeParse("").success, false);
    assert.equal(schema.safeParse("   ").success, false);
    assert.equal(schema.safeParse("has space").success, false);
    assert.equal(schema.safeParse("../etc").success, false);
    // Boundary: exactly MAX_ID_LENGTH is allowed, one more is not.
    assert.equal(schema.safeParse("a".repeat(MAX_ID_LENGTH)).success, true);
    assert.equal(schema.safeParse("a".repeat(MAX_ID_LENGTH + 1)).success, false);
  });

  it("idString error messages use the provided label", () => {
    const schema = idString("Resume id");
    const missing = schema.safeParse("");
    assert.equal(missing.success, false);
    if (!missing.success) {
      assert.equal(missing.error.issues[0].message, "Resume id is required");
    }
    const bad = schema.safeParse("bad id!");
    assert.equal(bad.success, false);
    if (!bad.success) {
      assert.equal(bad.error.issues[0].message, "Resume id is invalid");
    }
  });

  it("isHttpUrl accepts absolute http(s) urls with a host", () => {
    assert.equal(isHttpUrl("https://example.com"), true);
    assert.equal(isHttpUrl("http://example.com/path?q=1"), true);
    assert.equal(isHttpUrl("https://sub.domain.co.uk/x"), true);
  });

  it("isHttpUrl rejects surrounding or embedded whitespace and newlines", () => {
    assert.equal(isHttpUrl(" https://example.com"), false);
    assert.equal(isHttpUrl("https://example.com "), false);
    assert.equal(isHttpUrl("https://example.com\n"), false);
    assert.equal(isHttpUrl("https://example.com\t/path"), false);
    assert.equal(isHttpUrl("https://example.com/a b"), false);
  });

  it("isHttpUrl rejects non-http schemes, missing hosts, and credentials", () => {
    assert.equal(isHttpUrl("ftp://example.com"), false);
    assert.equal(isHttpUrl("javascript:alert(1)"), false);
    assert.equal(isHttpUrl("file:///etc/passwd"), false);
    assert.equal(isHttpUrl("https://"), false);
    assert.equal(isHttpUrl("https://user:pass@example.com"), false);
    assert.equal(isHttpUrl("not a url"), false);
    // A control character inside the URL is rejected before parsing.
    assert.equal(isHttpUrl("https://example.com\u0000"), false);
  });

  it("isHttpUrl rejects C1 control characters in the path and host", () => {
    assert.equal(isHttpUrl("https://example.com/\u0085"), false);
    assert.equal(isHttpUrl("https://example.com/\u009f"), false);
    assert.equal(isHttpUrl("https://exam\u0085ple.com"), false);
  });

  it("MAX_ID_LENGTH is the shared id bound used by idString", () => {
    assert.equal(MAX_ID_LENGTH, 64);
  });
});
