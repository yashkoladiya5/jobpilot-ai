import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { DashboardService } from "../src/services/dashboard.service";
import { ApiError } from "../src/utils/ApiError";

const expectBadRequest = async (run: () => Promise<unknown>) => {
  await assert.rejects(run, (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.statusCode, 400);
    return true;
  });
};

describe("DashboardService preference flag validation", () => {
  const service = new DashboardService();

  it("rejects every non-boolean notification flag", async () => {
    for (const value of [1, 0, "true", "false", null, [], {}]) {
      await expectBadRequest(() =>
        service.updateNotificationPreferences("user-1", {
          emailWeeklyReport: value as never,
        }),
      );
      await expectBadRequest(() =>
        service.updateNotificationPreferences("user-1", {
          pushDailyGoals: value as never,
        }),
      );
    }
  });

  it("rejects every non-boolean widget flag", async () => {
    for (const value of [1, "yes", null, [], {}]) {
      await expectBadRequest(() =>
        service.updateWidgetPreferences("user-1", {
          showBurnout: value as never,
        }),
      );
    }
  });

  it("accepts explicit false flags without defaulting them back to true", async () => {
    const notifications = await service.updateNotificationPreferences("user-1", {
      emailWeeklyReport: false,
      pushDailyGoals: false,
    });
    assert.deepEqual(notifications.preferencesUpdated, {
      emailWeeklyReport: false,
      pushDailyGoals: false,
    });

    const widgets = await service.updateWidgetPreferences("user-1", {
      showBurnout: false,
      showGamification: false,
      showConsistency: false,
    });
    assert.deepEqual(widgets.widgetPreferences, {
      showBurnout: false,
      showGamification: false,
      showConsistency: false,
    });
  });
});
