import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import prisma from "../src/config/prisma";
import { ApiError } from "../src/utils/ApiError";
import {
  adjustTone,
  deleteCoverLetter,
  generateCoverLetter,
  getCoverLetter,
  getCoverLetters,
  scoreOpeningHook,
  updateCoverLetter,
} from "../src/controllers/cover-letter.controller";

interface CoverLetterDelegate {
  findFirst: (args: unknown) => Promise<unknown>;
  findMany: (args: unknown) => Promise<unknown[]>;
  update: (args: unknown) => Promise<unknown>;
  deleteMany: (args: unknown) => Promise<{ count: number }>;
}

const delegate = prisma.coverLetter as unknown as CoverLetterDelegate;
const originalFindFirst = delegate.findFirst;
const originalFindMany = delegate.findMany;
const originalUpdate = delegate.update;
const originalDeleteMany = delegate.deleteMany;

afterEach(() => {
  delegate.findFirst = originalFindFirst;
  delegate.findMany = originalFindMany;
  delegate.update = originalUpdate;
  delegate.deleteMany = originalDeleteMany;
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

interface Invoked {
  response: FakeResponse;
  nextCalled: boolean;
  nextError: unknown;
}

const invoke = async (
  handler: RequestHandler,
  req: {
    body?: unknown;
    params?: Record<string, string>;
    query?: Record<string, unknown>;
  } = {},
): Promise<Invoked> => {
  const request = {
    body: req.body ?? {},
    params: req.params ?? {},
    query: req.query ?? {},
    user: { id: "user-1" },
  } as unknown as Request;
  const response = new FakeResponse();
  let nextCalled = false;
  let nextError: unknown;

  await new Promise<void>((resolve) => {
    handler(
      request,
      response as unknown as Response,
      ((err?: unknown) => {
        nextCalled = true;
        nextError = err;
        resolve();
      }) as NextFunction,
    );
    setImmediate(resolve);
  });

  return { response, nextCalled, nextError };
};

const expectBadRequest = async (
  handler: RequestHandler,
  req: Parameters<typeof invoke>[1],
  pattern?: RegExp,
): Promise<void> => {
  const result = await invoke(handler, req);
  assert.equal(result.nextCalled, true);
  assert.ok(result.nextError instanceof ApiError);
  assert.equal((result.nextError as ApiError).statusCode, 400);
  if (pattern) {
    assert.match((result.nextError as ApiError).message, pattern);
  }
  assert.equal(result.response.statusCode, 0);
};

const completedLetter = (overrides: Record<string, unknown> = {}) => ({
  id: "cl-1",
  userId: "user-1",
  status: "COMPLETED",
  tone: "professional",
  coverLetterText: "I am writing to express my interest in the role. Sincerely,",
  jobDescription: "We are hiring an engineer.",
  jobId: "job-1",
  ...overrides,
});

describe("cover-letter controller request guards", () => {
  it("rejects generate requests with missing or oversized fields", async () => {
    await expectBadRequest(
      generateCoverLetter,
      { body: { resumeId: 42, jobDescription: "Hiring" } },
      /resumeId and jobDescription are required/,
    );
    await expectBadRequest(
      generateCoverLetter,
      { body: { resumeId: "resume-1", jobDescription: "   " } },
      /resumeId and jobDescription are required/,
    );
    await expectBadRequest(
      generateCoverLetter,
      { body: { resumeId: "resume-1", jobDescription: "x".repeat(20001) } },
      /too long/,
    );
  });

  it("requires a bounded id parameter for per-letter endpoints", async () => {
    await expectBadRequest(getCoverLetter, { params: {} }, /ID is required/);
    await expectBadRequest(
      getCoverLetter,
      { params: { id: "x".repeat(65) } },
      /ID is invalid/,
    );
    await expectBadRequest(scoreOpeningHook, { params: { id: "   " } }, /ID is required/);
    await expectBadRequest(deleteCoverLetter, { params: {} }, /ID is required/);
  });

  it("validates update and adjust-tone bodies before calling the service", async () => {
    await expectBadRequest(
      updateCoverLetter,
      { params: { id: "cl-1" }, body: { coverLetterText: "  " } },
      /Cover letter text is required/,
    );
    await expectBadRequest(
      updateCoverLetter,
      {
        params: { id: "cl-1" },
        body: { coverLetterText: "x".repeat(50001) },
      },
      /too long/,
    );
    await expectBadRequest(
      adjustTone,
      { params: { id: "cl-1" }, body: { tone: 123 } },
      /Tone is required/,
    );
  });
});

describe("cover-letter controller responses", () => {
  it("fetches a trimmed id and marks the response no-store", async () => {
    const lookups: unknown[] = [];
    delegate.findFirst = async (args) => {
      lookups.push(args);
      return completedLetter();
    };

    const result = await invoke(getCoverLetter, {
      params: { id: "  cl-1  " },
    });

    assert.equal(result.nextCalled, false);
    assert.deepEqual(lookups, [{ where: { id: "cl-1", userId: "user-1" } }]);
    assert.equal(result.response.statusCode, 200);
    assert.equal((result.response.body?.data as { id: string }).id, "cl-1");
    assert.match(result.response.headers["cache-control"] ?? "", /no-store/);
  });

  it("passes normalized list filters to the service and defaults unsafe ones", async () => {
    const calls: Record<string, unknown>[] = [];
    delegate.findMany = async (a) => {
      calls.push(a as Record<string, unknown>);
      return [];
    };

    const filtered = await invoke(getCoverLetters, {
      query: { tone: "  Confident ", limit: 25 },
    });
    assert.equal(filtered.nextCalled, false);
    assert.deepEqual(calls[0].where, { userId: "user-1", tone: "confident" });
    assert.equal(calls[0].take, 25);

    // Non-string query values are ignored instead of being coerced.
    const fallback = await invoke(getCoverLetters, {
      query: { tone: 42, limit: "5" },
    });
    assert.equal(fallback.nextCalled, false);
    assert.deepEqual(calls[1].where, { userId: "user-1" });
    assert.equal(calls[1].take, 100);
  });

  it("trims updated text, normalizes the tone through the service and responds no-store", async () => {
    delegate.findFirst = async () => completedLetter();
    let updateArgs:
      | { where: { id: string }; data: Record<string, unknown> }
      | undefined;
    delegate.update = async (args) => {
      updateArgs = args as typeof updateArgs;
      return { id: "cl-1" };
    };

    const result = await invoke(updateCoverLetter, {
      params: { id: "cl-1" },
      body: { coverLetterText: "  Fresh copy  ", tone: "  CONFIDENT " },
    });

    assert.equal(result.nextCalled, false);
    assert.equal(result.response.statusCode, 200);
    assert.equal(updateArgs?.data.coverLetterText, "Fresh copy");
    assert.equal(updateArgs?.data.tone, "confident");
    assert.match(result.response.headers["cache-control"] ?? "", /no-store/);
  });

  it("deletes an owned letter and returns a null payload", async () => {
    delegate.deleteMany = async () => ({ count: 1 });

    const result = await invoke(deleteCoverLetter, {
      params: { id: "cl-1" },
    });

    assert.equal(result.nextCalled, false);
    assert.equal(result.response.statusCode, 200);
    assert.equal(result.response.body?.data, null);
    assert.match(result.response.headers["cache-control"] ?? "", /no-store/);
  });
});
