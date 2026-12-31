import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { AuthService } from "../src/services/auth.service";
import { MS_PER_DAY } from "../src/utils/dates";

interface UserDelegate {
  findUnique: (args: unknown) => Promise<unknown>;
}

const userDelegate = prisma.user as unknown as UserDelegate;
const originalFindUnique = userDelegate.findUnique;

afterEach(() => {
  userDelegate.findUnique = originalFindUnique;
});

const mockUserAge = (ageMs: number) => {
  userDelegate.findUnique = async () => ({
    id: "user-1",
    email: "user@example.com",
    name: "User One",
    createdAt: new Date(Date.now() - ageMs),
    updatedAt: new Date(),
  });
};

describe("AuthService.getLoginStreak", () => {
  it("reports an active streak when the last login lands today", async () => {
    mockUserAge(30 * MS_PER_DAY);
    const service = new AuthService();
    const originalRandom = Math.random;
    try {
      Math.random = () => 0.9;
      const result = await service.getLoginStreak("user-1");
      assert.equal(result.isStreakActive, true);
      assert.match(result.message, /day streak/);
      assert.ok(result.currentStreak >= 1 && result.currentStreak <= 7);
      assert.ok(result.longestStreak >= result.currentStreak);
      assert.ok(result.longestStreak <= 14);
    } finally {
      Math.random = originalRandom;
    }
  });

  it("reports an inactive streak for a brand-new account whose login was yesterday", async () => {
    mockUserAge(0);
    const service = new AuthService();
    const originalRandom = Math.random;
    try {
      Math.random = () => 0.1;
      const result = await service.getLoginStreak("user-1");
      assert.equal(result.currentStreak, 1);
      assert.equal(result.longestStreak, 1);
      assert.equal(result.isStreakActive, false);
      assert.match(result.message, /Login today to keep your streak alive/);
    } finally {
      Math.random = originalRandom;
    }
  });
});
