import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { AuthService } from "../src/services/auth.service";
import { ApiError } from "../src/utils/ApiError";
import { MS_PER_DAY } from "../src/utils/dates";

interface UserDelegate {
  findUnique: (args: unknown) => Promise<unknown>;
}

const userDelegate = prisma.user as unknown as UserDelegate;
const originalFindUnique = userDelegate.findUnique;

afterEach(() => {
  userDelegate.findUnique = originalFindUnique;
});

const mockUser = (overrides: Record<string, unknown> = {}) => {
  userDelegate.findUnique = async () => ({
    id: "user-1",
    email: "user@example.com",
    name: "User One",
    createdAt: new Date("2026-01-01T00:00:00Z"),
    updatedAt: new Date(),
    ...overrides,
  });
};

describe("AuthService.getProfileCompleteness", () => {
  it("scores name and email and lists the mocked missing fields", async () => {
    mockUser();

    const service = new AuthService();
    const result = await service.getProfileCompleteness("user-1");

    // Name + Email present; Bio and Location are mocked as absent.
    assert.equal(result.completenessScore, 50);
    assert.deepEqual(result.missingFields, ["Bio", "Location"]);
    assert.match(result.message, /Complete your profile/);
  });

  it("scores lower when the name is blank", async () => {
    mockUser({ name: "   " });

    const service = new AuthService();
    const result = await service.getProfileCompleteness("user-1");

    assert.equal(result.completenessScore, 25);
    assert.deepEqual(result.missingFields, ["Name", "Bio", "Location"]);
  });

  it("returns 404 when the user does not exist", async () => {
    userDelegate.findUnique = async () => null;

    const service = new AuthService();
    await assert.rejects(
      () => service.getProfileCompleteness("missing"),
      (error: unknown) => {
        assert.ok(error instanceof ApiError);
        assert.equal(error.statusCode, 404);
        return true;
      },
    );
  });
});

describe("AuthService.getUserSecurityScore", () => {
  it("rewards a recent password and recommends 2FA", async () => {
    mockUser({ updatedAt: new Date(Date.now() - 10 * MS_PER_DAY) });

    const service = new AuthService();
    const result = await service.getUserSecurityScore("user-1");

    // Base 50 + 20 recent password; 2FA is mocked as absent.
    assert.equal(result.securityScore, 70);
    assert.equal(result.rating, "Fair");
    assert.equal(result.recommendations.length, 1);
    assert.match(result.recommendations[0], /Two-Factor/i);
  });

  it("recommends both fixes for a stale password", async () => {
    mockUser({ updatedAt: new Date(Date.now() - 200 * MS_PER_DAY) });

    const service = new AuthService();
    const result = await service.getUserSecurityScore("user-1");

    assert.equal(result.securityScore, 50);
    assert.equal(result.rating, "Needs Improvement");
    assert.equal(result.recommendations.length, 2);
  });
});

describe("AuthService.verifyEmailDomain", () => {
  it("flags disposable domains as invalid", async () => {
    const service = new AuthService();
    const result = await service.verifyEmailDomain("user@TempMail.com");

    assert.equal(result.isDisposable, true);
    assert.equal(result.isValid, false);
    assert.equal(result.domain, "tempmail.com");
    assert.match(result.message, /Disposable/i);
  });

  it("verifies a regular domain", async () => {
    const service = new AuthService();
    const result = await service.verifyEmailDomain("user@google.com");

    assert.equal(result.isDisposable, false);
    assert.equal(result.isValid, true);
    assert.equal(result.domain, "google.com");
  });

  it("rejects malformed addresses and an empty domain", async () => {
    const service = new AuthService();
    for (const bad of ["not-an-email", "user@", "", "@example.com"]) {
      await assert.rejects(
        () => service.verifyEmailDomain(bad),
        (error: unknown) => {
          assert.ok(error instanceof ApiError);
          assert.equal(error.statusCode, 400);
          return true;
        },
        `"${bad}" should be rejected`,
      );
    }
  });
});