import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { ApiError } from "../src/utils/ApiError";
import {
  displayNameFor,
  maskEmail,
  requireUser,
  userCacheKey,
} from "../src/utils/user";

interface UserDelegate {
  findUnique: (args: unknown) => Promise<unknown>;
}

const userDelegate = prisma.user as unknown as UserDelegate;
const originalFindUnique = userDelegate.findUnique;

afterEach(() => {
  userDelegate.findUnique = originalFindUnique;
});

describe("User utility helpers", () => {
  it("maskEmail normalizes case and keeps the domain", () => {
    assert.equal(maskEmail("  Ada@Example.COM "), "ad***@example.com");
    assert.equal(maskEmail("a@example.com"), "***@example.com");
    assert.equal(maskEmail("not-an-email"), "***");
    assert.equal(maskEmail(""), "");
    assert.equal(maskEmail(null), "");
  });

  it("displayNameFor collapses whitespace and strips C1 controls", () => {
    assert.equal(
      displayNameFor("  Ada \t\u009b  Lovelace ", "ada@example.com"),
      "Ada Lovelace",
    );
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

describe("User utility runtime hardening", () => {
  it("handles missing or non-string names and emails without throwing", () => {
    assert.equal(displayNameFor(null, null), "JobPilot user");
    assert.equal(displayNameFor(undefined, undefined), "JobPilot user");
    assert.equal(displayNameFor(42 as unknown as string, "x@example.com"), "x");
    assert.equal(displayNameFor(null, "\u0000Ada@example.com"), "Ada");
    assert.equal(displayNameFor(null, "not-an-email"), "not-an-email");
    assert.equal(maskEmail(42 as unknown as string), "");
    assert.equal(userCacheKey(42 as unknown as string), null);
  });
});

describe("requireUser helper", () => {
  it("trims the id before querying and returns the loaded user", async () => {
    let lookedUpId: string | undefined;
    userDelegate.findUnique = async (args) => {
      lookedUpId = (args as { where: { id: string } }).where.id;
      return { id: "user-1", email: "user@example.com" };
    };

    const user = await requireUser("  user-1  ");
    assert.equal(lookedUpId, "user-1");
    assert.equal(user.id, "user-1");
  });

  it("rejects blank and non-string ids before touching the database", async () => {
    let calls = 0;
    userDelegate.findUnique = async () => {
      calls += 1;
      return null;
    };

    for (const value of ["", "   ", null, 42]) {
      await assert.rejects(
        () => requireUser(value as unknown as string),
        (error: unknown) => {
          assert.ok(error instanceof ApiError);
          assert.equal(error.statusCode, 400);
          return true;
        },
      );
    }
    assert.equal(calls, 0);
  });

  it("returns a 404 when the trimmed id does not resolve", async () => {
    userDelegate.findUnique = async () => null;
    await assert.rejects(
      () => requireUser("missing"),
      (error: unknown) => {
        assert.ok(error instanceof ApiError);
        assert.equal(error.statusCode, 404);
        return true;
      },
    );
  });
});
