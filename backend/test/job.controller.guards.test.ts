import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import type { NextFunction, Request, Response } from "express";
import { createJob, updateJobNote } from "../src/controllers/job.controller";
import { JobService } from "../src/services/job.service";
import { ApiError } from "../src/utils/ApiError";

const jobServiceProto = JobService.prototype as unknown as {
  createJob: (...args: unknown[]) => Promise<unknown>;
  updateJobNote: (...args: unknown[]) => Promise<unknown>;
};
const originalCreateJob = jobServiceProto.createJob;
const originalUpdateJobNote = jobServiceProto.updateJobNote;

afterEach(() => {
  jobServiceProto.createJob = originalCreateJob;
  jobServiceProto.updateJobNote = originalUpdateJobNote;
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

  it("updateJobNote rejects missing or non-string notes before calling the service", async () => {
    let called = false;
    let received: unknown[] | undefined;
    jobServiceProto.updateJobNote = async (...args) => {
      called = true;
      received = args;
      return { id: "job-1" };
    };

    for (const body of [{}, { notes: null }, { notes: 123 }, { notes: { text: "x" } }, { notes: ["x"] }]) {
      const result = await runHandler(updateJobNote, makeReq(body));
      assert.ok(result.error instanceof ApiError);
      assert.equal((result.error as ApiError).statusCode, 400);
      assert.equal(called, false);
    }

    const req = {
      ...makeReq({ notes: "  remember to follow up  " }),
      params: { id: "job-1" },
    } as unknown as Request;
    const okResult = await runHandler(updateJobNote, req);
    assert.equal(okResult.status, 200);
    assert.equal(called, true);
    assert.deepEqual(received, ["user-1", "job-1", "  remember to follow up  "]);
  });

  it("updateJobNote accepts an empty string so notes can be cleared", async () => {
    let received: unknown[] | undefined;
    jobServiceProto.updateJobNote = async (...args) => {
      received = args;
      return { id: "job-1" };
    };

    const req = {
      ...makeReq({ notes: "" }),
      params: { id: "job-1" },
    } as unknown as Request;
    const result = await runHandler(updateJobNote, req);

    assert.equal(result.status, 200);
    assert.deepEqual(received, ["user-1", "job-1", ""]);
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
