import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { DashboardService } from "../src/services/dashboard.service";

interface JobDelegate {
  findMany: (args: unknown) => Promise<unknown[]>;
  count: (args: unknown) => Promise<number>;
}

const delegate = prisma.jobApplication as unknown as JobDelegate;
const originalFindMany = delegate.findMany;
const originalCount = delegate.count;

afterEach(() => {
  delegate.findMany = originalFindMany;
  delegate.count = originalCount;
});

describe("DashboardService.getDashboardAlerts", () => {
  it("raises urgent interview alerts and an offer action alert", async () => {
    delegate.findMany = async () => [
      { companyName: "Acme", role: "Engineer" },
      { companyName: "Beta", role: "Designer" },
    ];
    delegate.count = async () => 2;

    const service = new DashboardService();
    const alerts = await service.getDashboardAlerts("user-1");

    assert.equal(alerts.length, 3);
    const urgent = alerts.filter((alert) => alert.type === "URGENT");
    assert.equal(urgent.length, 2);
    assert.equal(urgent[0].title, "Upcoming Interview: Acme");
    assert.match(urgent[0].message, /Engineer/);

    const action = alerts.find((alert) => alert.type === "ACTION_REQUIRED");
    assert.ok(action);
    assert.equal(action.title, "Offers Awaiting Decision");
    assert.match(action.message, /2 offer\(s\) pending/);
  });

  it("returns no alerts for a quiet pipeline", async () => {
    delegate.findMany = async () => [];
    delegate.count = async () => 0;

    const service = new DashboardService();
    const alerts = await service.getDashboardAlerts("user-1");

    assert.deepEqual(alerts, []);
  });

  it("raises only the interview alert when there are no offers", async () => {
    delegate.findMany = async () => [{ companyName: "Acme", role: "Engineer" }];
    delegate.count = async () => 0;

    const service = new DashboardService();
    const alerts = await service.getDashboardAlerts("user-1");

    assert.equal(alerts.length, 1);
    assert.equal(alerts[0].type, "URGENT");
  });

  it("raises only the offer alert when there are no interviews", async () => {
    delegate.findMany = async () => [];
    delegate.count = async () => 1;

    const service = new DashboardService();
    const alerts = await service.getDashboardAlerts("user-1");

    assert.equal(alerts.length, 1);
    assert.equal(alerts[0].type, "ACTION_REQUIRED");
    assert.match(alerts[0].message, /1 offer\(s\) pending/);
  });
});