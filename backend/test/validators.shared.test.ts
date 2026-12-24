import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { CONTROL_CHARS, ID_PATTERN, boundedText, hasControlChars } from "../src/validators/shared";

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
