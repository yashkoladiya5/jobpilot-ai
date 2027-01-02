import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { ResumeAnalysisService } from "../src/services/ai/resume-analysis.service";
import { ApiError } from "../src/utils/ApiError";

interface AnalysisDelegate {
  findFirst: (args: unknown) => Promise<unknown>;
}

const delegate = prisma.resumeAnalysis as unknown as AnalysisDelegate;
const originalFindFirst = delegate.findFirst;

afterEach(() => {
  delegate.findFirst = originalFindFirst;
});

describe("ResumeAnalysisService latest analysis filter", () => {
  it("excludes rows without an analyzedAt timestamp", async () => {
    let args: { where: Record<string, unknown> } | undefined;
    delegate.findFirst = async (value) => {
      args = value as typeof args;
      return { id: "ra-1", analyzedAt: new Date() };
    };
    const service = new ResumeAnalysisService();
    await service.getLatestResumeAnalysis("user-1");

    assert.deepEqual(args?.where, {
      userId: "user-1",
      analyzedAt: { not: null },
    });
  });

  it("scopes the lookup to the requesting user", async () => {
    let args: { where: Record<string, unknown> } | undefined;
    delegate.findFirst = async (value) => {
      args = value as typeof args;
      return { id: "ra-2", analyzedAt: new Date() };
    };
    const service = new ResumeAnalysisService();
    await service.getLatestResumeAnalysis("user-9");
    assert.equal(args?.where.userId, "user-9");
  });

  it("returns 404 when only unfinished analyses exist", async () => {
    delegate.findFirst = async () => null;
    const service = new ResumeAnalysisService();
    await assert.rejects(
      () => service.getLatestResumeAnalysis("user-1"),
      (error: unknown) => error instanceof ApiError && error.statusCode === 404,
    );
  });
});
