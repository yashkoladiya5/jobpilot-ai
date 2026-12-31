import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { ResumeService } from "../src/services/resume.service";
import { ApiError } from "../src/utils/ApiError";

interface Delegate {
  findFirst: (args: unknown) => Promise<unknown>;
  findMany: (args: unknown) => Promise<unknown[]>;
}

const delegate = prisma.resume as unknown as Delegate;
const originalFindFirst = delegate.findFirst;
const originalFindMany = delegate.findMany;

afterEach(() => {
  delegate.findFirst = originalFindFirst;
  delegate.findMany = originalFindMany;
});

const ownedResume = (overrides: Record<string, unknown> = {}) => ({
  id: "resume-1",
  userId: "user-1",
  fileName: "resume.pdf",
  filePath: "/tmp/resume.pdf",
  fileSize: 1024,
  mimeType: "application/pdf",
  createdAt: new Date("2026-01-01T00:00:00Z"),
  updatedAt: new Date("2026-06-01T00:00:00Z"),
  ...overrides,
});

const mockFindFirst = (value: unknown) => {
  delegate.findFirst = async () => value;
};

describe("ResumeService listing and lookup methods", () => {
  it("getResumes scans newest-first with the 100-row cap", async () => {
    let args: Record<string, unknown> | undefined;
    delegate.findMany = async (a) => {
      args = a as Record<string, unknown>;
      return [ownedResume()];
    };

    const service = new ResumeService();
    const rows = await service.getResumes("user-1");

    assert.equal(rows.length, 1);
    assert.deepEqual(args?.where, { userId: "user-1" });
    assert.deepEqual(args?.orderBy, { createdAt: "desc" });
    assert.equal(args?.take, 100);
  });

  it("getResumeById trims ids through requireOwnedResume", async () => {
    const lookups: unknown[] = [];
    delegate.findFirst = async (args) => {
      lookups.push(args);
      return ownedResume();
    };

    const service = new ResumeService();
    const resume = await service.getResumeById(" user-1 ", " resume-1 ");

    assert.equal(resume.id, "resume-1");
    assert.deepEqual(lookups, [
      { where: { id: "resume-1", userId: "user-1" }, include: undefined },
    ]);
  });
});

describe("ResumeService mock export and summary helpers", () => {
  it("getAtsOptimizedText returns scrubbed plain text metadata", async () => {
    mockFindFirst(ownedResume());

    const service = new ResumeService();
    const result = await service.getAtsOptimizedText("user-1", "resume-1");

    assert.equal(result.resumeId, "resume-1");
    assert.equal(result.fileName, "resume.pdf");
    assert.match(result.optimizedText, /SUMMARY/);
    assert.match(result.optimizedText, /SKILLS/);
    assert.equal(result.warningCount, 0);
    assert.deepEqual(result.warnings, []);
  });

  it("generateResumeSummary and exportResumeAsPdf return the expected metadata", async () => {
    mockFindFirst(ownedResume());

    const service = new ResumeService();
    const summary = await service.generateResumeSummary("user-1", "resume-1");
    assert.equal(summary.resumeId, "resume-1");
    assert.equal(summary.fileName, "resume.pdf");
    assert.ok(summary.summary.length > 20);
    assert.ok(!Number.isNaN(Date.parse(summary.generatedAt)));

    const pdf = await service.exportResumeAsPdf("user-1", "resume-1");
    assert.equal(pdf.resumeId, "resume-1");
    assert.equal(pdf.originalFileName, "resume.pdf");
    assert.equal(
      pdf.pdfUrl,
      "https://jobpilot.ai/downloads/user-1/resume-1/resume_exported.pdf",
    );
    assert.ok(!Number.isNaN(Date.parse(pdf.generatedAt)));
  });
});

describe("ResumeService.generateResumeReadabilityScore", () => {
  it("returns bounded metrics and a valid reading level", async () => {
    mockFindFirst(ownedResume());

    const service = new ResumeService();
    for (let i = 0; i < 25; i++) {
      const result = await service.generateResumeReadabilityScore("user-1", "resume-1");
      assert.equal(result.resumeId, "resume-1");
      assert.equal(result.fileName, "resume.pdf");
      assert.ok(result.readabilityScore >= 0 && result.readabilityScore <= 100);
      assert.ok(
        [
          "Easily Understood (Middle School)",
          "Standard (High School)",
          "College Level",
          "Very Complex (Graduate Level)",
        ].includes(result.readingLevel),
      );
      assert.ok(
        result.metrics.estimatedWordCount >= 200 &&
          result.metrics.estimatedWordCount <= 499,
      );
      assert.match(result.metrics.complexWordPercentage, /^\d+%$/);
      assert.match(result.metrics.averageSentenceLength, /^\d+ words$/);
      assert.ok(result.tips.length >= 1);
    }
  });

  it("returns 404 for a foreign resume", async () => {
    mockFindFirst(null);

    const service = new ResumeService();
    await assert.rejects(
      () => service.generateResumeReadabilityScore("user-1", "resume-1"),
      (error: unknown) => {
        assert.ok(error instanceof ApiError);
        assert.equal(error.statusCode, 404);
        return true;
      },
    );
  });
});
