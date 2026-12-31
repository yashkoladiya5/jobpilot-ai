import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import type { NextFunction, Request, Response } from "express";
import { createJob } from "../src/controllers/job.controller";
import { JobService } from "../src/services/job.service";
import { ApiError } from "../src/utils/ApiError";

const jobServiceProto = JobService.prototype as unknown as {
  createJob: (...args: unknown[]) => Promise<unknown>;
};
const originalCreateJob = jobServiceProto.createJob;

afterEach(() => {
  jobServiceProto.createJob = originalCreateJob;
});

describe("job controller createJob guards", () => {
  interface HandlerResult {
    status: number;
    body: { success?: boolean; message?: string; data?: unknown } | undefined;
    error: unknown;
  }

  const runHandler = (handler: typeof createJob, req: Request): Promise<HandlerResult> =>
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

  const makeReq = (body: unknown): Request =>
    ({
      method: "POST",
      originalUrl: "/api/jobs",
      url: "/api/jobs",
      headers: {},
      params: {},
      query: {},
      body,
      user: { id: "user-1" },
    }) as unknown as Request;

  it("returns a 400 instead of crashing for non-string company or role values", async () => {
    const proto = JobService.prototype as unknown as {
      createJob: (...args: unknown[]) => Promise<unknown>;
    };
    const original = proto.createJob;
    let called = false;
    proto.createJob = async () => {
      called = true;
      return { id: "job-1" };
    };

    try {
      for (const body of [
        { companyName: 42, role: "Engineer" },
        { companyName: "Acme", role: { title: "Engineer" } },
        { companyName: ["Acme"], role: "Engineer" },
      ]) {
        const result = await runHandler(createJob, makeReq(body));
        assert.ok(result.error instanceof ApiError);
        assert.equal((result.error as ApiError).statusCode, 400);
      }
      assert.equal(called, false);
    } finally {
      proto.createJob = original;
    }
  });

  it("creates a job for valid string fields and passes the body through", async () => {
    const proto = JobService.prototype as unknown as {
      createJob: (...args: unknown[]) => Promise<unknown>;
    };
    const original = proto.createJob;
    let received: unknown;
    proto.createJob = async (...args) => {
      received = args;
      return { id: "job-1" };
    };

    try {
      const body = { companyName: " Acme ", role: " Engineer " };
      const result = await runHandler(createJob, makeReq(body));
      assert.equal(result.status, 201);
      assert.equal(result.body?.success, true);
      assert.deepEqual(received, ["user-1", body]);
    } finally {
      proto.createJob = original;
    }
  });
});
