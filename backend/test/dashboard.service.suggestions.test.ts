import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { DashboardService } from "../src/services/dashboard.service";

interface JobDelegate {
  findMany: (args: unknown) => Promise<unknown[]>;
  groupBy: (args: unknown) => Promise<unknown[]>;
}

const delegate = prisma.jobApplication as unknown as JobDelegate;
const originalFindMany = delegate.findMany;
const originalGroupBy = delegate.groupBy;

afterEach(() => {
  delegate.findMany = originalFindMany;
  delegate.groupBy = originalGroupBy;
});

describe("DashboardService.getApplicationSuggestions", () => {
  it("falls back to the default role when the user has no applications", async () => {
    let args: Record<string, unknown> | undefined;
    delegate.findMany = async (a) => {
      args = a as Record<string, unknown>;
      return [];
    };

    const service = new DashboardService();
    const result = await service.getApplicationSuggestions("user-1");

    assert.deepEqual(args?.orderBy, { createdAt: "desc" });
    assert.equal(args?.take, 5);
    assert.equal(result.suggestionsCount, 2);
    assert.equal(result.suggestions[0].title, "Senior Software Engineer");
    assert.equal(result.suggestions[1].title, "Software Engineer");
    assert.match(result.message, /targeted application suggestions/);
  });

  it("bases suggestions on the most recent application role", async () => {
    delegate.findMany = async () => [
      { role: "Product Designer" },
      { role: "Software Engineer" },
    ];

    const service = new DashboardService();
    const result = await service.getApplicationSuggestions("user-1");

    assert.equal(result.suggestions[0].title, "Senior Product Designer");
    assert.equal(result.suggestions[1].title, "Product Designer");
    assert.equal(result.suggestions[0].company, "InnovateTech");
  });
});

describe("DashboardService.getWeeklyPerformance", () => {
  const runWith = async (rows: Array<{ status: string; count: number }>) => {
    delegate.groupBy = async () =>
      rows.map((row) => ({ status: row.status, _count: { _all: row.count } }));
    return new DashboardService().getWeeklyPerformance("user-1");
  };

  it("encourages more volume below twenty points", async () => {
    const result = await runWith([{ status: "APPLIED", count: 3 }]);

    assert.equal(result.performanceScore, 6);
    assert.equal(result.feedback, "Consider increasing your application volume next week.");
    assert.deepEqual(result.metrics, {
      applicationsSubmitted: 3,
      interviewsSecured: 0,
      offersReceived: 0,
    });
  });

  it("keeps the default praise at the twenty-point boundary", async () => {
    const result = await runWith([{ status: "APPLIED", count: 10 }]);

    assert.equal(result.performanceScore, 20);
    assert.equal(result.feedback, "Good effort this week!");
  });

  it("honours the strict above-eighty threshold and caps the score", async () => {
    // 40 apps * 2 + 0 interviews + 0 offers = 80: not "Outstanding".
    const boundary = await runWith([{ status: "APPLIED", count: 40 }]);
    assert.equal(boundary.performanceScore, 80);
    assert.equal(boundary.feedback, "Good effort this week!");

    const outstanding = await runWith([
      { status: "APPLIED", count: 10 },
      { status: "INTERVIEW", count: 4 },
      { status: "OFFER", count: 1 },
    ]);
    // 15 apps * 2 + 4 interviews * 10 + 1 offer * 20 = 90.
    assert.equal(outstanding.performanceScore, 90);
    assert.equal(outstanding.feedback, "Outstanding performance! You are highly active.");

    const capped = await runWith([
      { status: "APPLIED", count: 100 },
      { status: "INTERVIEW", count: 10 },
      { status: "OFFER", count: 10 },
    ]);
    assert.equal(capped.performanceScore, 100);
  });
});
