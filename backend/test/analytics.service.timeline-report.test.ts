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

const row = (
  id: string,
  status: string,
  createdAt: string,
  companyName = "Acme",
  role = "Engineer",
) => ({
  id,
  companyName,
  role,
  createdAt: new Date(createdAt),
  status,
});

describe("AnalyticsService.getApplicationTimelineReport", () => {
  it("buckets applications into UTC Sunday weeks regardless of local timezone", async () => {
    let args: Record<string, unknown> | undefined;
    delegate.findMany = async (a) => {
      args = a as Record<string, unknown>;
      return [
        // Sunday 20:00 UTC is already Monday in positive-offset timezones.
        row("job-1", "APPLIED", "2026-01-04T20:00:00.000Z"),
        // Tuesday 02:00 UTC belongs to the same Sunday-start UTC week.
        row("job-2", "INTERVIEW", "2026-01-06T02:00:00.000Z", "Beta", "Designer"),
        row("job-3", "OFFER", "2026-01-07T12:00:00.000Z", "Gamma", "Manager"),
      ];
    };

    const service = new AnalyticsService();
    const result = await service.getApplicationTimelineReport("user-1");

    assert.deepEqual(args?.orderBy, { createdAt: "asc" });
    assert.equal(args?.take, 500);
    assert.equal(result.totalRecentApplications, 3);
    // All three rows share one UTC week starting Sunday 2026-01-04.
    assert.deepEqual(result.weeklyVelocity, [
      { weekOf: "2026-01-04", applicationsSubmitted: 3 },
    ]);
    assert.equal(result.recentMilestones.length, 2);
    assert.deepEqual(
      result.recentMilestones.map((milestone) => [
        milestone.jobId,
        milestone.milestone,
        milestone.company,
      ]),
      [
        ["job-2", "INTERVIEW", "Beta"],
        ["job-3", "OFFER", "Gamma"],
      ],
    );
    assert.equal(result.recentMilestones[0].date, "2026-01-06T02:00:00.000Z");
    assert.match(result.insights, /increase your application volume/);
  });

  it("orders velocity buckets chronologically and praises high volume", async () => {
    delegate.findMany = async () => [
      row("job-a", "APPLIED", "2026-01-14T00:00:00.000Z"),
      row("job-b", "APPLIED", "2026-01-05T00:00:00.000Z"),
      ...Array.from({ length: 9 }, (_, index) =>
        row(`job-extra-${index}`, "APPLIED", "2026-01-05T12:00:00.000Z"),
      ),
    ];

    const service = new AnalyticsService();
    const result = await service.getApplicationTimelineReport("user-1");

    assert.equal(result.totalRecentApplications, 11);
    assert.deepEqual(
      result.weeklyVelocity.map((week) => week.weekOf),
      ["2026-01-04", "2026-01-11"],
    );
    assert.match(result.insights, /Great momentum/);
    assert.ok(!Number.isNaN(Date.parse(result.generatedAt)));
  });
});
