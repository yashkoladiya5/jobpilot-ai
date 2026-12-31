import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import prisma from "../src/config/prisma";
import {
  getFollowUpDueReport,
  getMonthlyFunnelTrend,
} from "../src/controllers/analytics.controller";
import { ApiError } from "../src/utils/ApiError";
import { MS_PER_DAY } from "../src/utils/dates";

interface JobDelegate {
  count: (args: unknown) => Promise<number>;
  findMany: (args: unknown) => Promise<unknown[]>;
}

interface UserDelegate {
  findUnique: (args: unknown) => Promise<unknown>;
}

const jobDelegate = prisma.jobApplication as unknown as JobDelegate;
const userDelegate = prisma.user as unknown as UserDelegate;
const originalCount = jobDelegate.count;
const originalFindMany = jobDelegate.findMany;
const originalUserFindUnique = userDelegate.findUnique;

afterEach(() => {
  jobDelegate.count = originalCount;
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

describe("analytics controller getFollowUpDueReport query days", () => {
  it("keeps a string days window from direct controller calls", async () => {
    userDelegate.findUnique = async () => ({ id: "user-1" });
    let where: { updatedAt?: { lt?: Date } } | undefined;
    jobDelegate.count = async (args) => {
      where = (args as { where: { updatedAt?: { lt?: Date } } }).where;
      return 0;
    };
    jobDelegate.findMany = async () => [];

    const before = Date.now();
    const { response, nextError } = await invoke(getFollowUpDueReport, {
      days: "14",
    });
    const after = Date.now();

    assert.equal(nextError, undefined);
    assert.equal(response.statusCode, 200);
    const data = response.body?.data as { staleAfterDays: number };
    assert.equal(data.staleAfterDays, 14);

    const cutoff = where?.updatedAt?.lt?.getTime() ?? 0;
    assert.ok(cutoff >= before - 14 * MS_PER_DAY - 1000);
    assert.ok(cutoff <= after - 14 * MS_PER_DAY + 1000);
  });

  it("falls back to the seven-day window for malformed or non-positive days", async () => {
    userDelegate.findUnique = async () => ({ id: "user-1" });
    jobDelegate.count = async () => 0;
    jobDelegate.findMany = async () => [];

    for (const days of ["abc", "0", "-3", ["7", "8"]]) {
      const { response, nextError } = await invoke(getFollowUpDueReport, {
        days,
      });
      assert.equal(nextError, undefined, `days=${String(days)}`);
      const data = response.body?.data as { staleAfterDays: number };
      assert.equal(data.staleAfterDays, 7);
    }
  });

  it("accepts a numeric days value and clamps oversized windows in the service", async () => {
    userDelegate.findUnique = async () => ({ id: "user-1" });
    jobDelegate.count = async () => 0;
    jobDelegate.findMany = async () => [];

    const numeric = await invoke(getFollowUpDueReport, { days: 30 });
    assert.equal((numeric.response.body?.data as { staleAfterDays: number }).staleAfterDays, 30);

    const oversized = await invoke(getFollowUpDueReport, { days: "500" });
    assert.equal((oversized.response.body?.data as { staleAfterDays: number }).staleAfterDays, 90);
  });
});

describe("analytics controller getMonthlyFunnelTrend bounds", () => {
  const mockEmptyTrend = () => {
    userDelegate.findUnique = async () => ({ id: "user-1" });
    jobDelegate.findMany = async () => [];
  };

  it("parses string months, defaults to three and clamps direct calls to 24", async () => {
    mockEmptyTrend();

    const parsed = await invoke(getMonthlyFunnelTrend, { months: "6" });
    assert.equal(parsed.nextError, undefined);
    assert.equal((parsed.response.body?.data as { months: number }).months, 6);
    assert.equal(
      (parsed.response.body?.data as { trend: unknown[] }).trend.length,
      6,
    );

    const fallback = await invoke(getMonthlyFunnelTrend, {});
    assert.equal((fallback.response.body?.data as { months: number }).months, 3);

    const clamped = await invoke(getMonthlyFunnelTrend, { months: 100 });
    assert.equal((clamped.response.body?.data as { months: number }).months, 24);
  });

  it("rejects zero and malformed months with a 400 before querying", async () => {
    mockEmptyTrend();
    let queried = false;
    jobDelegate.findMany = async () => {
      queried = true;
      return [];
    };

    for (const months of ["0", "-1", "abc", 0]) {
      const { nextError } = await invoke(getMonthlyFunnelTrend, { months });
      assert.ok(nextError instanceof ApiError, `months=${String(months)}`);
      assert.equal(nextError.statusCode, 400);
    }
    assert.equal(queried, false);
  });
});
