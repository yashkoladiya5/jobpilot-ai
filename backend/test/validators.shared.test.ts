import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { CONTROL_CHARS, ID_PATTERN, hasControlChars } from "../src/validators/shared";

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
