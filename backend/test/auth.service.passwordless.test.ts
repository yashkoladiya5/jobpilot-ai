import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { AuthService } from "../src/services/auth.service";
import { ApiError } from "../src/utils/ApiError";

interface UserDelegate {
  findUnique: (args: unknown) => Promise<unknown>;
}

const userDelegate = prisma.user as unknown as UserDelegate;
const originalFindUnique = userDelegate.findUnique;

afterEach(() => {
  userDelegate.findUnique = originalFindUnique;
});

const expectApiError = async (run: () => Promise<unknown>, statusCode: number) => {
  await assert.rejects(run, (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.statusCode, statusCode);
    return true;
  });
};

describe("AuthService.initiatePasswordlessLogin input validation", () => {
  it("rejects malformed and non-string emails before touching the database", async () => {
    let lookups = 0;
    userDelegate.findUnique = async () => {
      lookups += 1;
      return null;
    };
    const service = new AuthService();

    for (const bad of ["", "   ", "not-an-email", "user@", "bad\u0000@example.com", 42, null]) {
      await expectApiError(
        () => service.initiatePasswordlessLogin(bad as unknown as string),
        400,
      );
    }
    assert.equal(lookups, 0);
  });

  it("normalizes the email before lookup and returns a generic response for unknown accounts", async () => {
    let lookedUpEmail: string | undefined;
    userDelegate.findUnique = async (args) => {
      lookedUpEmail = (args as { where: { email: string } }).where.email;
      return null;
    };
    const service = new AuthService();

    const result = await service.initiatePasswordlessLogin("  Missing@Example.COM ");
    assert.equal(lookedUpEmail, "missing@example.com");
    assert.match(result.message, /If an account with this email exists/);
    assert.equal(result.expiresIn, "15 minutes");
    assert.equal("mockLinkForTesting" in result, false);
  });

  it("issues a random magic link for an existing account", async () => {
    userDelegate.findUnique = async () => ({
      id: "user-1",
      email: "user+tag@example.com",
    });
    const service = new AuthService();

    const first = await service.initiatePasswordlessLogin(" USER+TAG@example.com ");
    const second = await service.initiatePasswordlessLogin("user+tag@example.com");

    assert.ok("mockLinkForTesting" in first);
    const link = (first as { mockLinkForTesting: string }).mockLinkForTesting;
    assert.match(link, /^https:\/\/jobpilot\.ai\/auth\/verify-magic-link\?token=[0-9a-f]{64}&email=/);
    assert.equal(link.includes(encodeURIComponent("user+tag@example.com")), true);
    assert.notEqual(
      (first as { mockLinkForTesting: string }).mockLinkForTesting,
      (second as { mockLinkForTesting: string }).mockLinkForTesting,
    );
  });
});
