import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { displayNameFor, maskEmail, userCacheKey } from "../src/utils/user";

describe("User utility helpers", () => {
  it("maskEmail normalizes case and keeps the domain", () => {
    assert.equal(maskEmail("  Ada@Example.COM "), "ad***@example.com");
    assert.equal(maskEmail("a@example.com"), "a***@example.com");
    assert.equal(maskEmail("not-an-email"), "***");
    assert.equal(maskEmail(""), "");
    assert.equal(maskEmail(null), "");
  });

  it("maskEmail never splits surrogate pairs", () => {
    const masked = maskEmail("😀😀@example.com");
    assert.equal(masked, "😀😀***@example.com");
    assert.equal(Array.from(masked).every((ch) => ch.length <= 2), true);
  });

  it("displayNameFor sanitizes control characters and falls back to email", () => {
    assert.equal(displayNameFor("  Ada\u0000 Lovelace  ", "ada@example.com"), "Ada Lovelace");
    assert.equal(displayNameFor("   ", "grace@example.com"), "grace");
    assert.equal(displayNameFor(null, "@"), "JobPilot user");
  });

  it("displayNameFor truncates by code point without splitting surrogate pairs", () => {
    const display = displayNameFor("😀".repeat(90), "ada@example.com");
    assert.equal(Array.from(display).length, 80);
    assert.equal(display, "😀".repeat(80));
  });

  it("userCacheKey trims ids and ignores blanks", () => {
    assert.equal(userCacheKey("  user-1  "), "user:user-1");
    assert.equal(userCacheKey("   "), null);
    assert.equal(userCacheKey(null), null);
  });
});
