import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import prisma from "../src/config/prisma";
import { ResumeAnalysisService } from "../src/services/ai/resume-analysis.service";
import { ApiError } from "../src/utils/ApiError";

interface AnalysisDelegate {
  findFirst: (args: unknown) => Promise<unknown>;
}

interface ResumeDelegate {
  findFirst: (args: unknown) => Promise<unknown>;
}

const analysisDelegate = prisma.resumeAnalysis as unknown as AnalysisDelegate;
const resumeDelegate = prisma.resume as unknown as ResumeDelegate;
const originalAnalysisFindFirst = analysisDelegate.findFirst;
const originalResumeFindFirst = resumeDelegate.findFirst;
let tempDir: string | null = null;

afterEach(async () => {
  analysisDelegate.findFirst = originalAnalysisFindFirst;
  resumeDelegate.findFirst = originalResumeFindFirst;
  if (tempDir) {
    await rm(tempDir, { recursive: true, force: true });
    tempDir = null;
  }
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

const mockOwnedAnalysis = (analysis: Record<string, unknown>) => {
  resumeDelegate.findFirst = async () => ({
    id: "res-1",
    userId: "user-1",
    fileName: "cv.txt",
    filePath: "/tmp/unused-resume.txt",
  });
  analysisDelegate.findFirst = async () => ({
    id: "ra-1",
    resumeId: "res-1",
    ...analysis,
  });
};

describe("ResumeAnalysisService.getResumeRedFlags", () => {
  it("deduplicates repeated weakness flags into one issue per category", async () => {
    mockOwnedAnalysis({
      atsScore: 40,
      weaknesses: [
        "Several typo issues",
        "More grammar problems",
        "Missing contact details",
        "email unreadable",
      ],
    });

    const service = new ResumeAnalysisService();
    const result = await service.getResumeRedFlags("user-1", "res-1");

    assert.equal(result.flagCount, 3);
    assert.deepEqual(
      result.redFlags.map((flag) => flag.type),
      ["CRITICAL", "CRITICAL", "HIGH"],
    );
    assert.equal(
      result.redFlags.filter((flag) => flag.issue.includes("proofreading")).length,
      1,
    );
    assert.equal(
      result.redFlags.filter((flag) => flag.issue.includes("Contact information")).length,
      1,
    );
  });

  it("returns a single low-severity flag when nothing is wrong", async () => {
    mockOwnedAnalysis({
      atsScore: 82,
      weaknesses: ["Limited quantified metrics"],
    });

    const service = new ResumeAnalysisService();
    const result = await service.getResumeRedFlags("user-1", "res-1");

    assert.equal(result.flagCount, 1);
    assert.equal(result.redFlags[0].type, "LOW");
    assert.match(result.redFlags[0].issue, /No major formatting red flags/);
  });
});

describe("ResumeAnalysisService keyword optimization", () => {
  it("ranks the first two missing keywords as high impact and clamps the target score", async () => {
    mockOwnedAnalysis({
      atsScore: 70,
      missingKeywords: ["Docker", "AWS", "Kubernetes"],
    });

    const service = new ResumeAnalysisService();
    const result = await service.getResumeKeywordOptimization("user-1", "res-1");

    assert.equal(result.score, 70);
    assert.match(result.message, /boost your ATS score to 85/);
    assert.deepEqual(
      result.recommendations.map((entry) => [entry.keyword, entry.importance, entry.impactScore]),
      [
        ["Docker", "HIGH", "+10%"],
        ["AWS", "HIGH", "+10%"],
        ["Kubernetes", "MEDIUM", "+5%"],
      ],
    );
  });

  it("reports a perfect score when no keywords are missing", async () => {
    mockOwnedAnalysis({ atsScore: 88, missingKeywords: [] });

    const service = new ResumeAnalysisService();
    const result = await service.getResumeKeywordOptimization("user-1", "res-1");

    assert.equal(result.score, 95);
    assert.deepEqual(result.recommendations, []);
    assert.match(result.message, /highly optimized/);
  });
});

describe("ResumeAnalysisService.generateSmartResumeSummary", () => {
  it("falls back to generic copy when optional analysis fields are blank", async () => {
    mockOwnedAnalysis({
      strengths: ["Fast delivery", "Team leadership", "Extra strength"],
      experienceSummary: "   ",
      skillsSummary: null,
    });

    const service = new ResumeAnalysisService();
    const result = await service.generateSmartResumeSummary("user-1", "res-1");

    assert.match(result.summaryText, /several years of relevant experience/);
    assert.match(result.summaryText, /their core technical skills/);
    assert.match(result.summaryText, /Fast delivery and Team leadership/);
    assert.ok(result.wordCount > 20);
    assert.match(result.suggestedUse, /LinkedIn/);
  });

  it("uses trimmed summaries and falls back for missing strengths", async () => {
    mockOwnedAnalysis({
      strengths: [],
      experienceSummary: "  6 years in fintech  ",
      skillsSummary: "  TypeScript and SQL  ",
    });

    const service = new ResumeAnalysisService();
    const result = await service.generateSmartResumeSummary("user-1", "res-1");

    assert.match(result.summaryText, /6 years in fintech\./);
    assert.match(result.summaryText, /TypeScript and SQL\./);
    assert.match(result.summaryText, /their solid background/);
  });
});

describe("ResumeAnalysisService.rewriteWeakVerbs", () => {
  it("counts every occurrence of passive duty phrases", async () => {
    tempDir = await mkdtemp(join(tmpdir(), "jobpilot-weak-verbs-"));
    const filePath = join(tempDir, "resume.txt");
    await writeFile(
      filePath,
      "Responsible for testing. responsible for deploys. Worked on APIs. Helped with mapping.",
      "utf8",
    );
    resumeDelegate.findFirst = async () => ({
      id: "res-1",
      userId: "user-1",
      fileName: "resume.txt",
      filePath,
    });

    const service = new ResumeAnalysisService();
    const result = await service.rewriteWeakVerbs("user-1", "res-1");

    const counts = Object.fromEntries(
      result.weakPhrasesFound.map((entry) => [entry.phrase, entry.occurrences]),
    );
    assert.equal(counts["responsible for"], 2);
    assert.equal(counts["worked on"], 1);
    assert.equal(counts["helped with"], 1);
    assert.equal(result.totalWeakUsage, 4);
    assert.match(result.message, /Found 4 passive phrase/);
  });

  it("throws a 400 instead of reporting zero usage when the resume file is unreadable", async () => {
    resumeDelegate.findFirst = async () => ({
      id: "res-1",
      userId: "user-1",
      fileName: "missing.txt",
      filePath: join(tmpdir(), "jobpilot-missing-resume-file-does-not-exist.txt"),
    });

    const service = new ResumeAnalysisService();
    await expectApiError(() => service.rewriteWeakVerbs("user-1", "res-1"), 400);
  });

  it("praises bullets that already lead with strong verbs", async () => {
    tempDir = await mkdtemp(join(tmpdir(), "jobpilot-strong-verbs-"));
    const filePath = join(tempDir, "resume.txt");
    await writeFile(filePath, "Built APIs and led teams to ship results.", "utf8");
    resumeDelegate.findFirst = async () => ({
      id: "res-1",
      userId: "user-1",
      fileName: "resume.txt",
      filePath,
    });

    const service = new ResumeAnalysisService();
    const result = await service.rewriteWeakVerbs("user-1", "res-1");

    assert.deepEqual(result.weakPhrasesFound, []);
    assert.equal(result.totalWeakUsage, 0);
    assert.match(result.message, /already lead with strong verbs/);
  });
});
