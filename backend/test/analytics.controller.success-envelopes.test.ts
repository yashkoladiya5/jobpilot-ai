import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import prisma from "../src/config/prisma";
import {
  getApplicationChannelROI,
  getApplicationStrategy,
  getApplicationTimeOfDayStats,
  getApplicationTrendDirection,
  getApplicationVelocityStatus,
  getKeywordMatchTrend,
  getSkillMatchAnalytics,
  getSkillsGapAnalytics,
} from "../src/controllers/analytics.controller";

interface JobDelegate {
  count: (args: unknown) => Promise<number>;
}

const delegate = prisma.jobApplication as unknown as JobDelegate;
const originalCount = delegate.count;
const originalRandom = Math.random;

afterEach(() => {
  delegate.count = originalCount;
  Math.random = originalRandom;
});

class FakeResponse {
  statusCode = 0;
  body: Record<string, unknown> | undefined;

  setHeader(): void {}

  status(code: number): { json: (body: Record<string, unknown>) => void } {
    this.statusCode = code;
    return {
      json: (body: Record<string, unknown>) => {
        this.body = body;
      },
    };
  }
}

const invoke = async (
  handler: RequestHandler,
  query: Record<string, unknown> = {},
): Promise<FakeResponse> => {
  const request = {
    body: {},
    params: {},
    query,
    user: { id: "user-1" },
  } as unknown as Request;
  const response = new FakeResponse();
  let nextError: unknown;

  await new Promise<void>((resolve) => {
    handler(
      request,
      response as unknown as Response,
      ((err?: unknown) => {
        nextError = err;
        resolve();
      }) as NextFunction,
    );
    setImmediate(resolve);
  });

  assert.equal(nextError, undefined);
  return response;
};

describe("analytics controller static insight handlers", () => {
  it("returns the skill match payload with the expected slices", async () => {
    const response = await invoke(getSkillMatchAnalytics);

    assert.equal(response.statusCode, 200);
    assert.equal(response.body?.success, true);
    const data = response.body?.data as {
      averageMatchScore: number;
      topMatchedSkills: unknown[];
      skillsToImprove: unknown[];
    };
    assert.equal(data.averageMatchScore, 81);
    assert.equal(data.topMatchedSkills.length, 3);
    assert.equal(data.skillsToImprove.length, 2);
  });

  it("ranks missing skills by demand and recommends the top gap", async () => {
    const response = await invoke(getSkillsGapAnalytics);

    const data = response.body?.data as {
      topMissingSkills: Array<{ skill: string; importance: number }>;
      topPresentSkills: Array<{ skill: string; importance: number }>;
      recommendation: string;
    };
    assert.deepEqual(
      data.topMissingSkills.map((entry) => entry.skill),
      ["Kubernetes", "GraphQL", "Go"],
    );
    assert.deepEqual(
      data.topPresentSkills.map((entry) => entry.skill),
      ["TypeScript", "React"],
    );
    assert.match(data.recommendation, /Kubernetes/);
  });

  it("reports keyword trend improvement and the best channel ROI", async () => {
    const trend = await invoke(getKeywordMatchTrend);
    const trendData = trend.body?.data as {
      trendData: Array<{ period: string; averageMatchRate: number }>;
      overallImprovement: number;
      status: string;
    };
    assert.equal(trendData.trendData.length, 4);
    assert.equal(trendData.trendData[3].averageMatchRate, 78);
    assert.equal(trendData.overallImprovement, 13);
    assert.equal(trendData.status, "Great Progress");

    const roi = await invoke(getApplicationChannelROI);
    const roiData = roi.body?.data as {
      channels: Array<{ name: string; interviewRate: number; roiScore: number }>;
      bestPerformingChannel: string;
      recommendation: string;
    };
    assert.equal(roiData.bestPerformingChannel, "Referral");
    assert.equal(roiData.channels[0].name, "Referral");
    assert.match(roiData.recommendation, /Referral/);
  });

  it("identifies the most active time of day", async () => {
    const response = await invoke(getApplicationTimeOfDayStats);
    const data = response.body?.data as {
      mostActiveTimeOfDay: string;
      stats: { afternoon: number };
      message: string;
    };
    assert.equal(data.mostActiveTimeOfDay, "afternoon");
    assert.equal(data.stats.afternoon, 35);
    assert.match(data.message, /afternoon/);
  });

  it("detects high-volume low-targeting strategies from the sampled response rate", async () => {
    const values = [0.9, 0]; // 200 applications, 10 responses -> 5%.
    Math.random = () => values.shift() ?? 0;

    const response = await invoke(getApplicationStrategy);
    const data = response.body?.data as {
      totalApplications: number;
      responseRate: number;
      strategyType: string;
      advice: string;
    };
    assert.equal(data.totalApplications, 200);
    assert.equal(data.responseRate, 5);
    assert.equal(data.strategyType, "High Volume, Low Targeting");
    assert.match(data.advice, /quality over quantity/);
  });
});

describe("analytics controller count-based handlers", () => {
  it("reports weekly goal achievement and the missing application count", async () => {
    delegate.count = async () => 12;
    const achieved = await invoke(getApplicationVelocityStatus);
    const achievedData = achieved.body?.data as {
      recentAppsCount: number;
      isMeetingGoal: boolean;
      message: string;
    };
    assert.equal(achievedData.recentAppsCount, 12);
    assert.equal(achievedData.isMeetingGoal, true);
    assert.match(achievedData.message, /meeting or exceeding/);

    delegate.count = async () => 3;
    const behind = await invoke(getApplicationVelocityStatus);
    const behindData = behind.body?.data as {
      isMeetingGoal: boolean;
      message: string;
    };
    assert.equal(behindData.isMeetingGoal, false);
    assert.match(behindData.message, /7 more applications/);
  });

  it("classifies increasing, decreasing and stable trend directions", async () => {
    const runTrend = async (current: number, previous: number) => {
      delegate.count = async (args) => {
        const where = (args as { where: { createdAt: { lt?: Date } } }).where;
        return where.createdAt.lt ? previous : current;
      };
      const response = await invoke(getApplicationTrendDirection);
      return response.body?.data as {
        currentPeriodCount: number;
        previousPeriodCount: number;
        trend: string;
        message: string;
      };
    };

    const increasing = await runTrend(10, 5);
    assert.equal(increasing.trend, "Increasing");
    assert.match(increasing.message, /Great job/);

    const decreasing = await runTrend(3, 10);
    assert.equal(decreasing.trend, "Decreasing");
    assert.match(decreasing.message, /dropped recently/);

    const stable = await runTrend(6, 5);
    assert.equal(stable.trend, "Stable");
    assert.match(stable.message, /holding steady/);
  });
});
