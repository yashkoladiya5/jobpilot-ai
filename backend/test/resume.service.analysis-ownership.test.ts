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

const expectNotFound = async (run: () => Promise<unknown>): Promise<void> => {
  await assert.rejects(run, (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.statusCode, 404);
    return true;
  });
};

describe("ResumeService analysis ownership guards", () => {
  it("returns 404 for foreign resumes across findUnique-based analysis methods", async () => {
    delegate.findUnique = async () => ({ id: "resume-1", userId: "other-user" });

    const service = new ResumeService();
    const text = "A sufficiently long document describing engineering impact and delivery.";
    const calls: Array<() => Promise<unknown>> = [
      () => service.calculateActionVerbDensity("user-1", "resume-1", text),
      () => service.calculateReadTime("user-1", "resume-1", text),
      () => service.estimateATSScore("user-1", "resume-1", text),
      () => service.suggestActionVerbs("user-1", "resume-1", text),
      () => service.suggestSummaryStatement("user-1", "resume-1", text),
      () => service.generateObjectiveStatement("user-1", "resume-1", "Engineer"),
      () => service.calculateGrammarScore("user-1", "resume-1", text),
      () => service.extractKeyEntities("user-1", "resume-1", text),
      () => service.estimateReadTime("user-1", "resume-1", text),
      () => service.analyzeKeywordGap("user-1", "resume-1", text, ["react"]),
      () => service.scoreResumeCompleteness("user-1", "resume-1", text),
      () => service.analyzeBulletImpact("user-1", "resume-1", "- Built 5 services"),
      () => service.analyzeSectionBalance("user-1", "resume-1", "Skills\nTypeScript"),
    ];

    for (const call of calls) {
      await expectNotFound(call);
    }
  });

  it("returns 404 for foreign resumes across requireOwnedResume-based analysis methods", async () => {
    delegate.findFirst = async () => null;

    const service = new ResumeService();
    const text = "A sufficiently long document describing engineering impact and delivery.";
    await expectNotFound(() =>
      service.getKeywordDensityHeatmap("user-1", "resume-1", text),
    );
    await expectNotFound(() =>
      service.runAtsFormatChecklist("user-1", "resume-1", text),
    );
  });
});
