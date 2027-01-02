import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { DashboardService } from "../src/services/dashboard.service";

interface JobDelegate {
  findMany: (args: unknown) => Promise<unknown[]>;
}

const delegate = prisma.jobApplication as unknown as JobDelegate;
const originalFindMany = delegate.findMany;

afterEach(() => {
  delegate.findMany = originalFindMany;
});

const captureTake = async (limit: number): Promise<unknown> => {
  let take: unknown;
  delegate.findMany = async (args) => {
    take = (args as { take: unknown }).take;
    return [];
  };
  await new DashboardService().getRecentActivityLogs("user-1", limit);
  return take;
};

describe("DashboardService.getRecentActivityLogs limit bounds", () => {
  it("clamps oversized limits to the maximum of 100", async () => {
    assert.equal(await captureTake(5000), 100);
    assert.equal(await captureTake(101), 100);
    assert.equal(await captureTake(100), 100);
  });

  it("clamps zero and negative limits to one", async () => {
    assert.equal(await captureTake(0), 1);
    assert.equal(await captureTake(-10), 1);
  });

  it("floors fractional limits and handles non-finite input", async () => {
    assert.equal(await captureTake(12.9), 12);
    assert.equal(await captureTake(Number.NaN), 10);
    assert.equal(await captureTake(Number.POSITIVE_INFINITY), 10);
  });
});
