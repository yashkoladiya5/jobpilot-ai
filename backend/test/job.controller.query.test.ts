import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import type { NextFunction, Request, Response } from "express";
import {
  archiveOldApplications,
  getDemandedSkillsReport,
  getFollowUpDigest,
  getJobSalaryEstimates,
  getJobs,
} from "../src/controllers/job.controller";
import { JobService } from "../src/services/job.service";
import { ApiError } from "../src/utils/ApiError";

interface HandlerResult {
  status: number;
  body: { success?: boolean; message?: string; data?: unknown } | undefined;
  error: unknown;
}

type Handler = (req: Request, res: Response, next: NextFunction) => void;
type ServiceMethod = (...args: unknown[]) => Promise<unknown>;

const jobServiceProto = JobService.prototype as unknown as Record<string, ServiceMethod>;
const originalMethods = new Map<string, ServiceMethod>();

const stubService = (name: string, implementation: ServiceMethod): void => {
  if (!originalMethods.has(name)) {
    originalMethods.set(name, jobServiceProto[name]);
  }
  jobServiceProto[name] = implementation;
};

afterEach(() => {
  for (const [name, original] of originalMethods) {
    jobServiceProto[name] = original;
  }
  originalMethods.clear();
});

const makeReq = (overrides: Record<string, unknown> = {}): Request =>
  ({
    method: "GET",
    originalUrl: "/api/jobs",
    url: "/api/jobs",
    headers: {},
    params: {},
    query: {},
    body: {},
    user: { id: "user-1" },
    ...overrides,
  }) as unknown as Request;

const runHandler = (handler: Handler, req: Request): Promise<HandlerResult> =>
  new Promise((resolve) => {
    let status = 0;
    const res = {
      status(code: number) {
        status = code;
        return res;
      },
      json(body: HandlerResult["body"]) {
        resolve({ status, body, error: null });
        return res;
      },
      setHeader() {
        return res;
      },
      getHeader() {
        return undefined;
      },
    } as unknown as Response;
    handler(req, res, ((error?: unknown) => {
      resolve({ status, body: undefined, error: error ?? null });
    }) as NextFunction);
  });

describe("job controller query handling", () => {
  it("getJobs forwards trimmed filters and parses remoteOnly", async () => {
    let received: { userId: unknown; query: unknown } | undefined;
    stubService("getJobs", async (...args) => {
      received = { userId: args[0], query: args[1] };
      return [{ id: "job-1" }];
    });

    const result = await runHandler(
      getJobs,
      makeReq({
        user: { id: " user-1 " },
        query: {
          search: "  flutter ",
          status: " applied ",
          location: "  Remote ",
          remoteOnly: "1",
          dateFrom: " 2025-01-01 ",
          dateTo: " 2025-02-01 ",
          sortBy: " companyName ",
          sortOrder: " asc ",
        },
      }),
    );

    assert.equal(received?.userId, "user-1");
    assert.deepEqual(received?.query, {
      search: "flutter",
      status: "applied",
      location: "Remote",
      remoteOnly: true,
      dateFrom: "2025-01-01",
      dateTo: "2025-02-01",
      sortBy: "companyName",
      sortOrder: "asc",
    });
    assert.equal(result.status, 200);
    assert.equal(result.body?.success, true);
    assert.equal(result.body?.message, "Job applications fetched successfully");
    assert.deepEqual(result.body?.data, [{ id: "job-1" }]);
  });

  it("getJobSalaryEstimates trims the role and rejects a blank role", async () => {
    let receivedRole: unknown;
    stubService("getJobSalaryEstimates", async (...args) => {
      receivedRole = args[1];
      return { role: args[1] };
    });

    const okResult = await runHandler(
      getJobSalaryEstimates,
      makeReq({ query: { role: "  Staff Engineer  " } }),
    );
    assert.equal(receivedRole, "Staff Engineer");
    assert.equal(okResult.status, 200);

    const badResult = await runHandler(
      getJobSalaryEstimates,
      makeReq({ query: { role: "   " } }),
    );
    assert.ok(badResult.error instanceof ApiError);
    assert.equal((badResult.error as ApiError).statusCode, 400);
  });

  it("getDemandedSkillsReport clamps large limits and rejects invalid values", async () => {
    const limits: unknown[] = [];
    stubService("getDemandedSkillsReport", async (...args) => {
      limits.push(args[1]);
      return { topSkills: [] };
    });

    await runHandler(
      getDemandedSkillsReport,
      makeReq({ query: { limit: "999" } }),
    );
    await runHandler(getDemandedSkillsReport, makeReq({ query: {} }));
    const invalid = await runHandler(
      getDemandedSkillsReport,
      makeReq({ query: { limit: "0" } }),
    );

    assert.deepEqual(limits, [50, 15]);
    assert.ok(invalid.error instanceof ApiError);
    assert.equal((invalid.error as ApiError).statusCode, 400);
  });

  it("getFollowUpDigest clamps the quiet window and rejects non-positive values", async () => {
    const windows: unknown[] = [];
    stubService("getFollowUpDigest", async (...args) => {
      windows.push(args[1]);
      return { digest: [] };
    });

    await runHandler(getFollowUpDigest, makeReq({ query: { quietDays: "900" } }));
    await runHandler(getFollowUpDigest, makeReq({ query: {} }));
    const invalid = await runHandler(
      getFollowUpDigest,
      makeReq({ query: { quietDays: "-2" } }),
    );

    assert.deepEqual(windows, [365, 7]);
    assert.ok(invalid.error instanceof ApiError);
    assert.equal((invalid.error as ApiError).statusCode, 400);
  });

  it("archiveOldApplications clamps the window and returns the service message", async () => {
    const windows: unknown[] = [];
    stubService("archiveOldApplications", async (...args) => {
      windows.push(args[1]);
      return {
        count: 2,
        message: "Successfully archived 2 applications older than 3650 days.",
      };
    });

    const clamped = await runHandler(
      archiveOldApplications,
      makeReq({ body: { olderThanDays: 9999 } }),
    );
    const defaulted = await runHandler(
      archiveOldApplications,
      makeReq({ body: {} }),
    );
    const invalid = await runHandler(
      archiveOldApplications,
      makeReq({ body: { olderThanDays: "soon" } }),
    );

    assert.deepEqual(windows, [3650, 30]);
    assert.equal(clamped.status, 200);
    assert.equal(clamped.body?.message, "Successfully archived 2 applications older than 3650 days.");
    assert.equal(defaulted.status, 200);
    assert.ok(invalid.error instanceof ApiError);
    assert.equal((invalid.error as ApiError).statusCode, 400);
  });
});
