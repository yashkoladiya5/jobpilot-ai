import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import prisma from "../src/config/prisma";
import {
  getRecentActivityLogs,
  snoozeNotifications,
  trackWeeklyGoalProgress,
  updateNotificationPreferences,
  updateWidgetPreferences,
} from "../src/controllers/dashboard.controller";
import { ApiError } from "../src/utils/ApiError";

interface JobDelegate {
  findMany: (args: unknown) => Promise<unknown[]>;
  count: (args: unknown) => Promise<number>;
}

const delegate = prisma.jobApplication as unknown as JobDelegate;
const originalFindMany = delegate.findMany;
const originalCount = delegate.count;

afterEach(() => {
  delegate.findMany = originalFindMany;
  delegate.count = originalCount;
});

class FakeResponse {
  statusCode = 0;
  headers: Record<string, string> = {};
  body: Record<string, unknown> | undefined;

  setHeader(name: string, value: string): void {
    this.headers[name.toLowerCase()] = value;
  }

  getHeader(name: string): string | undefined {
    return this.headers[name.toLowerCase()];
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
  options: {
    body?: Record<string, unknown>;
    query?: Record<string, unknown>;
  } = {},
): Promise<{ response: FakeResponse; nextError: unknown }> => {
  const request = {
    body: options.body ?? {},
    params: {},
    query: options.query ?? {},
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

  return { response, nextError };
};

describe("dashboard controller getRecentActivityLogs", () => {
  it("bounds a large limit to 100 and returns mapped activity with no-store headers", async () => {
    const calls: Array<Record<string, unknown>> = [];
    delegate.findMany = async (args) => {
      calls.push(args as Record<string, unknown>);
      return [
        {
          id: "job-1",
          companyName: "Acme",
          role: "Engineer",
          status: "APPLIED",
          updatedAt: new Date("2026-06-01T12:00:00Z"),
        },
      ];
    };

    const { response, nextError } = await invoke(getRecentActivityLogs, {
      query: { limit: "1000" },
    });

    assert.equal(nextError, undefined);
    assert.equal(response.statusCode, 200);
    assert.equal(calls[0].take, 100);
    assert.match(response.headers["cache-control"] ?? "", /no-store/);
    assert.equal(response.headers.vary, "Authorization");
    const data = response.body?.data as Array<{
      id: string;
      title: string;
      description: string;
      type: string;
    }>;
    assert.equal(data.length, 1);
    assert.equal(data[0].id, "job-1");
    assert.equal(data[0].title, "Job Application: Acme");
    assert.equal(data[0].description, "Status updated to APPLIED for Engineer");
    assert.equal(data[0].type, "JOB_UPDATE");
  });

  it("defaults the limit to ten and trims a padded numeric string", async () => {
    const takes: unknown[] = [];
    delegate.findMany = async (args) => {
      takes.push((args as { take?: number }).take);
      return [];
    };

    await invoke(getRecentActivityLogs, { query: {} });
    await invoke(getRecentActivityLogs, { query: { limit: " 25 " } });

    assert.deepEqual(takes, [10, 25]);
  });

  it("rejects zero and malformed limits with 400", async () => {
    let queried = false;
    delegate.findMany = async () => {
      queried = true;
      return [];
    };

    for (const limit of ["0", "abc", "-4"]) {
      const { response, nextError } = await invoke(getRecentActivityLogs, {
        query: { limit },
      });
      assert.ok(nextError instanceof ApiError, `limit=${limit}`);
      assert.equal(nextError.statusCode, 400);
      assert.equal(response.statusCode, 0);
    }
    assert.equal(queried, false);
  });
});

describe("dashboard controller trackWeeklyGoalProgress", () => {
  const mockCounts = (thisWeek: number, total: number) => {
    delegate.count = async (args) => {
      const where = (args as { where: { appliedDate?: unknown } }).where;
      return where.appliedDate ? thisWeek : total;
    };
  };

  it("parses the target query and clamps direct calls to 1000", async () => {
    mockCounts(3, 12);

    const parsed = await invoke(trackWeeklyGoalProgress, {
      query: { target: "25" },
    });
    assert.equal(parsed.nextError, undefined);
    const parsedData = parsed.response.body?.data as {
      targetApplications: number;
      applicationsThisWeek: number;
      totalApplications: number;
    };
    assert.equal(parsedData.targetApplications, 25);
    assert.equal(parsedData.applicationsThisWeek, 3);
    assert.equal(parsedData.totalApplications, 12);

    const clamped = await invoke(trackWeeklyGoalProgress, {
      query: { target: "5000" },
    });
    assert.equal(
      (clamped.response.body?.data as { targetApplications: number }).targetApplications,
      1000,
    );

    const fallback = await invoke(trackWeeklyGoalProgress, { query: {} });
    assert.equal(
      (fallback.response.body?.data as { targetApplications: number }).targetApplications,
      10,
    );
  });

  it("rejects a zero or malformed target with 400", async () => {
    mockCounts(0, 0);
    for (const target of ["0", "abc", "-2"]) {
      const { nextError } = await invoke(trackWeeklyGoalProgress, {
        query: { target },
      });
      assert.ok(nextError instanceof ApiError, `target=${target}`);
      assert.equal(nextError.statusCode, 400);
    }
  });
});

describe("dashboard controller preference and snooze guards", () => {
  it("rejects non-numeric snooze bodies and accepts whole-day bounds", async () => {
    const valid = await invoke(snoozeNotifications, {
      body: { snoozeDays: 7 },
    });
    assert.equal(valid.nextError, undefined);
    assert.equal(valid.response.statusCode, 200);
    assert.equal(
      (valid.response.body?.data as { snoozeDays: number }).snoozeDays,
      7,
    );

    const max = await invoke(snoozeNotifications, {
      body: { snoozeDays: 365 },
    });
    assert.equal(max.nextError, undefined);

    for (const snoozeDays of ["7", 0, 366, 2.5, Number.NaN]) {
      const { response, nextError } = await invoke(snoozeNotifications, {
        body: { snoozeDays },
      });
      assert.ok(nextError instanceof ApiError, `snoozeDays=${String(snoozeDays)}`);
      assert.equal(nextError.statusCode, 400);
      assert.equal(response.statusCode, 0);
    }
  });

  it("updates partial notification and widget preferences with defaults", async () => {
    const notification = await invoke(updateNotificationPreferences, {
      body: { emailWeeklyReport: false },
    });
    assert.equal(notification.nextError, undefined);
    assert.deepEqual(
      (notification.response.body?.data as { preferencesUpdated: unknown }).preferencesUpdated,
      { emailWeeklyReport: false, pushDailyGoals: true },
    );
    assert.match(notification.response.headers["cache-control"] ?? "", /no-store/);

    const empty = await invoke(updateNotificationPreferences, { body: {} });
    assert.ok(empty.nextError instanceof ApiError);
    assert.equal(empty.nextError.statusCode, 400);

    const widget = await invoke(updateWidgetPreferences, {
      body: { showBurnout: false },
    });
    assert.equal(widget.nextError, undefined);
    assert.deepEqual(
      (widget.response.body?.data as { widgetPreferences: unknown }).widgetPreferences,
      { showBurnout: false, showGamification: true, showConsistency: true },
    );
  });
});
