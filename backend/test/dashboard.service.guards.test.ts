import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { DashboardService } from "../src/services/dashboard.service";
import { ApiError } from "../src/utils/ApiError";

interface CountDelegate {
  count: (args: unknown) => Promise<number>;
}

const countDelegate = prisma.jobApplication as unknown as CountDelegate;
const originalCount = countDelegate.count;

afterEach(() => {
  countDelegate.count = originalCount;
});

const expectBadRequest = async (run: () => Promise<unknown>): Promise<void> => {
  await assert.rejects(run, (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.statusCode, 400);
    return true;
  });
};

describe("DashboardService notification guards", () => {
  it("snoozeNotifications accepts whole days within one year", async () => {
    const service = new DashboardService();
    const result = await service.snoozeNotifications("user-1", 7);

    assert.equal(result.userId, "user-1");
    assert.equal(result.snoozed, true);
    assert.equal(result.snoozeDays, 7);
    assert.ok(result.resumeNotificationsAt);
  });

  it("snoozeNotifications rejects non-whole and out-of-range days", async () => {
    const service = new DashboardService();
    for (const bad of [0, -1, 366, 2.5, Number.NaN]) {
      await expectBadRequest(() =>
        service.snoozeNotifications("user-1", bad),
      );
    }
  });

  it("dismissAlert and pinAlert require a non-blank alert id", async () => {
    const service = new DashboardService();
    await expectBadRequest(() => service.dismissAlert("user-1", ""));
    await expectBadRequest(() => service.pinAlert("user-1", ""));

    const dismissed = await service.dismissAlert("user-1", "alert-1");
    assert.equal(dismissed.alertId, "alert-1");
    const pinned = await service.pinAlert("user-1", "alert-2");
    assert.equal(pinned.isPinned, true);
  });

  it("rejects whitespace-only alert ids and accepts the one-year snooze boundary", async () => {
    const service = new DashboardService();
    await expectBadRequest(() => service.dismissAlert("user-1", "   "));
    await expectBadRequest(() => service.pinAlert("user-1", "\t\n"));

    const snoozed = await service.snoozeNotifications("user-1", 365);
    assert.equal(snoozed.snoozed, true);
    assert.equal(snoozed.snoozeDays, 365);
  });
});

describe("DashboardService.trackWeeklyGoalProgress", () => {
  it("computes pace from the applications counted this week", async () => {
    countDelegate.count = async (args: unknown) => {
      const where = (args as { where: { appliedDate?: unknown } }).where;
      // The first count is scoped to the current week, the second is global.
      return where.appliedDate ? 3 : 10;
    };

    const service = new DashboardService();
    const result = await service.trackWeeklyGoalProgress("user-1", 10);

    assert.equal(result.userId, "user-1");
    assert.equal(result.targetApplications, 10);
    assert.equal(result.applicationsThisWeek, 3);
    assert.equal(result.totalApplications, 10);
    assert.equal(result.progressPercent, 30);
    assert.ok(result.pace === "ahead" || result.pace === "on-track" || result.pace === "behind");
  });

  it("rejects targets outside the 1..1000 contract", async () => {
    countDelegate.count = async () => 0;

    const service = new DashboardService();
    for (const bad of [0, -5, 1001, Number.POSITIVE_INFINITY, Number.NaN]) {
      await expectBadRequest(() =>
        service.trackWeeklyGoalProgress("user-1", bad),
      );
    }
  });
});