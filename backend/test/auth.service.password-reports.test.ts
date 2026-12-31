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

const mockUser = (overrides: Record<string, unknown> = {}) => {
  userDelegate.findUnique = async () => ({
    id: "user-1",
    email: "user@example.com",
    name: "User One",
    createdAt: new Date(Date.now() - 200 * MS_PER_DAY),
    updatedAt: new Date(Date.now() - 10 * MS_PER_DAY),
    ...overrides,
  });
};

describe("AuthService.analyzePasswordAge", () => {
  it("recommends a change for stale passwords and keeps recent ones healthy", async () => {
    const service = new AuthService();
    mockUser({ createdAt: new Date(Date.now() - 200 * MS_PER_DAY) });
    const stale = await service.analyzePasswordAge("user-1");
    assert.equal(stale.needsChange, true);
    assert.ok(stale.passwordAgeDays >= 199);
    assert.match(stale.recommendation, /recommend changing it every 90 days/);

    mockUser({ createdAt: new Date(Date.now() - 10 * MS_PER_DAY) });
    const fresh = await service.analyzePasswordAge("user-1");
    assert.equal(fresh.needsChange, false);
    assert.match(fresh.recommendation, /still within the recommended 90-day lifespan/);
  });
});

describe("AuthService.checkPasswordResetFlag", () => {
  it("flags odd-length ids and clears even-length ids", async () => {
    const service = new AuthService();

    mockUser({ id: "user-12" });
    const flagged = await service.checkPasswordResetFlag("user-12");
    assert.equal(flagged.requiresReset, true);
    assert.match(flagged.message, /mandatory password reset/);

    mockUser({ id: "user-1" });
    const clear = await service.checkPasswordResetFlag("user-1");
    assert.equal(clear.requiresReset, false);
    assert.match(clear.message, /not flagged/);
  });
});

describe("AuthService.getPasswordExpiryReminder healthy windows", () => {
  it("uses the 90-day default for a recent password", async () => {
    mockUser({ updatedAt: new Date(Date.now() - 5 * MS_PER_DAY) });
    const service = new AuthService();

    const reminder = await service.getPasswordExpiryReminder("user-1");
    assert.equal(reminder.rotationDays, 90);
    assert.equal(reminder.expired, false);
    assert.equal(reminder.dueSoon, false);
    assert.match(reminder.message, /Password is healthy/);
  });
});

describe("AuthService.getAccountSecurityChecklist", () => {
  it("scores a fresh password as fully complete", async () => {
    mockUser({ updatedAt: new Date(Date.now() - 5 * MS_PER_DAY) });
    const service = new AuthService();

    const checklist = await service.getAccountSecurityChecklist("user-1");
    assert.equal(checklist.checklistScore, 100);
    assert.equal(checklist.items.length, 3);
    assert.match(checklist.message, /All security recommendations are satisfied/);
  });

  it("reports pending recommendations for a stale password", async () => {
    mockUser({ updatedAt: new Date(Date.now() - 120 * MS_PER_DAY) });
    const service = new AuthService();

    const checklist = await service.getAccountSecurityChecklist("user-1");
    assert.equal(checklist.checklistScore, 67);
    assert.match(checklist.message, /1 security recommendation\(s\) pending/);
  });
});

describe("AuthService.getBackupCodeUsageReport", () => {
  it("derives stable usage counts and risk levels from id and age", async () => {
    const service = new AuthService();

    mockUser({ createdAt: new Date(Date.now() - 2 * MS_PER_DAY) });
    const fresh = await service.getBackupCodeUsageReport("user-1");
    assert.equal(fresh.totalCodes, 10);
    assert.equal(fresh.usedCodes + fresh.remainingCodes, 10);
    assert.deepEqual(fresh.usedOnDaysAgo, [...fresh.usedOnDaysAgo].sort((a, b) => a - b));
    assert.ok(["low", "medium", "high"].includes(fresh.riskLevel));

    mockUser({ createdAt: new Date(Date.now() - 30 * MS_PER_DAY) });
    const aged = await service.getBackupCodeUsageReport("user-1");
    assert.equal(aged.usedCodes + aged.remainingCodes, 10);
    assert.match(aged.message, /backup code/);
  });

  it("reports a high risk when two or fewer codes remain", async () => {
    const service = new AuthService();
    mockUser({ createdAt: new Date(Date.now() - 100 * MS_PER_DAY) });
    const userId = "user-8";
    const seed = [...userId].reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
    const used = seed % 10;
    const result = await service.getBackupCodeUsageReport(userId);
    assert.equal(result.usedCodes, used);
    assert.equal(result.remainingCodes, 10 - used);
    if (result.remainingCodes <= 2) {
      assert.equal(result.riskLevel, "high");
      assert.match(result.message, /Only \d+ backup code/);
    } else {
      assert.notEqual(result.riskLevel, "high");
    }
  });
});
