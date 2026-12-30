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

const delegate = prisma.jobApplication as unknown as JobDelegate;
const userDelegate = prisma.user as unknown as UserDelegate;
const originalFindMany = delegate.findMany;
const originalUserFindUnique = userDelegate.findUnique;

afterEach(() => {
  delegate.findMany = originalFindMany;
  userDelegate.findUnique = originalUserFindUnique;
});

const monthKeyUtc = (year: number, monthIndex: number) =>
  `${year}-${String(monthIndex + 1).padStart(2, "0")}`;

describe("AnalyticsService.getPipelineMixShift", () => {
  it("compares the current and previous UTC calendar months", async () => {
    userDelegate.findUnique = async () => ({ id: "user-1" });
    const now = new Date();
    const year = now.getUTCFullYear();
    const month = now.getUTCMonth();
    const prevYear = month === 0 ? year - 1 : year;
    const prevMonth = month === 0 ? 11 : month - 1;

    let args: { where?: { appliedDate?: { gte?: Date } } } | undefined;
    delegate.findMany = async (a) => {
      args = a as typeof args;
      return [
        { status: "APPLIED", appliedDate: new Date(Date.UTC(prevYear, prevMonth, 2)) },
        { status: "OFFER", appliedDate: new Date(Date.UTC(prevYear, prevMonth, 3)) },
        { status: "INTERVIEW", appliedDate: new Date(Date.UTC(year, month, 2)) },
      ];
    };

    const service = new AnalyticsService();
    const result = await service.getPipelineMixShift("user-1");

    assert.equal(result.months.previous, monthKeyUtc(prevYear, prevMonth));
    assert.equal(result.months.current, monthKeyUtc(year, month));
    assert.deepEqual(result.previousMix, { APPLIED: 1, OFFER: 1 });
    assert.deepEqual(result.currentMix, { INTERVIEW: 1 });
    assert.equal(result.shifts[0].status, "INTERVIEW");
    assert.equal(result.shifts[0].deltaPercent, 100);
    assert.match(result.message, /INTERVIEW moved \+100 points/);

    // The query bound is the exact UTC start of the previous month.
    assert.equal(
      args?.where?.appliedDate?.gte?.getTime(),
      Date.UTC(prevYear, prevMonth, 1),
    );
  });

  it("explains an empty current month without reporting a shift", async () => {
    userDelegate.findUnique = async () => ({ id: "user-1" });
    delegate.findMany = async () => [];

    const service = new AnalyticsService();
    const result = await service.getPipelineMixShift("user-1");

    assert.deepEqual(result.shifts, []);
    assert.equal(result.currentMix && Object.keys(result.currentMix).length, 0);
    assert.match(result.message, /No applications logged this month/);
  });
});
