import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import prisma from "../src/config/prisma";
import { getCustomDateRangeStats } from "../src/controllers/analytics.controller";
import { ApiError } from "../src/utils/ApiError";

interface JobDelegate {
  count: (args: unknown) => Promise<number>;
  groupBy: (args: unknown) => Promise<unknown[]>;
}

const delegate = prisma.jobApplication as unknown as JobDelegate;
const originalCount = delegate.count;
const originalGroupBy = delegate.groupBy;

afterEach(() => {
  delegate.count = originalCount;
  delegate.groupBy = originalGroupBy;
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
  query: Record<string, unknown>,
): Promise<{ response: FakeResponse; nextError: unknown }> => {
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

  return { response, nextError };
};

const expectBadRequest = async (
  query: Record<string, unknown>,
  pattern: RegExp,
): Promise<void> => {
  const { response, nextError } = await invoke(getCustomDateRangeStats, query);
  assert.ok(nextError instanceof ApiError);
  assert.equal(nextError.statusCode, 400);
  assert.match(nextError.message, pattern);
  assert.equal(response.statusCode, 0);
};

describe("analytics controller getCustomDateRangeStats", () => {
  it("parses offset-less timestamps as UTC instead of server-local time", async () => {
    const windows: Array<{ gte: Date; lte: Date }> = [];
    delegate.count = async (args) => {
      const where = (args as { where: { appliedDate: { gte: Date; lte: Date } } }).where;
      windows.push(where.appliedDate);
      return 0;
    };
    delegate.groupBy = async () => [];

    const { response, nextError } = await invoke(getCustomDateRangeStats, {
      startDate: "2026-01-01 00:00",
      endDate: "2026-01-01 12:00",
    });

    assert.equal(nextError, undefined);
    assert.equal(response.statusCode, 200);
    assert.equal(response.body?.success, true);
    assert.ok(windows.length > 0);
    for (const window of windows) {
      assert.equal(window.gte.getTime(), Date.UTC(2026, 0, 1, 0, 0, 0));
      assert.equal(window.lte.getTime(), Date.UTC(2026, 0, 1, 12, 0, 0));
    }
  });

  it("accepts date-only bounds and an equal start/end instant", async () => {
    delegate.count = async (args) => {
      const status = (args as { where: { status?: string } }).where.status;
      if (status === "INTERVIEW") return 1;
      return 1;
    };
    delegate.groupBy = async () => [
      { status: "INTERVIEW", _count: { status: 1 } },
    ];

    const { response, nextError } = await invoke(getCustomDateRangeStats, {
      startDate: "2026-03-15",
      endDate: "2026-03-15",
    });

    assert.equal(nextError, undefined);
    assert.equal(response.statusCode, 200);
    const data = response.body?.data as {
      totalApplications: number;
      interviewsScheduled: number;
      dateRange: { start: Date; end: Date };
    };
    assert.equal(data.totalApplications, 1);
    assert.equal(data.interviewsScheduled, 1);
    assert.equal(data.dateRange.start.getTime(), Date.UTC(2026, 2, 15));
    assert.equal(data.dateRange.end.getTime(), Date.UTC(2026, 2, 15));
  });

  it("rejects missing, malformed, array and reversed query bounds", async () => {
    let queried = false;
    delegate.count = async () => {
      queried = true;
      return 0;
    };
    delegate.groupBy = async () => [];

    await expectBadRequest(
      { startDate: "2026-01-01" },
      /startDate and endDate queries are required/,
    );
    await expectBadRequest(
      { startDate: "nope", endDate: "2026-01-01" },
      /must be valid dates/,
    );
    await expectBadRequest(
      { startDate: "2026-01-01", endDate: "2026-02-30" },
      /must be valid dates/,
    );
    await expectBadRequest(
      { startDate: ["2026-01-01"], endDate: "2026-01-02" },
      /must be valid dates/,
    );
    await expectBadRequest(
      { startDate: "2026-02-01", endDate: "2026-01-01" },
      /earlier than or equal/,
    );
    assert.equal(queried, false);
  });
});
