import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { AnalyticsService } from "../src/services/analytics.service";

interface ResumeDelegate {
  findMany: (args: unknown) => Promise<unknown[]>;
}

interface ResultDelegate {
  findMany: (args: unknown) => Promise<unknown[]>;
}

const resumeDelegate = prisma.resume as unknown as ResumeDelegate;
const resultDelegate = prisma.interviewResult as unknown as ResultDelegate;
const originalResumeFindMany = resumeDelegate.findMany;
const originalResultFindMany = resultDelegate.findMany;

afterEach(() => {
  resumeDelegate.findMany = originalResumeFindMany;
  resultDelegate.findMany = originalResultFindMany;
});

describe("AnalyticsService.getResumeAnalytics", () => {
  it("averages the latest ATS score per resume", async () => {
    let args: Record<string, unknown> | undefined;
    resumeDelegate.findMany = async (a) => {
      args = a as Record<string, unknown>;
      return [
        {
          id: "r-1",
          fileName: "strong.pdf",
          updatedAt: new Date("2026-06-01T00:00:00Z"),
          resumeAnalyses: [{ atsScore: 80 }],
        },
        {
          id: "r-2",
          fileName: "unanalyzed.pdf",
          updatedAt: new Date("2026-05-01T00:00:00Z"),
          resumeAnalyses: [],
        },
        {
          id: "r-3",
          fileName: "weak.pdf",
          updatedAt: new Date("2026-04-01T00:00:00Z"),
          resumeAnalyses: [{ atsScore: 60 }],
        },
      ];
    };

    const service = new AnalyticsService();
    const result = await service.getResumeAnalytics("user-1");

    // Newest-first with only the latest analysis per resume.
    assert.deepEqual(args?.orderBy, { updatedAt: "desc" });
    assert.equal(result.totalResumes, 3);
    assert.equal(result.analyzedResumes, 2);
    assert.equal(result.averageResumeScore, 70);
    assert.equal(result.needsImprovement, false);
    assert.equal(result.recentlyUpdated.length, 3);
    assert.equal(result.recentlyUpdated[0].name, "strong.pdf");
  });

  it("flags low averages that need improvement", async () => {
    resumeDelegate.findMany = async () => [
      {
        id: "r-1",
        fileName: "a.pdf",
        updatedAt: new Date(),
        resumeAnalyses: [{ atsScore: 50 }],
      },
      {
        id: "r-2",
        fileName: "b.pdf",
        updatedAt: new Date(),
        resumeAnalyses: [{ atsScore: 60 }],
      },
    ];

    const service = new AnalyticsService();
    const result = await service.getResumeAnalytics("user-1");

    assert.equal(result.averageResumeScore, 55);
    assert.equal(result.needsImprovement, true);
  });

  it("reports zeros when no resume has been analyzed", async () => {
    resumeDelegate.findMany = async () => [];

    const service = new AnalyticsService();
    const result = await service.getResumeAnalytics("user-1");

    assert.equal(result.totalResumes, 0);
    assert.equal(result.analyzedResumes, 0);
    assert.equal(result.averageResumeScore, 0);
    // No analyzed resumes means no improvement signal either way.
    assert.equal(result.needsImprovement, false);
  });

  it("counts a completed zero ATS score as an analyzed resume", async () => {
    resumeDelegate.findMany = async () => [
      {
        id: "r-zero",
        fileName: "zero.pdf",
        updatedAt: new Date(),
        resumeAnalyses: [{ atsScore: 0 }],
      },
    ];

    const service = new AnalyticsService();
    const result = await service.getResumeAnalytics("user-1");

    // Zero is a real score, not the same thing as an unanalyzed resume.
    assert.equal(result.totalResumes, 1);
    assert.equal(result.analyzedResumes, 1);
    assert.equal(result.averageResumeScore, 0);
    assert.equal(result.needsImprovement, true);
  });
});

describe("AnalyticsService.getInterviewTrends", () => {
  it("buckets results by month and measures improvement", async () => {
    let args: Record<string, unknown> | undefined;
    resultDelegate.findMany = async (a) => {
      args = a as Record<string, unknown>;
      return [
        {
          overallScore: 60,
          session: { completedAt: new Date("2026-01-15T00:00:00Z") },
        },
        {
          overallScore: 80,
          session: { completedAt: new Date("2026-02-10T00:00:00Z") },
        },
      ];
    };

    const service = new AnalyticsService();
    const result = await service.getInterviewTrends("user-1");

    // Bounded, newest-first scan.
    assert.equal(args?.take, 1000);
    assert.deepEqual(args?.orderBy, { createdAt: "desc" });

    assert.equal(result.trend.length, 2);
    assert.equal(result.trend[0].month, "2026-01");
    assert.equal(result.trend[0].averageScore, 60);
    assert.equal(result.trend[1].month, "2026-02");
    assert.equal(result.trend[1].averageScore, 80);
    // (80 - 60) / 60 = 33%.
    assert.equal(result.improvementRate, 33);
  });

  it("returns an empty trend without results", async () => {
    resultDelegate.findMany = async () => [];

    const service = new AnalyticsService();
    const result = await service.getInterviewTrends("user-1");

    assert.deepEqual(result.trend, []);
    assert.equal(result.improvementRate, 0);
  });

  it("skips results whose session never completed", async () => {
    resultDelegate.findMany = async () => [
      { overallScore: 70, session: { completedAt: null } },
      { overallScore: 90, session: { completedAt: new Date("2026-03-01T00:00:00Z") } },
    ];

    const service = new AnalyticsService();
    const result = await service.getInterviewTrends("user-1");

    assert.equal(result.trend.length, 1);
    assert.equal(result.trend[0].averageScore, 90);
    // A single month cannot show improvement.
    assert.equal(result.improvementRate, 0);
  });
});