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

describe("ResumeAnalysisService latest analysis projection", () => {
  it("keeps the nested resume projection", async () => {
    let args: { include?: Record<string, unknown> } | undefined;
    delegate.findFirst = async (value) => {
      args = value as typeof args;
      return {
        id: "ra-3",
        analyzedAt: new Date("2026-01-02T00:00:00Z"),
        resume: { id: "res-1", fileName: "cv.pdf" },
      };
    };
    const service = new ResumeAnalysisService();
    const latest = (await service.getLatestResumeAnalysis("user-1")) as {
      resume: { fileName: string };
    };

    assert.deepEqual(args?.include, {
      resume: { select: { id: true, fileName: true } },
    });
    assert.equal(latest.resume.fileName, "cv.pdf");
  });

  it("returns the model row unchanged when it has no resume relation", async () => {
    delegate.findFirst = async () => ({
      id: "ra-4",
      analyzedAt: new Date(),
      resume: null,
    });
    const service = new ResumeAnalysisService();
    const latest = (await service.getLatestResumeAnalysis("user-1")) as {
      id: string;
    };
    assert.equal(latest.id, "ra-4");
  });
});
