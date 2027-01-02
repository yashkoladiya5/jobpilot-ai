import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { ResumeAnalysisService } from "../src/services/ai/resume-analysis.service";

interface AnalysisDelegate {
  findFirst: (args: unknown) => Promise<unknown>;
}

const delegate = prisma.resumeAnalysis as unknown as AnalysisDelegate;
const originalFindFirst = delegate.findFirst;

afterEach(() => {
  delegate.findFirst = originalFindFirst;
});

describe("ResumeAnalysisService latest analysis ordering", () => {
  it("always requests descending analyzedAt order", async () => {
    let args: { orderBy?: unknown } | undefined;
    delegate.findFirst = async (value) => {
      args = value as typeof args;
      return { id: "ra-1", analyzedAt: new Date() };
    };
    const service = new ResumeAnalysisService();
    await service.getLatestResumeAnalysis("user-1");
    assert.deepEqual(args?.orderBy, { analyzedAt: "desc" });
  });

  it("does not alter the returned analysis payload", async () => {
    const row = {
      id: "ra-5",
      userId: "user-1",
      atsScore: 83,
      analyzedAt: new Date("2026-02-01T12:00:00Z"),
      resume: { id: "res-1", fileName: "cv.pdf" },
    };
    delegate.findFirst = async () => row;
    const service = new ResumeAnalysisService();
    const latest = await service.getLatestResumeAnalysis("user-1");
    assert.equal(latest, row);
  });
});
