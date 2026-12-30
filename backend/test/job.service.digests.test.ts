import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { MS_PER_DAY } from "../src/utils/dates";
import prisma from "../src/config/prisma";
import { JobService } from "../src/services/job.service";

interface Delegate {
  groupBy: (args: unknown) => Promise<unknown[]>;
  count: (args: unknown) => Promise<number>;
  findMany: (args: unknown) => Promise<unknown[]>;
}

const delegate = prisma.jobApplication as unknown as Delegate;
const originalGroupBy = delegate.groupBy;
const originalCount = delegate.count;
const originalFindMany = delegate.findMany;

afterEach(() => {
  delegate.groupBy = originalGroupBy;
  delegate.count = originalCount;
  delegate.findMany = originalFindMany;
});

describe("JobService.getJobsAnalytics", () => {
  it("derives funnel rates from the grouped status counts", async () => {
    delegate.groupBy = async () => [
      { status: "APPLIED", _count: { _all: 5 } },
      { status: "INTERVIEW", _count: { _all: 2 } },
      { status: "OFFER", _count: { _all: 1 } },
      { status: "SAVED", _count: { _all: 2 } },
    ];
    delegate.count = async () => 10;

    const service = new JobService();
    const result = await service.getJobsAnalytics("user-1");

    assert.equal(result.total, 10);
    assert.equal(result.applied, 5);
    assert.equal(result.interviewing, 2);
    assert.equal(result.offers, 1);
    assert.equal(result.saved, 2);
    // percentOf rounding: 5/10, 2/5, 1/2.
    assert.equal(result.appliedRate, 50);
    assert.equal(result.interviewRate, 40);
    assert.equal(result.offerRate, 50);
  });

  it("reports zeros for an empty pipeline", async () => {
    delegate.groupBy = async () => [];
    delegate.count = async () => 0;

    const service = new JobService();
    const result = await service.getJobsAnalytics("user-1");

    assert.equal(result.total, 0);
    assert.equal(result.appliedRate, 0);
    assert.equal(result.interviewRate, 0);
    assert.equal(result.offerRate, 0);
  });
});

describe("JobService.getJobNotesSummary", () => {
  it("averages note lengths across the recent notes", async () => {
    delegate.findMany = async () => [
      { id: "job-1", companyName: "Acme", role: "Eng", notes: "12345", updatedAt: new Date() },
      { id: "job-2", companyName: "Beta", role: "Eng", notes: "678", updatedAt: new Date() },
    ];

    const service = new JobService();
    const result = await service.getJobNotesSummary("user-1");

    assert.equal(result.totalJobsWithNotes, 2);
    assert.equal(result.averageNoteLength, 4);
    assert.equal(result.recentNotes.length, 2);
  });

  it("returns zeros when no job has notes", async () => {
    delegate.findMany = async () => [];

    const service = new JobService();
    const result = await service.getJobNotesSummary("user-1");

    assert.equal(result.totalJobsWithNotes, 0);
    assert.equal(result.averageNoteLength, 0);
  });
});

describe("JobService.getJobActionItems", () => {
  const job = (status: string, daysAgo: number, id = "job-1") => ({
    id,
    companyName: "Acme",
    role: "Engineer",
    status,
    updatedAt: new Date(Date.now() - daysAgo * MS_PER_DAY),
  });

  it("flags stale applications, interviews, and open offers", async () => {
    delegate.findMany = async () => [
      job("APPLIED", 10, "job-stale"),
      job("INTERVIEW", 1, "job-interview"),
      job("OFFER", 5, "job-offer"),
      job("APPLIED", 2, "job-fresh"),
    ];

    const service = new JobService();
    const items = await service.getJobActionItems("user-1");

    const byJob = new Map(items.map((item) => [item.jobId, item]));
    assert.equal(byJob.get("job-stale")?.type, "FOLLOW_UP");
    assert.equal(byJob.get("job-stale")?.priority, "MEDIUM");
    assert.equal(byJob.get("job-interview")?.type, "PREPARE");
    assert.equal(byJob.get("job-offer")?.type, "DECISION");
    // A two-day-old application is not stale enough yet.
    assert.equal(byJob.has("job-fresh"), false);
  });

  it("raises the priority for applications quiet two weeks or more", async () => {
    delegate.findMany = async () => [job("APPLIED", 20, "job-very-stale")];

    const service = new JobService();
    const items = await service.getJobActionItems("user-1");

    assert.equal(items.length, 1);
    assert.equal(items[0].priority, "HIGH");
  });

  it("caps the list at the five most recent action items", async () => {
    delegate.findMany = async () =>
      Array.from({ length: 8 }, (_, i) =>
        job("INTERVIEW", i, `job-${i}`),
      );

    const service = new JobService();
    const items = await service.getJobActionItems("user-1");

    assert.equal(items.length, 5);
  });
});

describe("JobService.getJobApplicationVelocity", () => {
  it("buckets applications into the four recent weeks", async () => {
    const daysAgo = (days: number) => new Date(Date.now() - days * MS_PER_DAY);
    delegate.findMany = async () => [
      { createdAt: daysAgo(1) },
      { createdAt: daysAgo(3) },
      { createdAt: daysAgo(9) },
      { createdAt: daysAgo(16) },
      { createdAt: daysAgo(25) },
    ];

    const service = new JobService();
    const result = await service.getJobApplicationVelocity("user-1");

    assert.equal(result.totalLast4Weeks, 5);
    // Week 4 (current, <7d): 2, week 3: 1, week 2: 1, week 1: 1.
    assert.deepEqual(result.weeklyVelocity, [1, 1, 1, 2]);
    assert.equal(result.currentPace, 2);
    assert.equal(result.trend, "increasing");
  });

  it("reports a stable trend for an empty window", async () => {
    delegate.findMany = async () => [];

    const service = new JobService();
    const result = await service.getJobApplicationVelocity("user-1");

    assert.equal(result.totalLast4Weeks, 0);
    assert.deepEqual(result.weeklyVelocity, [0, 0, 0, 0]);
    assert.equal(result.trend, "stable");
  });

  it("counts an application at the exact four-week boundary in the oldest week", async () => {
    delegate.findMany = async () => [
      { createdAt: new Date(Date.now() - 28 * MS_PER_DAY) },
    ];

    const service = new JobService();
    const result = await service.getJobApplicationVelocity("user-1");

    assert.equal(result.totalLast4Weeks, 1);
    assert.deepEqual(result.weeklyVelocity, [1, 0, 0, 0]);
    assert.equal(
      result.weeklyVelocity.reduce((sum, count) => sum + count, 0),
      result.totalLast4Weeks,
    );
  });

  it("reports a decreasing trend when the current week trails last week", async () => {
    const daysAgo = (days: number) => new Date(Date.now() - days * MS_PER_DAY);
    delegate.findMany = async () => [
      { createdAt: daysAgo(9) },
      { createdAt: daysAgo(11) },
    ];

    const service = new JobService();
    const result = await service.getJobApplicationVelocity("user-1");

    assert.deepEqual(result.weeklyVelocity, [0, 0, 2, 0]);
    assert.equal(result.currentPace, 0);
    assert.equal(result.trend, "decreasing");
    assert.match(result.message, /velocity has dropped/);
  });
});