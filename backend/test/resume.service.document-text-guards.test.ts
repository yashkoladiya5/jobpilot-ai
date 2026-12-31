import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { ResumeService } from "../src/services/resume.service";
import { ApiError } from "../src/utils/ApiError";

interface Delegate {
  findUnique: (args: unknown) => Promise<unknown>;
  findFirst: (args: unknown) => Promise<unknown>;
}

const delegate = prisma.resume as unknown as Delegate;
const originalFindUnique = delegate.findUnique;
const originalFindFirst = delegate.findFirst;

afterEach(() => {
  delegate.findUnique = originalFindUnique;
  delegate.findFirst = originalFindFirst;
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

describe("ResumeService document text runtime guards", () => {
  it("returns a clean 400 for non-string document text across analysis endpoints", async () => {
    delegate.findUnique = async () => ({ id: "resume-1", userId: "user-1" });
    delegate.findFirst = async () => ({
      id: "resume-1",
      userId: "user-1",
      fileName: "resume.pdf",
    });

    const service = new ResumeService();
    const bad = 42 as unknown as string;
    const calls: Array<() => Promise<unknown>> = [
      () => service.analyzeTone("user-1", "resume-1", bad),
      () => service.calculateKeywordDensity("user-1", "resume-1", bad, ["react"]),
      () => service.calculateActionVerbDensity("user-1", "resume-1", bad),
      () => service.calculateReadTime("user-1", "resume-1", bad),
      () => service.estimateATSScore("user-1", "resume-1", bad),
      () => service.suggestActionVerbs("user-1", "resume-1", bad),
      () => service.suggestSummaryStatement("user-1", "resume-1", bad),
      () => service.extractKeyEntities("user-1", "resume-1", bad),
      () => service.estimateReadTime("user-1", "resume-1", bad),
      () => service.scoreResumeCompleteness("user-1", "resume-1", bad),
      () => service.analyzeBulletImpact("user-1", "resume-1", bad),
      () => service.analyzeSectionBalance("user-1", "resume-1", bad),
      () => service.getKeywordDensityHeatmap("user-1", "resume-1", bad),
      () => service.runAtsFormatChecklist("user-1", "resume-1", bad),
    ];

    for (const call of calls) {
      await expectApiError(call, 400);
    }
  });

  it("rejects a non-string target role for objective statements", async () => {
    delegate.findUnique = async () => ({ id: "resume-1", userId: "user-1" });

    const service = new ResumeService();
    for (const bad of [42, { role: "Engineer" }]) {
      await expectApiError(
        () =>
          service.generateObjectiveStatement(
            "user-1",
            "resume-1",
            bad as unknown as string,
          ),
        400,
      );
    }
  });
});
