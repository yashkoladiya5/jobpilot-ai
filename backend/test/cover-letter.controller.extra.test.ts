import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import prisma from "../src/config/prisma";
import { ApiError } from "../src/utils/ApiError";
import {
  adjustTone,
  getCoverLetterReadinessScore,
  getCoverLetterStatistics,
} from "../src/controllers/cover-letter.controller";

interface Delegate {
  findFirst: (args: unknown) => Promise<unknown>;
  findMany: (args: unknown) => Promise<unknown[]>;
  update: (args: unknown) => Promise<unknown>;
}

const delegate = prisma.coverLetter as unknown as Delegate;
const originalFindFirst = delegate.findFirst;
const originalFindMany = delegate.findMany;
const originalUpdate = delegate.update;

afterEach(() => {
  delegate.findFirst = originalFindFirst;
  delegate.findMany = originalFindMany;
  delegate.update = originalUpdate;
});

const invoke = async (
  handler: RequestHandler,
  req: { body?: unknown; params?: Record<string, string> } = {},
) =>
  new Promise<{ status: number; body: Record<string, unknown> | undefined; error: unknown; headers: Record<string, string> }>(
    (resolve) => {
      let status = 0;
      const headers: Record<string, string> = {};
      const response = {
        status(code: number) {
          status = code;
          return response;
        },
        json(body: Record<string, unknown>) {
          resolve({ status, body, error: null, headers });
          return response;
        },
        setHeader(name: string, value: string) {
          headers[name.toLowerCase()] = value;
          return response;
        },
        getHeader(name: string) {
          return headers[name.toLowerCase()];
        },
      } as unknown as Response;
      const request = {
        body: req.body ?? {},
        params: req.params ?? {},
        query: {},
        user: { id: "user-1" },
      } as unknown as Request;
      handler(request, response, ((error?: unknown) => {
        resolve({ status, body: undefined, error: error ?? null, headers });
      }) as NextFunction);
    },
  );

const completedLetter = (overrides: Record<string, unknown> = {}) => ({
  id: "cl-1",
  userId: "user-1",
  status: "COMPLETED",
  tone: "professional",
  coverLetterText:
    "I am writing to express my interest in the role. I believe my skills fit well. Sincerely,",
  jobDescription: "We are hiring an engineer.",
  jobId: "job-1",
  ...overrides,
});

describe("cover-letter controller analysis handlers", () => {
  it("returns statistics with no-store caching", async () => {
    delegate.findMany = async () => [
      { tone: "confident", coverLetterText: "one two three" },
    ];

    const result = await invoke(getCoverLetterStatistics);

    assert.equal(result.error, null);
    assert.equal(result.status, 200);
    assert.match(result.headers["cache-control"] ?? "", /no-store/);
    assert.equal((result.body?.data as { totalGenerated: number }).totalGenerated, 1);
    assert.equal((result.body?.data as { mostUsedTone: string }).mostUsedTone, "confident");
  });

  it("audits readiness for a trimmed id with no-store caching", async () => {
    const lookups: unknown[] = [];
    delegate.findFirst = async (args) => {
      lookups.push(args);
      return completedLetter();
    };

    const result = await invoke(getCoverLetterReadinessScore, {
      params: { id: "  cl-1  " },
    });

    assert.equal(result.error, null);
    assert.equal(result.status, 200);
    assert.deepEqual(lookups, [{ where: { id: "cl-1", userId: "user-1" } }]);
    assert.match(result.headers["cache-control"] ?? "", /no-store/);
    const data = result.body?.data as { coverLetterId: string; readinessScore: number };
    assert.equal(data.coverLetterId, "cl-1");
    assert.ok(data.readinessScore >= 50);
  });

  it("adjusts tone through the service and rejects an unsupported tone", async () => {
    delegate.findFirst = async () => completedLetter();
    let updateArgs: { data: { tone: string } } | undefined;
    delegate.update = async (args) => {
      updateArgs = args as { data: { tone: string } };
      return { id: "cl-1" };
    };

    const success = await invoke(adjustTone, {
      params: { id: "cl-1" },
      body: { tone: "  CONFIDENT " },
    });
    assert.equal(success.error, null);
    assert.equal(success.status, 200);
    assert.equal(updateArgs?.data.tone, "confident");

    const rejected = await invoke(adjustTone, {
      params: { id: "cl-1" },
      body: { tone: "sarcastic" },
    });
    assert.ok(rejected.error instanceof ApiError);
    assert.equal((rejected.error as ApiError).statusCode, 400);
  });
});
