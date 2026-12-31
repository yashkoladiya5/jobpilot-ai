import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import prisma from "../src/config/prisma";
import {
  exportAnalyticsReport,
  trackLoginDuration,
} from "../src/controllers/analytics.controller";
import { ApiError } from "../src/utils/ApiError";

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

class FakeResponse {
  statusCode = 0;
  headers: Record<string, string> = {};
  body: Record<string, unknown> | undefined;

  setHeader(name: string, value: string): void {
    this.headers[name.toLowerCase()] = value;
  }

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
  options: { body?: Record<string, unknown>; userId?: string } = {},
): Promise<{ response: FakeResponse; nextError: unknown }> => {
  const request = {
    body: options.body ?? {},
    params: {},
    query: {},
    user: options.userId === undefined ? { id: "user-1" } : { id: options.userId },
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

  return { response, nextError };
};

describe("analytics controller trackLoginDuration", () => {
  it("records zero and positive minute conversions", async () => {
    const zero = await invoke(trackLoginDuration, { body: { durationSeconds: 0 } });
    assert.equal(zero.nextError, undefined);
    assert.equal(zero.response.statusCode, 200);
    const zeroData = zero.response.body?.data as {
      durationSeconds: number;
      durationMinutes: string;
    };
    assert.equal(zeroData.durationSeconds, 0);
    assert.equal(zeroData.durationMinutes, "0.00");

    const hour = await invoke(trackLoginDuration, { body: { durationSeconds: 3600 } });
    const hourData = hour.response.body?.data as { durationMinutes: string };
    assert.equal(hourData.durationMinutes, "60.00");
  });

  it("rejects non-number, negative, non-finite and oversized durations with 400", async () => {
    for (const body of [
      { durationSeconds: "3600" },
      { durationSeconds: -1 },
      { durationSeconds: Number.NaN },
      { durationSeconds: Number.POSITIVE_INFINITY },
      { durationSeconds: 31536001 },
      {},
    ]) {
      const { response, nextError } = await invoke(trackLoginDuration, { body });
      assert.ok(nextError instanceof ApiError, JSON.stringify(body));
      assert.equal(nextError.statusCode, 400);
      assert.equal(response.statusCode, 0);
    }
  });

  it("fails with 401 when the authenticated user is missing", async () => {
    const { nextError } = await invoke(trackLoginDuration, {
      body: { durationSeconds: 60 },
      userId: "",
    });
    assert.ok(nextError instanceof ApiError);
    assert.equal(nextError.statusCode, 401);
  });
});

describe("analytics controller exportAnalyticsReport", () => {
  it("returns the nested analytics export envelope for an existing user", async () => {
    userDelegate.findUnique = async () => ({ id: "user-1" });
    jobDelegate.findMany = async () => [];

    const { response, nextError } = await invoke(exportAnalyticsReport, {});

    assert.equal(nextError, undefined);
    assert.equal(response.statusCode, 200);
    assert.equal(response.body?.success, true);
    const data = response.body?.data as {
      userId: string;
      reportType: string;
      data: {
        basicStats: { totalApplications: number; monthlyTrend: unknown[] };
        funnel: { timeframe: string; totalApplied: number };
      };
    };
    assert.equal(data.userId, "user-1");
    assert.equal(data.reportType, "FULL_ANALYTICS_EXPORT");
    assert.equal(data.data.basicStats.totalApplications, 0);
    assert.deepEqual(data.data.basicStats.monthlyTrend, []);
    assert.equal(data.data.funnel.timeframe, "Last 7 days");
    assert.equal(data.data.funnel.totalApplied, 0);
  });

  it("returns 404 when the user no longer exists", async () => {
    userDelegate.findUnique = async () => null;

    const { response, nextError } = await invoke(exportAnalyticsReport, {});

    assert.ok(nextError instanceof ApiError);
    assert.equal(nextError.statusCode, 404);
    assert.equal(response.statusCode, 0);
  });
});
