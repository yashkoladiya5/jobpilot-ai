import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { DashboardService } from "../src/services/dashboard.service";
import { MS_PER_DAY, elapsedDays } from "../src/utils/dates";

interface JobDelegate {
  findMany: (args: unknown) => Promise<unknown[]>;
}

interface UserDelegate {
  findUnique: (args: unknown) => Promise<unknown>;
}

const jobDelegate = prisma.jobApplication as unknown as JobDelegate;
const userDelegate = prisma.user as unknown as UserDelegate;
const originalFindMany = jobDelegate.findMany;
const originalFindUnique = userDelegate.findUnique;

afterEach(() => {
  jobDelegate.findMany = originalFindMany;
  userDelegate.findUnique = originalFindUnique;
});

const mockUser = (exists = true) => {
  userDelegate.findUnique = async () =>
    exists ? { id: "user-1", email: "user@example.com" } : null;
};

const todayUtcNoon = (() => {
  const now = new Date();
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 12);
})();
const dayNoon = (daysAgo: number) => new Date(todayUtcNoon - daysAgo * MS_PER_DAY);

describe("DashboardService.getStreakGuardian", () => {
  it("reports a healthy streak when the user was active today", async () => {
    mockUser();
    jobDelegate.findMany = async () => [
      { appliedDate: dayNoon(0), updatedAt: dayNoon(0) },
      { appliedDate: dayNoon(1), updatedAt: dayNoon(1) },
      { appliedDate: dayNoon(2), updatedAt: dayNoon(2) },
    ];

    const service = new DashboardService();
    const result = await service.getStreakGuardian("user-1");

    assert.equal(result.currentStreak, 3);
    assert.equal(result.status, "healthy");
    assert.match(result.guardAction, /Streak of 3 days is safe/);
  });

  it("reports a broken streak for an inactive account", async () => {
    mockUser();
    jobDelegate.findMany = async () => [];

    const service = new DashboardService();
    const result = await service.getStreakGuardian("user-1");

    assert.equal(result.currentStreak, 0);
    assert.equal(result.lastActivityDaysAgo, null);
    assert.equal(result.status, "broken");
    assert.match(result.guardAction, /No active streak/);
  });

  it("reports the oldest recent activity in days for a stale account", async () => {
    mockUser();
    jobDelegate.findMany = async () => [
      { appliedDate: dayNoon(5), updatedAt: dayNoon(5) },
      { appliedDate: dayNoon(7), updatedAt: dayNoon(7) },
    ];

    const service = new DashboardService();
    const result = await service.getStreakGuardian("user-1");

    assert.equal(result.currentStreak, 0);
    assert.equal(result.lastActivityDaysAgo, elapsedDays(dayNoon(5)));
    assert.equal(result.status, "broken");
  });
});

describe("DashboardService.getApplicationCadenceProfile", () => {
  it("reports a single-application profile as not enough data", async () => {
    mockUser();
    jobDelegate.findMany = async () => [
      { appliedDate: new Date(2026, 0, 5) },
    ];

    const service = new DashboardService();
    const result = await service.getApplicationCadenceProfile("user-1");

    assert.equal(result.trackedApplications, 1);
    assert.equal(result.busiestDay, "Monday");
    assert.equal(result.quietestDay, "Sunday");
    assert.equal(result.weekendSharePercent, 0);
    assert.match(result.message, /Not enough applications/);
  });

  it("warns when most applications land on weekends", async () => {
    mockUser();
    jobDelegate.findMany = async () => [
      { appliedDate: new Date(2026, 0, 4) }, // Sunday
      { appliedDate: new Date(2026, 0, 4) }, // Sunday
      { appliedDate: new Date(2026, 0, 4) }, // Sunday
      { appliedDate: new Date(2026, 0, 5) }, // Monday
      { appliedDate: new Date(2026, 0, 5) }, // Monday
    ];

    const service = new DashboardService();
    const result = await service.getApplicationCadenceProfile("user-1");

    assert.equal(result.trackedApplications, 5);
    assert.equal(result.busiestDay, "Sunday");
    assert.equal(result.quietestDay, "Tuesday");
    assert.equal(result.weekendSharePercent, 60);
    assert.match(result.message, /weekends \(60%\)/);
    assert.equal(
      result.distribution.find((entry) => entry.day === "Sunday")?.sharePercent,
      60,
    );
  });

  it("names the busiest and quietest days for a weekday rhythm", async () => {
    mockUser();
    jobDelegate.findMany = async () =>
      Array.from({ length: 5 }, () => ({ appliedDate: new Date(2026, 0, 7) })); // Wednesday

    const service = new DashboardService();
    const result = await service.getApplicationCadenceProfile("user-1");

    assert.equal(result.busiestDay, "Wednesday");
    assert.equal(result.quietestDay, "Sunday");
    assert.equal(result.weekendSharePercent, 0);
    assert.match(result.message, /peaks on Wednesday; Sunday is your wasted day/);
  });
});
