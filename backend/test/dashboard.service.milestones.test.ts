import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { DashboardService } from "../src/services/dashboard.service";

interface JobDelegate {
  count: (args: unknown) => Promise<number>;
}

const delegate = prisma.jobApplication as unknown as JobDelegate;
const originalCount = delegate.count;

afterEach(() => {
  delegate.count = originalCount;
});

const mockCounts = (totals: { total: number; interview: number; offer: number }) => {
  delegate.count = async (a) => {
    const status = (a as { where: { status?: string } }).where.status;
    if (status === "INTERVIEW") return totals.interview;
    if (status === "OFFER") return totals.offer;
    return totals.total;
  };
};

describe("DashboardService.getCareerMilestones", () => {
  it("marks every milestone achieved for an experienced seeker", async () => {
    mockCounts({ total: 55, interview: 6, offer: 2 });

    const service = new DashboardService();
    const result = await service.getCareerMilestones("user-1");

    assert.equal(result.totalMilestones, 5);
    assert.equal(result.achievedCount, 5);
    assert.equal(result.progress, 100);
    assert.ok(result.milestones.every((milestone) => milestone.achieved));
  });

  it("marks nothing achieved for a brand-new account", async () => {
    mockCounts({ total: 5, interview: 0, offer: 0 });

    const service = new DashboardService();
    const result = await service.getCareerMilestones("user-1");

    assert.equal(result.achievedCount, 0);
    assert.equal(result.progress, 0);
    assert.ok(result.milestones.every((milestone) => !milestone.achieved));
  });

  it("achieves milestones exactly at their thresholds", async () => {
    // 10 applications, 1 interview, 1 offer: the three first-step milestones
    // flip on, the 50-application and 5-interview ones do not.
    mockCounts({ total: 10, interview: 1, offer: 1 });

    const service = new DashboardService();
    const result = await service.getCareerMilestones("user-1");

    const byId = new Map(result.milestones.map((m) => [m.id, m.achieved]));
    assert.equal(byId.get("m_apps_10"), true);
    assert.equal(byId.get("m_apps_50"), false);
    assert.equal(byId.get("m_int_1"), true);
    assert.equal(byId.get("m_int_5"), false);
    assert.equal(byId.get("m_off_1"), true);
    assert.equal(result.achievedCount, 3);
    assert.equal(result.progress, 60);
  });
});