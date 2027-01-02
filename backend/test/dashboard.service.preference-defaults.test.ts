import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { DashboardService } from "../src/services/dashboard.service";

describe("DashboardService preference update responses", () => {
  const service = new DashboardService();

  it("echoes the user id and a valid ISO timestamp", async () => {
    const result = await service.updateNotificationPreferences("user-42", {
      pushDailyGoals: false,
    });
    assert.equal(result.userId, "user-42");
    assert.equal(result.preferencesUpdated.pushDailyGoals, false);
    assert.equal(result.preferencesUpdated.emailWeeklyReport, true);
    assert.equal(Number.isNaN(Date.parse(result.updatedAt)), false);
  });

  it("defaults unspecified widget flags to true", async () => {
    const result = await service.updateWidgetPreferences("user-7", {
      showConsistency: false,
    });
    assert.equal(result.userId, "user-7");
    assert.deepEqual(result.widgetPreferences, {
      showBurnout: true,
      showGamification: true,
      showConsistency: false,
    });
    assert.equal(Number.isNaN(Date.parse(result.updatedAt)), false);
  });

  it("supports independently toggling each flag", async () => {
    const a = await service.updateNotificationPreferences("u1", {
      emailWeeklyReport: true,
      pushDailyGoals: false,
    });
    const b = await service.updateNotificationPreferences("u1", {
      emailWeeklyReport: false,
      pushDailyGoals: true,
    });
    assert.deepEqual(a.preferencesUpdated, {
      emailWeeklyReport: true,
      pushDailyGoals: false,
    });
    assert.deepEqual(b.preferencesUpdated, {
      emailWeeklyReport: false,
      pushDailyGoals: true,
    });
  });
});
