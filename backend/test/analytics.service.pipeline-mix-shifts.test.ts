import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { AnalyticsService } from "../src/services/analytics.service";

interface JobDelegate {
  findMany: (args: unknown) => Promise<unknown[]>;
}

interface UserDelegate {
  findUnique: (args: unknown) => Promise<unknown>;
}

const jobDelegate = prisma.jobApplication as unknown as JobDelegate;
const userDelegate = prisma.user as unknown as UserDelegate;
const originalFindMany = jobDelegate.findMany;
const originalUserFindUnique = userDelegate.findUnique;

afterEach(() => {
  jobDelegate.findMany = originalFindMany;
  userDelegate.findUnique = originalUserFindUnique;
});

describe("AnalyticsService.getPipelineMixShift multi-status shifts", () => {
  it("sorts by absolute delta, formats negative deltas without a plus sign and ignores null dates", async () => {
    userDelegate.findUnique = async () => ({ id: "user-1" });
    const now = new Date();
    const year = now.getUTCFullYear();
    const month = now.getUTCMonth();

    jobDelegate.findMany = async () => [
      // Previous month: APPLIED 50%, INTERVIEW 50%.
      { status: "APPLIED", appliedDate: new Date(Date.UTC(year, month - 1, 2)) },
      { status: "APPLIED", appliedDate: new Date(Date.UTC(year, month - 1, 3)) },
      { status: "INTERVIEW", appliedDate: new Date(Date.UTC(year, month - 1, 4)) },
      { status: "INTERVIEW", appliedDate: new Date(Date.UTC(year, month - 1, 5)) },
      // Current month: APPLIED 75%, OFFER 25%.
      { status: "APPLIED", appliedDate: new Date(Date.UTC(year, month, 2)) },
      { status: "APPLIED", appliedDate: new Date(Date.UTC(year, month, 3)) },
      { status: "APPLIED", appliedDate: new Date(Date.UTC(year, month, 4)) },
      { status: "OFFER", appliedDate: new Date(Date.UTC(year, month, 5)) },
      // Rows without a date must not join any bucket.
      { status: "REJECTED", appliedDate: null },
    ];

    const result = await new AnalyticsService().getPipelineMixShift("user-1");

    assert.deepEqual(
      result.shifts.map((entry) => [
        entry.status,
        entry.previousSharePercent,
        entry.currentSharePercent,
        entry.deltaPercent,
      ]),
      [
        ["INTERVIEW", 50, 0, -50],
        ["APPLIED", 50, 75, 25],
        ["OFFER", 0, 25, 25],
      ],
    );
    assert.match(result.message, /INTERVIEW moved -50 points month over month/);
  });
});
