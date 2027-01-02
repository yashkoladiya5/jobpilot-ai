import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { ResumeAnalysisService } from "../src/services/ai/resume-analysis.service";
import { ApiError } from "../src/utils/ApiError";

interface AnalysisDelegate {
  findFirst: (args: unknown) => Promise<unknown>;
  findMany: (args: unknown) => Promise<unknown[]>;
  deleteMany: (args: unknown) => Promise<{ count: number }>;
}

interface ResumeDelegate {
  findFirst: (args: unknown) => Promise<unknown>;
}

const delegate = prisma.resumeAnalysis as unknown as AnalysisDelegate;
const resumeDelegate = prisma.resume as unknown as ResumeDelegate;
const originalFindFirst = delegate.findFirst;
const originalFindMany = delegate.findMany;
const originalDeleteMany = delegate.deleteMany;
const originalResumeFindFirst = resumeDelegate.findFirst;

afterEach(() => {
  delegate.findFirst = originalFindFirst;
  delegate.findMany = originalFindMany;
  delegate.deleteMany = originalDeleteMany;
  resumeDelegate.findFirst = originalResumeFindFirst;
});

const expectApiError = async (
  run: () => Promise<unknown>,
  statusCode: number,
): Promise<void> => {
  await assert.rejects(run, (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.statusCode, statusCode);
    return true;
  });
};

describe("ResumeAnalysisService.getAnalysisByResume", () => {
  it("returns the newest analysis for an owned resume", async () => {
    resumeDelegate.findFirst = async () => ({ id: "res-1", userId: "user-1" });
    let args: { where: Record<string, unknown>; orderBy: unknown } | undefined;
    delegate.findFirst = async (a) => {
      args = a as typeof args;
      return { id: "ra-1", resumeId: "res-1" };
    };

    const service = new ResumeAnalysisService();
    const analysis = await service.getAnalysisByResume("res-1", "user-1");

    assert.equal(analysis.id, "ra-1");
    assert.deepEqual(args?.orderBy, { createdAt: "desc" });
  });

  it("returns 404 when the resume was never analyzed", async () => {
    resumeDelegate.findFirst = async () => ({ id: "res-1", userId: "user-1" });
    delegate.findFirst = async () => null;

    const service = new ResumeAnalysisService();
    await expectApiError(
      () => service.getAnalysisByResume("res-1", "user-1"),
      404,
    );
  });

  it("returns 404 for a resume owned by someone else", async () => {
    resumeDelegate.findFirst = async () => null;

    const service = new ResumeAnalysisService();
    await expectApiError(
      () => service.getAnalysisByResume("res-foreign", "user-1"),
      404,
    );
  });
});

describe("ResumeAnalysisService.getUserAnalyses", () => {
  it("lists the bounded newest-first history", async () => {
    let args: { where: Record<string, unknown>; orderBy: unknown; take: number } | undefined;
    delegate.findMany = async (a) => {
      args = a as typeof args;
      return [];
    };

    const service = new ResumeAnalysisService();
    await service.getUserAnalyses("user-1");

    assert.deepEqual(args?.where, { userId: "user-1" });
    assert.deepEqual(args?.orderBy, { createdAt: "desc" });
    assert.equal(args?.take, 200);
  });
});

describe("ResumeAnalysisService.deleteResumeAnalysis", () => {
  it("deletes an owned analysis and reports nothing on success", async () => {
    let args: { where: Record<string, unknown> } | undefined;
    delegate.deleteMany = async (a) => {
      args = a as typeof args;
      return { count: 1 };
    };

    const service = new ResumeAnalysisService();
    await service.deleteResumeAnalysis("ra-1", "user-1");

    assert.deepEqual(args?.where, { id: "ra-1", userId: "user-1" });
  });

  it("returns 404 when nothing was deleted", async () => {
    delegate.deleteMany = async () => ({ count: 0 });

    const service = new ResumeAnalysisService();
    await expectApiError(
      () => service.deleteResumeAnalysis("ra-missing", "user-1"),
      404,
    );
  });
});

describe("ResumeAnalysisService.getLatestResumeAnalysis", () => {
  it("returns the most recently analyzed resume", async () => {
    let args: { where: Record<string, unknown>; orderBy: unknown } | undefined;
    delegate.findFirst = async (a) => {
      args = a as typeof args;
      return { id: "ra-9", userId: "user-1", resume: { id: "res-1", fileName: "cv.pdf" } };
    };

    const service = new ResumeAnalysisService();
    const latest = await service.getLatestResumeAnalysis("user-1");

    assert.equal(latest.id, "ra-9");
    assert.deepEqual(args?.orderBy, { analyzedAt: "desc" });
    assert.deepEqual(args?.where, {
      userId: "user-1",
      analyzedAt: { not: null },
    });
  });

  it("returns 404 when the user has no analyses", async () => {
    delegate.findFirst = async () => null;

    const service = new ResumeAnalysisService();
    await expectApiError(
      () => service.getLatestResumeAnalysis("user-1"),
      404,
    );
  });
});