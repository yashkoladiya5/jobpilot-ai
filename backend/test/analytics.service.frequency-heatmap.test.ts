import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { AnalyticsService } from "../src/services/analytics.service";

interface JobDelegate {
  findMany: (args: unknown) => Promise<unknown[]>;
}

const delegate = prisma.jobApplication as unknown as JobDelegate;
const originalFindMany = delegate.findMany;

afterEach(() => {
  delegate.findMany = originalFindMany;
});

describe("AnalyticsService.getApplicationFrequencyHeatmap", () => {
  it("returns an empty heatmap and bounded query for a quiet year", async () => {
    let args: Record<string, unknown> | undefined;
    delegate.findMany = async (a) => {
      args = a as Record<string, unknown>;
      return [];
    };

    const result = await new AnalyticsService().getApplicationFrequencyHeatmap("user-1");

    assert.deepEqual(args?.select, { createdAt: true });
    assert.equal(args?.take, 1000);
    assert.deepEqual(args?.orderBy, { createdAt: "desc" });
    const where = args?.where as { userId: string; createdAt: { gte: Date } };
    assert.equal(where.userId, "user-1");
    assert.ok(where.createdAt.gte instanceof Date);
    assert.equal(result.totalYearlyApplications, 0);
    assert.deepEqual(result.heatmapData, []);
  });

  it("groups applications by UTC day and maps counts to intensity buckets", async () => {
    const day = (offset: number, hour = 12) =>
      new Date(Date.UTC(2026, 5, 1 + offset, hour));
    delegate.findMany = async () => {
      const rows: Array<{ createdAt: Date }> = [];
      // Produce day counts 1, 2, 3, 4, 5, 6 to exercise every non-zero level.
      for (let count = 1; count <= 6; count += 1) {
        for (let index = 0; index < count; index += 1) {
          rows.push({ createdAt: day(count - 1, index + 1) });
        }
      }
      return rows;
    };

    const result = await new AnalyticsService().getApplicationFrequencyHeatmap("user-1");

    assert.equal(result.totalYearlyApplications, 21);
    assert.equal(result.heatmapData.length, 6);
    assert.deepEqual(
      result.heatmapData.map((entry) => [entry.date, entry.count, entry.intensity]),
      [
        ["2026-06-01", 1, 1],
        ["2026-06-02", 2, 2],
        ["2026-06-03", 3, 2],
        ["2026-06-04", 4, 3],
        ["2026-06-05", 5, 3],
        ["2026-06-06", 6, 4],
      ],
    );
  });

  it("folds timestamps in the same UTC day together regardless of hour", async () => {
    delegate.findMany = async () => [
      { createdAt: new Date("2026-06-01T00:05:00Z") },
      { createdAt: new Date("2026-06-01T23:55:00Z") },
      { createdAt: new Date("2026-06-02T00:00:00Z") },
    ];

    const result = await new AnalyticsService().getApplicationFrequencyHeatmap("user-1");

    assert.deepEqual(
      result.heatmapData.map((entry) => [entry.date, entry.count, entry.intensity]),
      [
        ["2026-06-01", 2, 2],
        ["2026-06-02", 1, 1],
      ],
    );
  });
});
