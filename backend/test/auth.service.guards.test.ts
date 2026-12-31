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

const userRow = () => ({
  id: "user-1",
  email: "user@example.com",
  name: "User One",
  createdAt: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
  updatedAt: new Date(),
});

describe("AuthService.trustDevice user existence guard", () => {
  it("returns 404 instead of trusting a device for a missing user", async () => {
    let lookups = 0;
    userDelegate.findUnique = async () => {
      lookups += 1;
      return null;
    };
    const service = new AuthService();

    await assert.rejects(
      () => service.trustDevice("missing", "device-1", "Laptop"),
      (error: unknown) => {
        assert.ok(error instanceof ApiError);
        assert.equal(error.statusCode, 404);
        return true;
      },
    );
    assert.equal(lookups, 1);
  });

  it("still trusts a device when the user exists", async () => {
    userDelegate.findUnique = async () => userRow();
    const service = new AuthService();

    const result = await service.trustDevice("user-1", "device-1", "Laptop");
    assert.equal(result.userId, "user-1");
    assert.equal(result.deviceName, "Laptop");
  });
});

describe("AuthService.analyzeAuthenticationPatterns user existence guard", () => {
  it("rejects a missing account instead of fabricating an analysis", async () => {
    userDelegate.findUnique = async () => null;
    const service = new AuthService();

    await assert.rejects(
      () => service.analyzeAuthenticationPatterns("missing"),
      (error: unknown) => {
        assert.ok(error instanceof ApiError);
        assert.equal(error.statusCode, 404);
        return true;
      },
    );
  });

  it("returns low, medium, and high risk findings deterministically", async () => {
    userDelegate.findUnique = async () => userRow();
    const service = new AuthService();
    const originalRandom = Math.random;
    try {
      Math.random = () => 0.1;
      const low = await service.analyzeAuthenticationPatterns("user-1");
      assert.equal(low.riskLevel, "Low");
      assert.equal(low.findings.length, 1);
      assert.match(low.findings[0], /consistent and secure/);

      Math.random = () => 0.75;
      const medium = await service.analyzeAuthenticationPatterns("user-1");
      assert.equal(medium.riskLevel, "Medium");
      assert.ok(medium.findings.some((finding) => /2:00 AM/.test(finding)));

      Math.random = () => 0.95;
      const high = await service.analyzeAuthenticationPatterns("user-1");
      assert.equal(high.riskLevel, "High");
      assert.ok(high.findings.some((finding) => /unrecognized IP/.test(finding)));
      assert.ok(high.totalRecentLogins >= 10 && high.totalRecentLogins <= 60);
    } finally {
      Math.random = originalRandom;
    }
  });
});
