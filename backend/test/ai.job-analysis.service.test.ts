import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { JobAnalysisService } from "../src/services/ai/job-analysis.service";
import { ApiError } from "../src/utils/ApiError";

interface JobDelegate {
  findFirst: (args: unknown) => Promise<unknown>;
  findMany: (args: unknown) => Promise<unknown[]>;
  deleteMany: (args: unknown) => Promise<{ count: number }>;
}

const delegate = prisma.jobAnalysis as unknown as JobDelegate;
const originalFindFirst = delegate.findFirst;
const originalFindMany = delegate.findMany;
const originalDeleteMany = delegate.deleteMany;

afterEach(() => {
  delegate.findFirst = originalFindFirst;
  delegate.findMany = originalFindMany;
  delegate.deleteMany = originalDeleteMany;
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

describe("JobAnalysisService.getAnalysisById", () => {
  it("returns the analysis scoped to the owner", async () => {
    let args: { where: Record<string, unknown> } | undefined;
    delegate.findFirst = async (a) => {
      args = a as typeof args;
      return { id: "ja-1", userId: "user-1" };
    };

    const service = new JobAnalysisService();
    const analysis = await service.getAnalysisById("ja-1", "user-1");

    assert.deepEqual(args?.where, { id: "ja-1", userId: "user-1" });
    assert.equal(analysis.id, "ja-1");
  });

  it("returns 404 for a missing or foreign analysis", async () => {
    delegate.findFirst = async () => null;

    const service = new JobAnalysisService();
    await expectApiError(() => service.getAnalysisById("ja-x", "user-1"), 404);
  });
});

describe("JobAnalysisService.getUserAnalyses", () => {
  it("lists the bounded newest-first history with job details", async () => {
    let args: {
      where: Record<string, unknown>;
      orderBy: unknown;
      take: number;
      include: unknown;
    } | undefined;
    delegate.findMany = async (a) => {
      args = a as typeof args;
      return [];
    };

    const service = new JobAnalysisService();
    await service.getUserAnalyses("user-1");

    assert.deepEqual(args?.where, { userId: "user-1" });
    assert.deepEqual(args?.orderBy, { createdAt: "desc" });
    assert.equal(args?.take, 200);
    // The list includes the job summary the UI renders.
    assert.deepEqual(args?.include, {
      job: { select: { id: true, companyName: true, role: true } },
    });
  });
});

describe("JobAnalysisService.deleteJobAnalysis", () => {
  it("deletes an owned analysis", async () => {
    let args: { where: Record<string, unknown> } | undefined;
    delegate.deleteMany = async (a) => {
      args = a as typeof args;
      return { count: 1 };
    };

    const service = new JobAnalysisService();
    await service.deleteJobAnalysis("ja-1", "user-1");

    assert.deepEqual(args?.where, { id: "ja-1", userId: "user-1" });
  });

  it("returns 404 when nothing was deleted", async () => {
    delegate.deleteMany = async () => ({ count: 0 });

    const service = new JobAnalysisService();
    await expectApiError(
      () => service.deleteJobAnalysis("ja-missing", "user-1"),
      404,
    );
  });
});